import { describe, expect, it } from "vitest";
import { adoptSelectionBypass, forgetGroupBypass, frameBypassKey, frameContents, isGroupBypassed, removeGroupNodes, selectionBypassKey, toggleGroupBypass, toggleNodeBypass } from "./groupActions";
import { readGraph } from "./projectImport";
import { GraphEvaluator } from "./engine";
import type { Graph } from "./types";

const fixture = (): Graph => ({
  nodes: Array.from({ length: 11 }, (_, i) => ({ id: `n${i}`, type: "Circle", shape: "circle", x: i === 10 ? 4000 : 200 + (i % 5) * 100, y: 200 + Math.floor(i / 5) * 100, props: {}, bypassed: i === 3 })),
  connections: [{ id: "edge", from: "n0", to: "n1", property: "x" }],
  frames: [{ id: "outer", label: "outer", nodeIds: ["n0", "n4", "n5", "n9"] }, { id: "inner", label: "inner", nodeIds: ["n1", "n2", "n6", "n7"] }],
});
const disabled = (graph: Graph) => graph.nodes.filter((n) => n.bypassed).map((n) => n.id);

describe("group node actions", () => {
  it("hides all ten geometrically contained nodes including the nested frame, but not the outside node", () => {
    const graph = fixture(), ids = frameContents(graph, "outer");
    expect(ids).toEqual(graph.nodes.slice(0, 10).map((n) => n.id));
    const hidden = toggleGroupBypass(graph, frameBypassKey("outer"), ids);
    expect(disabled(hidden)).toEqual(ids);
    const renderer = new GraphEvaluator();
    expect(renderer.evaluate({ ...hidden, nodes: hidden.nodes.filter((node) => node.id !== "n10"), connections: [] }, { time: 0, width: 500, height: 500, pointer: { x: 0, y: 0 }, playing: true })).toEqual([]);
    expect(disabled(toggleGroupBypass(hidden, frameBypassKey("outer"), ids))).toEqual(["n3"]);
    expect(readGraph(JSON.parse(JSON.stringify(hidden)), false)).toMatchObject({ ok: true, graph: { groupBypasses: hidden.groupBypasses } });
  });

  it("respects overlapping hides even when they are restored out of order", () => {
    for (const reverse of [false, true]) {
      let graph = fixture();
      const outer = frameContents(graph, "outer"), inner = frameContents(graph, "inner");
      graph = toggleGroupBypass(graph, frameBypassKey("outer"), outer);
      graph = toggleGroupBypass(graph, frameBypassKey("inner"), inner);
      const [first, second] = reverse ? [["inner", inner], ["outer", outer]] as const : [["outer", outer], ["inner", inner]] as const;
      graph = toggleGroupBypass(graph, frameBypassKey(first[0]), first[1]);
      expect(second[1].every((id) => graph.nodes.find((node) => node.id === id)?.bypassed)).toBe(true);
      graph = toggleGroupBypass(graph, frameBypassKey(second[0]), second[1]);
      expect(disabled(graph)).toEqual(["n3"]);
    }
  });

  it("preserves restoration for an active nested group when its outer frame is cancelled", () => {
    let graph = fixture();
    const outer = frameContents(graph, "outer"), inner = frameContents(graph, "inner");
    graph = toggleGroupBypass(graph, frameBypassKey("outer"), outer);
    graph = toggleGroupBypass(graph, frameBypassKey("inner"), inner);
    graph = forgetGroupBypass(graph, frameBypassKey("outer"));
    expect(outer.every((id) => graph.nodes.find((node) => node.id === id)?.bypassed)).toBe(true);
    graph = toggleGroupBypass(graph, frameBypassKey("inner"), inner);
    expect(inner.every((id) => graph.nodes.find((node) => node.id === id)?.bypassed === (id === "n3"))).toBe(true);
    expect(graph.nodes.find((node) => node.id === "n0")?.bypassed).toBe(true);
  });

  it("does not re-enable nodes manually changed after group hiding", () => {
    const graph = fixture(), ids = ["n0", "n3"], key = selectionBypassKey(ids);
    let hidden = toggleGroupBypass(graph, key, ids);
    hidden = toggleNodeBypass(hidden, "n0");
    hidden = toggleNodeBypass(hidden, "n0");
    expect(disabled(toggleGroupBypass(hidden, key, ids))).toContain("n0");
  });

  it("deletes nodes, links and empty nested frames together", () => {
    const graph = fixture(), result = removeGroupNodes(graph, frameContents(graph, "outer"));
    expect(result.nodes.map((node) => node.id)).toEqual(["n10"]);
    expect(result.connections).toEqual([]);
    expect(result.frames).toEqual([]);
  });

  it("restores nodes via a new frame after the original frame is cancelled", () => {
    let graph = fixture();
    const ids = frameContents(graph, "outer");
    graph = toggleGroupBypass(graph, frameBypassKey("outer"), ids);
    graph = { ...forgetGroupBypass(graph, frameBypassKey("outer")), frames: [] };
    expect(disabled(graph)).toEqual(ids);

    // Wrapping the same disabled nodes in a brand-new frame recognises and restores per-node states.
    graph = { ...graph, frames: [{ id: "replacement", label: "Новая", nodeIds: ids }] };
    expect(isGroupBypassed(graph, frameBypassKey("replacement"), ids)).toBe(true);
    graph = toggleGroupBypass(graph, frameBypassKey("replacement"), ids);
    expect(disabled(graph)).toEqual(["n3"]);
    expect(graph.nodes.every((node) => node.bypassBeforeGroup === undefined)).toBe(true);
  });

  it("keeps frame A nodes disabled while frame B toggles independently after frame A is cancelled", () => {
    let graph: Graph = {
      nodes: [
        { id: "a0", type: "Circle", shape: "circle", x: 100, y: 100, props: {}, bypassed: false },
        { id: "a1", type: "Circle", shape: "circle", x: 200, y: 100, props: {}, bypassed: false },
        { id: "b0", type: "Circle", shape: "circle", x: 700, y: 100, props: {}, bypassed: false },
        { id: "b1", type: "Circle", shape: "circle", x: 800, y: 100, props: {}, bypassed: true },
      ],
      connections: [],
      frames: [{ id: "frameA", label: "A", nodeIds: ["a0", "a1"] }],
    };
    graph = toggleGroupBypass(graph, frameBypassKey("frameA"), ["a0", "a1"]);
    graph = { ...forgetGroupBypass(graph, frameBypassKey("frameA")), frames: [] };

    graph = { ...graph, frames: [{ id: "frameB", label: "B", nodeIds: ["b0", "b1"] }] };
    graph = toggleGroupBypass(graph, frameBypassKey("frameB"), ["b0", "b1"]);
    expect(disabled(graph)).toEqual(["a0", "a1", "b0", "b1"]);
    graph = toggleGroupBypass(graph, frameBypassKey("frameB"), ["b0", "b1"]);
    expect(disabled(graph)).toEqual(["a0", "a1", "b1"]);

    // Later framing A still restores A cleanly.
    graph = { ...graph, frames: [...(graph.frames ?? []), { id: "frameA2", label: "A2", nodeIds: ["a0", "a1"] }] };
    graph = toggleGroupBypass(graph, frameBypassKey("frameA2"), ["a0", "a1"]);
    expect(disabled(graph)).toEqual(["b1"]);
  });

  it("respects individually re-enabled nodes across a subsequent group hide and restore", () => {
    let graph: Graph = {
      nodes: [
        { id: "n0", type: "Circle", shape: "circle", x: 100, y: 100, props: {}, bypassed: false },
        { id: "n1", type: "Circle", shape: "circle", x: 200, y: 100, props: {}, bypassed: false },
        { id: "n2", type: "Circle", shape: "circle", x: 300, y: 100, props: {}, bypassed: false },
      ],
      connections: [],
      frames: [{ id: "f1", label: "F1", nodeIds: ["n0", "n1", "n2"] }],
    };
    graph = toggleGroupBypass(graph, frameBypassKey("f1"), ["n0", "n1", "n2"]);
    graph = { ...forgetGroupBypass(graph, frameBypassKey("f1")), frames: [] };
    // Individually turn n0 back on; n1 and n2 remain off.
    graph = toggleNodeBypass(graph, "n0");
    expect(disabled(graph)).toEqual(["n1", "n2"]);

    // New frame over all 3: first eye click hides n0 too (saving n0=on, n1/n2=off); second restores n0 only.
    const key = frameBypassKey("f2");
    expect(isGroupBypassed(graph, key, ["n0", "n1", "n2"])).toBe(false);
    graph = toggleGroupBypass(graph, key, ["n0", "n1", "n2"]);
    expect(disabled(graph)).toEqual(["n0", "n1", "n2"]);
    graph = toggleGroupBypass(graph, key, ["n0", "n1", "n2"]);
    expect(disabled(graph)).toEqual(["n1", "n2"]);
  });

  it("transfers active selection bypass cleanly when converted into a permanent frame", () => {
    let graph: Graph = {
      nodes: [
        { id: "n0", type: "Circle", shape: "circle", x: 100, y: 100, props: {}, bypassed: false },
        { id: "n1", type: "Circle", shape: "circle", x: 200, y: 100, props: {}, bypassed: true },
      ],
      connections: [],
    };
    graph = toggleGroupBypass(graph, selectionBypassKey(["n0", "n1"]), ["n0", "n1"]);
    graph = adoptSelectionBypass(graph, ["n0", "n1"], "f-new");
    expect(isGroupBypassed(graph, frameBypassKey("f-new"), ["n0", "n1"])).toBe(true);
    graph = toggleGroupBypass(graph, frameBypassKey("f-new"), ["n0", "n1"]);
    expect(disabled(graph)).toEqual(["n1"]);
    expect(graph.groupBypasses).toEqual([]);
  });

  it("enables all nodes when a brand-new frame wraps individually bypassed nodes", () => {
    let graph: Graph = {
      nodes: [
        { id: "n0", type: "Circle", shape: "circle", x: 100, y: 100, props: {}, bypassed: true },
        { id: "n1", type: "Circle", shape: "circle", x: 200, y: 100, props: {}, bypassed: true },
      ],
      connections: [],
      frames: [{ id: "f1", label: "F1", nodeIds: ["n0", "n1"] }],
    };
    expect(isGroupBypassed(graph, frameBypassKey("f1"), ["n0", "n1"])).toBe(true);
    graph = toggleGroupBypass(graph, frameBypassKey("f1"), ["n0", "n1"]);
    expect(disabled(graph)).toEqual([]);
  });

  it("persists per-node bypassBeforeGroup and hydrates legacy groupBypasses on import", () => {
    const legacy = {
      nodes: [
        { id: "n0", type: "Circle", shape: "circle", x: 100, y: 100, props: {}, bypassed: true },
        { id: "n1", type: "Circle", shape: "circle", x: 200, y: 100, props: {}, bypassed: true },
      ],
      connections: [],
      frames: [{ id: "f1", label: "F1", nodeIds: ["n0", "n1"] }],
      groupBypasses: [{ key: "frame:f1", nodeIds: ["n0", "n1"], restoreIds: ["n0"] }],
    };
    const loaded = readGraph(legacy, false);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.graph.nodes[0].bypassBeforeGroup).toBe(false);
    expect(loaded.graph.nodes[1].bypassBeforeGroup).toBe(true);
    // Even if legacy frame f1 is cancelled after load, a new frame restores n0 and keeps n1 off.
    let g: Graph = { ...forgetGroupBypass(loaded.graph, frameBypassKey("f1")), frames: [] };
    g = toggleGroupBypass(g, frameBypassKey("f2"), ["n0", "n1"]);
    expect(disabled(g)).toEqual(["n1"]);
  });
});
