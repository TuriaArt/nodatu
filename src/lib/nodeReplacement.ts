import { NODE_MAP, nodeOutputChannels } from "./nodes";
import type { Graph, GraphNode, NodeDef } from "./types";

/** Prefer matching output and at least one input type; preserve library order within each tier. */
export function replacementSimilarity(source: NodeDef, candidate: NodeDef): number {
  const inputs = new Set(source.props.map((prop) => prop.type));
  const candidateInputs = new Set(candidate.props.map((prop) => prop.type));
  const inputMatches = (!inputs.size && !candidateInputs.size) || [...candidateInputs].some((type) => inputs.has(type));
  return Number(source.outputs === candidate.outputs) + Number(inputMatches);
}

/** Replace atomically, retaining only identically named and typed inputs and the same output type. */
export function replaceGraphNode(graph: Graph, oldId: string, replacement: GraphNode): { graph: Graph; detached: number } | null {
  const old = graph.nodes.find((node) => node.id === oldId);
  const before = old && NODE_MAP[old.type], after = NODE_MAP[replacement.type];
  if (!old || !before || !after || graph.nodes.some((node) => node.id === replacement.id)) return null;
  const nodes = graph.nodes.map((node) => node.id === oldId ? { ...replacement, x: old.x, y: old.y, expanded: old.expanded } : node);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  let detached = 0;
  const connections = graph.connections.flatMap((connection) => {
    if (connection.from !== oldId && connection.to !== oldId) return [connection];
    const from = connection.from === oldId ? replacement.id : connection.from;
    const to = connection.to === oldId ? replacement.id : connection.to;
    const source = byId.get(from), target = byId.get(to);
    const sourceType = source && NODE_MAP[source.type]?.outputs;
    const targetProp = target && NODE_MAP[target.type]?.props.find((prop) => prop.name === connection.property);
    const oldInput = before.props.find((prop) => prop.name === connection.property);
    const newInput = after.props.find((prop) => prop.name === connection.property);
    const outputMatches = connection.from !== oldId || before.outputs === after.outputs;
    const inputMatches = connection.to !== oldId || Boolean(oldInput && newInput && oldInput.type === newInput.type);
    if (!outputMatches || !inputMatches || !sourceType || !targetProp || sourceType !== targetProp.type) { detached++; return []; }
    if (connection.from !== oldId) return [{ ...connection, from, to }];
    const { channel: oldChannel, ...rest } = connection;
    const channels = source ? nodeOutputChannels(source) : [];
    const channel = channels.find((item) => item.id === oldChannel)?.id ?? channels[0]?.id;
    return [{ ...rest, from, to, ...(channel ? { channel } : {}) }];
  });
  return { graph: { ...graph, nodes, connections, ...(graph.frames ? { frames: graph.frames.map((frame) => ({ ...frame, nodeIds: frame.nodeIds.map((id) => id === oldId ? replacement.id : id) })) } : {}) }, detached };
}
