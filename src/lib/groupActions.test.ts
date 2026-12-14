import { describe, expect, it } from "vitest";
import { forgetGroupBypass, frameBypassKey, frameContents, removeGroupNodes, selectionBypassKey, toggleGroupBypass, toggleNodeBypass } from "./groupActions";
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
});
