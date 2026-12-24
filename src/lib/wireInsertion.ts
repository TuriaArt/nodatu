import { NODE_DEFS, NODE_MAP, compatibleProps, compatiblePropsForNode } from "./nodes";
import type { Connection, Graph, GraphNode, NodeDef } from "./types";

export interface WireInsertionOption { def: NodeDef; input: string }

const USAGE_KEY = "nodatu-wire-insert-usage-v1";
const preferredInputs: Record<string, string> = { Number: "value", Wave: "offset", Counter: "offset", "Color Adjust": "inputColor", Text: "value", "Geometry Transform": "input" };

function readUsage(): Record<string, number> {
  try {
    const value = JSON.parse(localStorage.getItem(USAGE_KEY) ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
export function recordWireInsertion(type: string): void {
  try {
    const usage = readUsage();
    const count = Number(usage[type]);
    usage[type] = Number.isFinite(count) && count > 0 ? count + 1 : 1;
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
  } catch { /* preferences are optional */ }
}

/** Include every node with a compatible input and output; most-used types first. */
export function wireInsertionOptions(graph: Graph, connection: Connection): WireInsertionOption[] {
  const from = graph.nodes.find((node) => node.id === connection.from);
  const to = graph.nodes.find((node) => node.id === connection.to);
  if (!from || !to || !compatiblePropsForNode(graph, from.type, to, connection.id).some((prop) => prop.name === connection.property)) return [];
  const usage = readUsage();
  return NODE_DEFS.flatMap((def) => {
    if (!compatiblePropsForNode(graph, def.type, to, connection.id).some((prop) => prop.name === connection.property)) return [];
    const inputs = compatibleProps(from.type, def.type);
    const preferred = preferredInputs[def.type] ?? (def.family === "sources" && NODE_MAP[from.type]?.outputs === "figure" ? "instance" : "input");
    const input = inputs.find((prop) => prop.name === preferred) ?? inputs[0];
    return input ? [{ def, input: input.name }] : [];
  }).sort((a, b) => (Number(usage[b.def.type]) || 0) - (Number(usage[a.def.type]) || 0));
}

/** One atomic graph edit, preserving the target input, original wire ID and direction. */
export function insertIntoWire(graph: Graph, connectionId: string, node: GraphNode): Graph | null {
  const wire = graph.connections.find((item) => item.id === connectionId);
  if (!wire || graph.nodes.some((item) => item.id === node.id)) return null;
  const option = wireInsertionOptions(graph, wire).find((item) => item.def.type === node.type);
  if (!option) return null;
  let id = `c-${node.id}-input`;
  while (graph.connections.some((item) => item.id === id)) id += "-1";
  const upstream: Connection = { id, from: wire.from, to: node.id, property: option.input, accent: wire.accent, ...(wire.channel ? { channel: wire.channel } : {}) };
  const { channel: _oldChannel, ...rest } = wire;
  const outputChannel = NODE_MAP[node.type]?.outputChannels?.[0]?.id;
  const downstream: Connection = { ...rest, from: node.id, ...(outputChannel ? { channel: outputChannel } : {}) };
  return { ...graph, nodes: [...graph.nodes, node], connections: graph.connections.flatMap((item) => item.id === wire.id ? [upstream, downstream] : [item]) };
}
