import { describe, expect, it } from "vitest";
import { buildLayerChains, compositeLayers, reorderLayerGraph } from "./layers";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import type { Graph } from "./types";

const graph: Graph = { nodes: [
  { id: "noise", type: "Noise", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Noise"), _layerOrder: -3 } },
  { id: "circle", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), _layerOrder: 1 } },
], connections: [] };

describe("layer order", () => {
  it("sorts layer settings and the composition consistently", () => {
    expect(buildLayerChains(graph).map((c) => [c.id, c.order])).toEqual([["circle", 1], ["noise", -3]]);
    const figures = new GraphEvaluator().evaluate(graph, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true });
    expect(compositeLayers(graph, figures).map((layer) => layer.figure.id)).toEqual(["noise", "circle"]);
    const next = reorderLayerGraph(graph, ["noise", "circle"]);
    expect(buildLayerChains(next).map((c) => c.id)).toEqual(["noise", "circle"]);
    expect(compositeLayers(next, figures).map((layer) => layer.figure.id)).toEqual(["circle", "noise"]);
  });
});
