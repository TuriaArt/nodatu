import type { Graph, GroupBypass } from "./types";

/** A saved frame follows its members; include nodes and nested frames inside its current bounds. */
export function frameContents(graph: Graph, frameId: string): string[] {
  const frame = graph.frames?.find((item) => item.id === frameId);
  if (!frame) return [];
  const members = graph.nodes.filter((node) => frame.nodeIds.includes(node.id));
  if (!members.length) return [];
  const bounds = (nodes: typeof members) => ({
    left: Math.min(...nodes.map((node) => node.x - (node.expanded ? 64 : 28))) - 28,
    right: Math.max(...nodes.map((node) => node.x + (node.expanded ? 64 : 28))) + 28,
    top: Math.min(...nodes.map((node) => node.y - 28)) - 28,
    bottom: Math.max(...nodes.map((node) => node.y + 28)) + 28,
  });
  const outer = bounds(members);
  const ids = new Set(frame.nodeIds);
  for (const node of graph.nodes) {
    if (node.x >= outer.left && node.x <= outer.right && node.y >= outer.top && node.y <= outer.bottom) ids.add(node.id);
  }
  for (const nested of graph.frames ?? []) {
    if (nested.id === frameId) continue;
    const nestedNodes = graph.nodes.filter((node) => nested.nodeIds.includes(node.id));
    if (!nestedNodes.length) continue;
    const inner = bounds(nestedNodes);
    if (inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom) {
      nested.nodeIds.forEach((id) => ids.add(id));
    }
  }
  return graph.nodes.filter((node) => ids.has(node.id)).map((node) => node.id);
}

export const selectionBypassKey = (ids: string[]) => `selection:${JSON.stringify([...ids].sort())}`;
export const frameBypassKey = (id: string) => `frame:${id}`;

/** Snapshot only nodes actually turned off; overlapping groups transfer restoration responsibility. */
export function toggleGroupBypass(graph: Graph, key: string, ids: string[]): Graph {
  const active = graph.groupBypasses ?? [];
  const existing = active.find((group) => group.key === key);
  if (!existing) {
    const members = graph.nodes.filter((node) => ids.includes(node.id));
    if (!members.length) return graph;
    const group: GroupBypass = { key, nodeIds: members.map((node) => node.id), restoreIds: members.filter((node) => !node.bypassed).map((node) => node.id) };
    return { ...graph, nodes: graph.nodes.map((node) => ids.includes(node.id) ? { ...node, bypassed: true } : node), groupBypasses: [...active, group] };
  }
  const others = active.filter((group) => group.key !== key).map((group) => ({ ...group, restoreIds: [...group.restoreIds] }));
  const restore = new Set<string>();
  for (const id of existing.restoreIds) {
    const blocking = others.find((group) => group.nodeIds.includes(id));
    if (blocking) { if (!blocking.restoreIds.includes(id)) blocking.restoreIds.push(id); }
    else restore.add(id);
  }
  return { ...graph, nodes: graph.nodes.map((node) => restore.has(node.id) ? { ...node, bypassed: false } : node), groupBypasses: others };
}

/** Cancelling a frame leaves nodes off, but nested active groups still own their restoration. */
export function forgetGroupBypass(graph: Graph, key: string): Graph {
  const group = graph.groupBypasses?.find((item) => item.key === key);
  if (!group) return graph;
  const others = graph.groupBypasses!.filter((item) => item.key !== key).map((item) => ({ ...item, restoreIds: [...item.restoreIds] }));
  for (const id of group.restoreIds) {
    const blocking = others.find((item) => item.nodeIds.includes(id));
    if (blocking && !blocking.restoreIds.includes(id)) blocking.restoreIds.push(id);
  }
  return { ...graph, groupBypasses: others };
}

/** Manual bypass changes supersede a group's saved state for that node. */
export function toggleNodeBypass(graph: Graph, id: string): Graph {
  return { ...graph, nodes: graph.nodes.map((node) => node.id === id ? { ...node, bypassed: !node.bypassed } : node),
    ...(graph.groupBypasses ? { groupBypasses: graph.groupBypasses.map((group) => ({ ...group, restoreIds: group.restoreIds.filter((item) => item !== id) })) } : {}) };
}

export function removeGroupNodes(graph: Graph, ids: string[]): Graph {
  const removed = new Set(ids);
  return { ...graph, nodes: graph.nodes.filter((node) => !removed.has(node.id)),
    connections: graph.connections.filter((wire) => !removed.has(wire.from) && !removed.has(wire.to)),
    ...(graph.frames ? { frames: graph.frames.map((frame) => ({ ...frame, nodeIds: frame.nodeIds.filter((id) => !removed.has(id)) })).filter((frame) => frame.nodeIds.length) } : {}),
    ...(graph.groupBypasses ? { groupBypasses: graph.groupBypasses.map((group) => ({ ...group, nodeIds: group.nodeIds.filter((id) => !removed.has(id)), restoreIds: group.restoreIds.filter((id) => !removed.has(id)) })).filter((group) => group.nodeIds.length) } : {}) };
}
