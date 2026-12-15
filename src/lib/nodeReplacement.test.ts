import { describe, expect, it } from "vitest";
import { replacementSimilarity, replaceGraphNode } from "./nodeReplacement";
import { NODE_MAP } from "./nodes";
import type { Connection, Graph, GraphNode } from "./types";

const node = (id: string, type: string, x = 10, y = 20): GraphNode => ({ id, type, x, y, shape: "circle", props: {} });
const wire = (id: string, from: string, to: string, property: string): Connection => ({ id, from, to, property });
const graph: Graph = {
  nodes: [node("wave", "Wave"), node("color", "Color"), node("circle", "Circle", 123.5, 456.5), node("bloom", "Bloom")],
  connections: [wire("radius", "wave", "circle", "radius"), wire("x", "wave", "circle", "x"), wire("color", "color", "circle", "color"), wire("out", "circle", "bloom", "input")],
};
describe("node replacement", () => {
  it("ranks matching input and output types ahead of partial and unrelated matches", () => {
    const source = NODE_MAP.Circle;
    expect(replacementSimilarity(source, NODE_MAP.Square)).toBe(2);
    expect(replacementSimilarity(source, NODE_MAP.Number)).toBe(1);
    expect(replacementSimilarity(source, { ...NODE_MAP.Number, props: [] })).toBe(0);
  });
  it("retains every wire, identity and center on the same type", () => {
    const result = replaceGraphNode(graph, "circle", node("new", "Circle"))!;
    expect(result.detached).toBe(0);
    expect(result.graph.nodes.find((n) => n.id === "new")).toMatchObject({ x: 123.5, y: 456.5 });
    expect(result.graph.connections.map((c) => c.id)).toEqual(["radius", "x", "color", "out"]);
    expect(result.graph.connections.filter((c) => c.to === "new")).toHaveLength(3);
    expect(result.graph.connections.find((c) => c.id === "out")?.from).toBe("new");
  });
  it("drops mismatched ports without mapping them to a different property", () => {
    const result = replaceGraphNode(graph, "circle", node("new", "Square"))!;
    expect(result.detached).toBe(1);
    expect(result.graph.connections.map((c) => c.id)).toEqual(["x", "color", "out"]);
    expect(result.graph.connections.find((c) => c.id === "x")).toMatchObject({ to: "new", property: "x" });
    expect(graph.nodes.some((n) => n.id === "circle")).toBe(true);
  });
  it("does not transfer outgoing connections when output types differ", () => {
    const result = replaceGraphNode(graph, "circle", node("new", "Number"))!;
    expect(result.detached).toBe(4);
    expect(result.graph.connections).toHaveLength(0);
  });
  it("keeps compatible channels and normalizes them when the source is replaced", () => {
    const g: Graph = { nodes: [node("a", "Audio Analysis"), node("c", "Circle")], connections: [{ id: "w", from: "a", to: "c", property: "radius", channel: "volume" }] };
    expect(replaceGraphNode(g, "a", node("b", "Audio Analysis"))!.graph.connections[0].channel).toBe("volume");
    const single = replaceGraphNode(g, "a", node("b", "Number"))!.graph;
    expect(single.connections[0].channel).toBeUndefined();
    expect(replaceGraphNode(single, "b", node("d", "Audio Analysis"))!.graph.connections[0].channel).toBe("kick");
  });
  it("rejects missing nodes, unknown definitions and duplicate IDs", () => {
    expect(replaceGraphNode(graph, "missing", node("new", "Circle"))).toBeNull();
    expect(replaceGraphNode(graph, "circle", node("new", "Unknown"))).toBeNull();
    expect(replaceGraphNode(graph, "circle", node("wave", "Circle"))).toBeNull();
  });
});
