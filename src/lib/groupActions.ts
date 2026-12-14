import type { Graph, GraphNode, GroupBypass } from "./types";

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

const heldByOtherGroup = (groups: GroupBypass[], key: string, id: string) =>
  groups.some((group) => group.key !== key && group.nodeIds.includes(id));

const clearBeforeGroup = (node: GraphNode, bypassed: boolean): GraphNode => {
  const next: GraphNode = { ...node, bypassed };
  delete next.bypassBeforeGroup;
  return next;
};

/**
 * Whether this group's eye is currently in the "disabled / restore" state.
 * - If any member is currently active, clicking the eye should disable the group (false).
 * - If all members are bypassed and this group owns a lock -> ready to restore (true).
 * - If all members are bypassed and NOT completely held by another active group
 *   (e.g. after a previous frame was cancelled or nodes were manually bypassed) -> ready to restore/enable (true).
 * - If all members are already held by another active enclosing group -> not yet locked by this group (false).
 */
export function isGroupBypassed(graph: Graph, key: string, ids: string[]): boolean {
  const members = graph.nodes.filter((node) => ids.includes(node.id));
  if (!members.length) return false;
  if (!members.every((node) => Boolean(node.bypassed))) return false;
  const active = graph.groupBypasses ?? [];
  if (active.some((group) => group.key === key)) return true;
  return !members.every((node) => heldByOtherGroup(active, key, node.id));
}

/**
 * Group bypass using per-node `bypassBeforeGroup` so saved pre-group states survive
 * frame cancellation, Undo, and wrapping the same nodes in a new frame.
 */
export function toggleGroupBypass(graph: Graph, key: string, ids: string[]): Graph {
  const active = graph.groupBypasses ?? [];
  const existing = active.find((group) => group.key === key);
  const memberSet = new Set(ids);
  const members = graph.nodes.filter((node) => memberSet.has(node.id));
  if (!members.length) return graph;

  const otherActive = active.filter((group) => group.key !== key);

  if (!isGroupBypassed(graph, key, ids)) {
    const nodes = graph.nodes.map((node) => {
      if (!memberSet.has(node.id)) return node;
      const prev = heldByOtherGroup(otherActive, key, node.id)
        ? (node.bypassBeforeGroup ?? Boolean(node.bypassed))
        : Boolean(node.bypassed);
      return { ...node, bypassed: true, bypassBeforeGroup: prev };
    });
    const restoreIds = nodes
      .filter((node) => memberSet.has(node.id) && node.bypassBeforeGroup === false)
      .map((node) => node.id);
    const group: GroupBypass = { key, nodeIds: members.map((node) => node.id), restoreIds };
    return { ...graph, nodes, groupBypasses: [...otherActive, group] };
  }

  const unblockedIds = new Set(
    members.filter((node) => !heldByOtherGroup(otherActive, key, node.id)).map((node) => node.id),
  );
  const hasSavedRestore = members.some((node) => unblockedIds.has(node.id) && node.bypassBeforeGroup === false);
  const enableAllUnblocked = !existing && !hasSavedRestore;

  const nodes = graph.nodes.map((node) => {
    if (!unblockedIds.has(node.id)) return node;
    if (enableAllUnblocked) return clearBeforeGroup(node, false);
    if (node.bypassBeforeGroup !== undefined) return clearBeforeGroup(node, node.bypassBeforeGroup);
    return node;
  });

  const syncedOthers = otherActive.map((group) => ({
    ...group,
    restoreIds: group.nodeIds.filter((id) => nodes.find((n) => n.id === id)?.bypassBeforeGroup === false),
  }));

  return { ...graph, nodes, groupBypasses: syncedOthers };
}

/**
 * Cancelling a frame removes only the frame's active lock.
 * Each node retains its own `bypassBeforeGroup` so a new frame or nested frame can restore it.
 */
export function forgetGroupBypass(graph: Graph, key: string): Graph {
  const active = graph.groupBypasses;
  if (!active?.some((item) => item.key === key)) return graph;
  return { ...graph, groupBypasses: active.filter((item) => item.key !== key) };
}

/**
 * When converting a bypassed selection into a permanent frame, transfer the active lock
 * key from `selection:...` to `frame:<id>` so no orphan selection lock blocks the frame.
 */
export function adoptSelectionBypass(graph: Graph, ids: string[], frameId: string): Graph {
  const active = graph.groupBypasses;
  const selKey = selectionBypassKey(ids);
  if (!active?.some((item) => item.key === selKey)) return graph;
  const nextKey = frameBypassKey(frameId);
  return {
    ...graph,
    groupBypasses: active.map((item) => (item.key === selKey ? { ...item, key: nextKey } : item)),
  };
}

/** Manual bypass changes supersede any saved pre-group state on that node. */
export function toggleNodeBypass(graph: Graph, id: string): Graph {
  const nodes = graph.nodes.map((node) => (node.id === id ? clearBeforeGroup(node, !node.bypassed) : node));
  if (!graph.groupBypasses) return { ...graph, nodes };
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const groupBypasses = graph.groupBypasses
    .map((group) => ({
      ...group,
      restoreIds: group.restoreIds.filter((item) => item !== id),
    }))
    .filter((group) => group.nodeIds.some((nodeId) => Boolean(byId.get(nodeId)?.bypassed)));
  return { ...graph, nodes, groupBypasses };
}

export function removeGroupNodes(graph: Graph, ids: string[]): Graph {
  const removed = new Set(ids);
  return {
    ...graph,
    nodes: graph.nodes.filter((node) => !removed.has(node.id)),
    connections: graph.connections.filter((wire) => !removed.has(wire.from) && !removed.has(wire.to)),
    ...(graph.frames
      ? {
          frames: graph.frames
            .map((frame) => ({ ...frame, nodeIds: frame.nodeIds.filter((id) => !removed.has(id)) }))
            .filter((frame) => frame.nodeIds.length),
        }
      : {}),
    ...(graph.groupBypasses
      ? {
          groupBypasses: graph.groupBypasses
            .map((group) => ({
              ...group,
              nodeIds: group.nodeIds.filter((id) => !removed.has(id)),
              restoreIds: group.restoreIds.filter((id) => !removed.has(id)),
            }))
            .filter((group) => group.nodeIds.length),
        }
      : {}),
  };
}
