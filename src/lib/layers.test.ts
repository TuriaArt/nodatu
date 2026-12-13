import { describe, expect, it } from "vitest";
import { buildLayerChains, compositeLayers, promoteNewLayers, reorderLayerGraph } from "./layers";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import type { Graph } from "./types";

const graph: Graph = { nodes: [
  { id: "noise", type: "Noise", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Noise"), _layerOrder: -3 } },
  { id: "circle", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), _layerOrder: 1 } },
], connections: [] };

describe("layer order", () => {
  it("puts added outputs above existing layers and preserves copied relative order", () => {
    const next: Graph = { ...graph, nodes: [...graph.nodes,
      { id: "new1", type: "Square", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Square"), _layerOrder: -8, _layerVisible: false } },
      { id: "new2", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), _layerOrder: -5 } },
    ] };
    const result = promoteNewLayers(next, ["new1", "new2"]);
    expect(buildLayerChains(result).map((c) => [c.id, c.order])).toEqual([["new2", 3], ["new1", 2], ["circle", 1], ["noise", -3]]);
    expect(result.nodes.find((n) => n.id === "new1")?.props._layerVisible).toBe(true);
    const figures = new GraphEvaluator().evaluate(result, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true });
    expect(compositeLayers(result, figures).map((layer) => layer.figure.id)).toEqual(["noise", "circle", "new1", "new2"]);
  });
  it("does not promote a new input inside a chain, and handles a maximum order", () => {
    const next: Graph = { nodes: [
      { ...graph.nodes[1], props: { ...graph.nodes[1].props, _layerOrder: 1000 } },
      { id: "square", type: "Square", shape: "circle", x: 0, y: 0, props: defaultProps("Square") },
      { id: "number", type: "Number", shape: "circle", x: 0, y: 0, props: defaultProps("Number") },
    ], connections: [] };
    expect(promoteNewLayers(next, ["number"])).toBe(next);
    expect(buildLayerChains(promoteNewLayers(next, ["square"])).map((chain) => [chain.id, chain.order])).toEqual([["square", 1], ["circle", 0]]);
    const connected: Graph = { ...next, connections: [{ id: "w", from: "square", to: "circle", property: "input" }] };
    expect(promoteNewLayers(connected, ["square"])).toBe(connected);
  });
  it("sorts layer settings and the composition consistently", () => {
    expect(buildLayerChains(graph).map((c) => [c.id, c.order])).toEqual([["circle", 1], ["noise", -3]]);
    const figures = new GraphEvaluator().evaluate(graph, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true });
    expect(compositeLayers(graph, figures).map((layer) => layer.figure.id)).toEqual(["noise", "circle"]);
    const next = reorderLayerGraph(graph, ["noise", "circle"]);
    expect(buildLayerChains(next).map((c) => c.id)).toEqual(["noise", "circle"]);
    expect(compositeLayers(next, figures).map((layer) => layer.figure.id)).toEqual(["circle", "noise"]);
  });
});
