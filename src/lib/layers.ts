import { blendFigureConnections, isFigureInputProperty } from "./blendInputs";
import { getOutputChains, isOutputChainEnd } from "./engine";
import type { Figure, FrameContext, SceneRenderer } from "./engine";
import { NODE_MAP } from "./nodes";
import type { Connection, Graph, GraphNode } from "./types";

export const LAYER_BLENDS: { value: string; operation: GlobalCompositeOperation }[] = [
  { value: "normal", operation: "source-over" },
  { value: "screen", operation: "screen" },
  { value: "multiply", operation: "multiply" },
  { value: "overlay", operation: "overlay" },
  { value: "add", operation: "lighter" },
  { value: "difference", operation: "difference" },
  { value: "lighten", operation: "lighten" },
  { value: "darken", operation: "darken" },
  { value: "soft-light", operation: "soft-light" },
  { value: "hard-light", operation: "hard-light" },
  { value: "colorburn", operation: "color-burn" },
  { value: "color-dodge", operation: "color-dodge" },
];

export interface LayerChain {
  id: string;
  label: string;
  nodes: string[];
  visible: boolean;
  opacity: number;
  blend: string;
  order: number;
}

const finite = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const opacityOf = (node: GraphNode) => Math.max(0, Math.min(100, finite(node.props._layerOpacity ?? 100, 100)));
const orderOf = (node: GraphNode) => finite(node.props._layerOrder ?? 0, 0);

/** Output layers are listed front-to-back. Stream inputs belong to the selection, not the chain name. */
export function buildLayerChains(graph: Graph): LayerChain[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return getOutputChains(graph)
    .map((chain) => byId.get(chain.id)!)
    .sort((a, b) => orderOf(b) - orderOf(a) || graph.nodes.indexOf(b) - graph.nodes.indexOf(a))
    .map((root) => {
      const all = new Set<string>();
      const visit = (id: string) => {
        if (all.has(id)) return;
        all.add(id);
        graph.connections.filter((connection) => connection.to === id).forEach((connection) => visit(connection.from));
      };
      visit(root.id);
      const names: string[] = [];
      const seen = new Set<string>();
      let current: GraphNode | undefined = root;
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        names.unshift(NODE_MAP[current.type]?.label ?? current.type);
        const input: Connection | undefined = current.type === "Blend"
          ? blendFigureConnections(graph.connections, current.id)[0]
          : graph.connections.find((connection) => connection.to === current!.id && connection.property === "input");
        current = input ? byId.get(input.from) : undefined;
      }
      return {
        id: root.id,
        label: names.join(" → "),
        nodes: [...all].filter((id) => byId.has(id)),
        visible: root.props._layerVisible !== false,
        opacity: opacityOf(root),
        order: orderOf(root),
        blend: String(root.props._layerBlend ?? (root.type === "Blend" ? root.props.blendMode : undefined) ?? "normal"),
      };
    });
}

export function reorderLayerGraph(graph: Graph, frontToBack: string[]): Graph {
  const order = new Map(frontToBack.map((id, index) => [id, frontToBack.length - index - 1]));
  return {
    ...graph,
    nodes: graph.nodes.map((node) => order.has(node.id)
      ? { ...node, props: { ...node.props, _layerOrder: order.get(node.id)! } }
      : node),
  };
}

/** New independent output chains appear above every existing output chain. */
export function promoteNewLayers(graph: Graph, newIds: readonly string[]): Graph {
  const newSet = new Set(newIds);
  const chains = buildLayerChains(graph);
  const added = chains.filter((chain) => newSet.has(chain.id));
  if (!added.length) return graph;
  const existing = chains.filter((chain) => !newSet.has(chain.id));
  let max = existing.length ? Math.max(...existing.map((chain) => chain.order)) : -1;
  // Keep generated orders editable within the layer panel's ordinary range.
  const reindex = max + added.length > 1000 || !Number.isSafeInteger(max + added.length);
  const base = reindex ? reorderLayerGraph(graph, existing.map((chain) => chain.id)) : graph;
  if (reindex) max = existing.length - 1;
  // The list is front-to-back: preserve the relative order of a pasted group.
  const orders = new Map(added.map((chain, i) => [chain.id, max + added.length - i]));
  return { ...base, nodes: base.nodes.map((node) => orders.has(node.id)
    ? { ...node, props: { ...node.props, _layerOrder: orders.get(node.id)!, _layerVisible: true } }
    : node) };
}

/** Layer controls are applied at the render boundary, without changing node evaluation or effects. */
interface CompositeLayer {
  figure: Figure;
  opacity: number;
  blend: GlobalCompositeOperation;
  zindex: number;
}

export function compositeLayers(graph: Graph, figures: Figure[]): CompositeLayer[] {
  const roots = graph.nodes.filter((node) => isOutputChainEnd(graph, node));
  const used = new Set<string>();
  const ancestry = new Map<string, Set<string>>();
  for (const root of roots) {
    const ids = new Set<string>();
    const stack = [root.id];
    while (stack.length) {
      const id = stack.pop()!;
      if (ids.has(id)) continue;
      ids.add(id);
      for (const connection of graph.connections) {
        if (connection.to === id && isFigureInputProperty(connection.property)) stack.push(connection.from);
      }
    }
    ancestry.set(root.id, ids);
  }
  const layers: CompositeLayer[] = [];
  for (const figure of figures) {
    // Blend and bypassed effects can return their child's figure ID.
    const root = roots.find((node) => !used.has(node.id) && node.id === figure.id)
      ?? roots.find((node) => !used.has(node.id) && ancestry.get(node.id)?.has(figure.id));
    if (!root) { layers.push({ figure, opacity: 1, blend: figure.blend, zindex: figure.zindex }); continue; }
    used.add(root.id);
    if (root.props._layerVisible === false) continue;
    const operation = LAYER_BLENDS.find((blend) => blend.value === root.props._layerBlend)?.operation;
    layers.push({
      figure,
      opacity: opacityOf(root) / 100,
      blend: operation ?? figure.blend,
      zindex: typeof root.props._layerOrder === "number" ? root.props._layerOrder : figure.zindex,
    });
  }
  return layers.sort((a, b) => a.zindex - b.zindex);
}

/** Isolate a whole chain before compositing: Bloom and Post may set their own internal alpha/blend. */
export function renderLayerComposition(
  target: CanvasRenderingContext2D,
  renderer: SceneRenderer,
  graph: Graph,
  figures: Figure[],
  frame: FrameContext,
  transparent: boolean,
  surface: HTMLCanvasElement,
) {
  renderer.render(target, graph, [], frame, transparent);
  if (surface.width !== target.canvas.width || surface.height !== target.canvas.height) {
    surface.width = target.canvas.width;
    surface.height = target.canvas.height;
  }
  const ctx = surface.getContext("2d")!;
  const dpr = target.canvas.width / Math.max(1, frame.width);
  for (const layer of compositeLayers(graph, figures)) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, surface.width, surface.height);
    // An independent Post reads the already composed picture, as it does in the engine.
    if (layer.figure.kind === "effect" && layer.figure.effect === "Post" && !layer.figure.child) ctx.drawImage(target.canvas, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderer.draw(ctx, layer.figure, frame.width, frame.height, frame);
    target.save();
    target.globalAlpha = layer.opacity;
    target.globalCompositeOperation = layer.blend;
    target.drawImage(surface, 0, 0, frame.width, frame.height);
    target.restore();
  }
}