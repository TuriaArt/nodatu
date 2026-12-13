import { NODE_DEFS, NODE_MAP } from "./nodes";
import type { Graph, GraphNode, PropDef } from "./types";

const protectedPosition = new Set(["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation", "angle", "origin"]);
const numericParameters = new Set(["radius", "side", "size", "width", "height", "length", "spacing", "columns", "rows", "sides", "corner", "detail", "count", "segments", "speed", "frequency", "period", "harmonics", "roughness", "seed", "hue", "saturation", "luminosity", "strokeWidth", "pixels", "blur", "intensity", "sensitivity", "strength", "amount", "decay", "fade", "gain", "scale", "value", "colors", "opacity", "amplitude", "increment"]);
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

function randomNumber(def: PropDef, old: unknown, random: () => number): number {
  const step = def.step ?? 1;
  const base = typeof def.default === "number" ? def.default : 1;
  const extent = Math.max(Math.abs(base) * 0.7, step * 4);
  const min = Math.max(def.min ?? -Infinity, base - extent, ["radius", "side", "size", "width", "height", "length", "spacing"].includes(def.name) ? step : -Infinity);
  const max = Math.min(def.max ?? Infinity, base + extent);
  const count = Math.max(0, Math.floor((max - min) / step));
  let index = Math.min(count, Math.floor(random() * (count + 1)));
  let value = Number((min + index * step).toFixed(8));
  if (value === old && count > 0) { index = (index + 1) % (count + 1); value = Number((min + index * step).toFixed(8)); }
  return value;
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
      if (def.type === "number" && numericParameters.has(def.name)) props[def.name] = randomNumber(def, props[def.name], random);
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
      if (oldDef && node.props[def.name] !== undefined) fresh.props[def.name] = node.props[def.name];
    }
    replaced++;
    return { ...fresh, id: node.id, x: node.x, y: node.y, expanded: node.expanded, bypassed: node.bypassed };
  });
  const after = new Map(nodes.map((node) => [node.id, node]));
  const connections = graph.connections.filter((wire) => {
    const oldSource = before.get(wire.from), source = after.get(wire.from), oldTarget = before.get(wire.to), target = after.get(wire.to);
    const output = source && NODE_MAP[source.type]?.outputs;
    const previous = oldTarget && NODE_MAP[oldTarget.type]?.props.find((p) => p.name === wire.property);
    const input = target && NODE_MAP[target.type]?.props.find((p) => p.name === wire.property);
    return Boolean(oldSource && output === NODE_MAP[oldSource.type]?.outputs && previous && input && previous.type === input.type && input.type === output);
  });
  return { graph: { ...graph, nodes, connections }, replaced, detached: graph.connections.length - connections.length };
}
