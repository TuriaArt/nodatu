import { NODE_DEFS, NODE_MAP, nodeOutputChannels } from "./nodes";
import { randomInRange, randomRange } from "./paramRegistry";
import type { Graph, GraphNode } from "./types";

const protectedPosition = new Set(["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation", "angle", "origin", "fov"]);
const figure2d = ["Circle", "Square", "Triangle", "Polygon", "Line", "Grid"];
const figure3d = ["Cube", "Pyramid", "Sphere", "Plane"];
const media = ["Image", "Video"];
const procedural = ["Signal", "Noise"];

function scope(graph: Graph, ids: string[]) {
  return new Set(ids.length ? ids : graph.nodes.map((node) => node.id));
}

/** Conservatively avoid changing a modulator that can drive a spatial input. */
function spatialDrivers(graph: Graph): Set<string> {
  const blocked = new Set(graph.connections.filter((wire) => protectedPosition.has(wire.property)).map((wire) => wire.from));
  let size = -1;
  while (size !== blocked.size) {
    size = blocked.size;
    for (const wire of graph.connections) if (blocked.has(wire.to)) blocked.add(wire.from);
  }
  return blocked;
}

export function randomizeParameters(graph: Graph, ids: string[], random: () => number = Math.random): { graph: Graph; skipped: number } {
  const selected = scope(graph, ids), blocked = spatialDrivers(graph);
  let skipped = 0;
  const nodes = graph.nodes.map((node) => {
    if (!selected.has(node.id)) return node;
    if (blocked.has(node.id)) { skipped++; return node; }
    const props = { ...node.props };
    for (const def of NODE_MAP[node.type]?.props ?? []) {
      if (def.hidden || protectedPosition.has(def.name)) continue;
      const range = randomRange(node.type, def);
      if (range) props[def.name] = randomInRange(range, random, props[def.name]);
      if (def.type === "color") {
        let color = `#${Math.floor(random() * 0x1000000).toString(16).padStart(6, "0")}`;
        if (color.toLowerCase() === String(props[def.name] ?? def.default).toLowerCase()) color = color === "#ffffff" ? "#000000" : `#${(parseInt(color.slice(1), 16) + 1).toString(16).padStart(6, "0")}`;
        props[def.name] = color;
      }
    }
    return { ...node, props };
  });
  return { graph: { ...graph, nodes }, skipped };
}

function candidates(type: string): string[] {
  if (figure2d.includes(type)) return figure2d.filter((item) => item !== type);
  if (figure3d.includes(type)) return figure3d.filter((item) => item !== type);
  if (media.includes(type)) return media.filter((item) => item !== type);
  if (procedural.includes(type)) return procedural.filter((item) => item !== type);
  const def = NODE_MAP[type];
  if (!def || (def.family !== "effects" && def.family !== "streams" && def.family !== "tools")) return [];
  return NODE_DEFS.filter((item) => item.type !== type && item.family === def.family && item.outputs === def.outputs).map((item) => item.type);
}

/** Keep stable IDs, then check wires against both final endpoints in one pass. */
export function randomizeNodes(graph: Graph, ids: string[], makeNode: (type: string, x: number, y: number) => GraphNode, random: () => number = Math.random): { graph: Graph; replaced: number; detached: number } {
  const selected = scope(graph, ids), before = new Map(graph.nodes.map((node) => [node.id, node]));
  let replaced = 0;
  const nodes = graph.nodes.map((node) => {
    const choices = selected.has(node.id) ? candidates(node.type) : [];
    if (!choices.length) return node;
    const type = choices[Math.min(choices.length - 1, Math.floor(random() * choices.length))];
    const fresh = makeNode(type, node.x, node.y);
    for (const def of NODE_MAP[type].props) {
      const oldDef = NODE_MAP[node.type]?.props.find((p) => p.name === def.name && p.type === def.type);
      if (oldDef && node.props[def.name] !== undefined) {
        const value = node.props[def.name];
        fresh.props[def.name] = def.type === "number" && typeof value === "number" ? Math.max(def.min ?? -Infinity, Math.min(def.max ?? Infinity, value)) : value;
      }
    }
    replaced++;
    return { ...fresh, id: node.id, x: node.x, y: node.y, expanded: node.expanded, bypassed: node.bypassed };
  });
  const after = new Map(nodes.map((node) => [node.id, node]));
  const connections = graph.connections.flatMap((wire) => {
    const oldSource = before.get(wire.from), source = after.get(wire.from), oldTarget = before.get(wire.to), target = after.get(wire.to);
    const output = source && NODE_MAP[source.type]?.outputs;
    const previous = oldTarget && NODE_MAP[oldTarget.type]?.props.find((p) => p.name === wire.property);
    const input = target && NODE_MAP[target.type]?.props.find((p) => p.name === wire.property);
    if (!(oldSource && source && output === NODE_MAP[oldSource.type]?.outputs && previous && input && previous.type === input.type && input.type === output)) return [];
    if (oldSource.type === source.type) return [wire];
    const { channel: oldChannel, ...rest } = wire;
    const channels = nodeOutputChannels(source);
    const channel = channels.find((item) => item.id === oldChannel)?.id ?? channels[0]?.id;
    return [{ ...rest, ...(channel ? { channel } : {}) }];
  });
  return { graph: { ...graph, nodes, connections }, replaced, detached: graph.connections.length - connections.length };
}
