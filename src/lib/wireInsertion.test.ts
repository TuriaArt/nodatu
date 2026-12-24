// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import { insertIntoWire, recordWireInsertion, wireInsertionOptions } from "./wireInsertion";
import { validateProjectImport } from "./projectImport";
import { DEFAULT_RENDER } from "./initialGraph";
import { oscStore } from "./stores";
import type { Graph, GraphNode } from "./types";

const node = (id: string, type: string): GraphNode => ({ id, type, x: 0, y: 0, shape: "circle", props: defaultProps(type) });
const frame = { time: 0.5, width: 600, height: 400, pointer: { x: 0, y: 0 }, playing: true };

describe("wire insertion", () => {
  it("offers useful compatible number nodes and preserves the actual signal and target input", () => {
    const number = node("source", "Number"); number.props.value = 42;
    const circle = node("target", "Circle");
    const graph: Graph = { nodes: [number, circle], connections: [{ id: "wire", from: "source", to: "target", property: "x", accent: "data" }] };
    expect(wireInsertionOptions(graph, graph.connections[0]).map((x) => x.def.type)).toEqual(expect.arrayContaining(["Number", "Wave", "Counter"]));
    const updated = insertIntoWire(graph, "wire", node("middle", "Number"))!;
    expect(updated.connections).toEqual([{ id: "c-middle-input", from: "source", to: "middle", property: "value", accent: "data" }, { id: "wire", from: "middle", to: "target", property: "x", accent: "data" }]);
    const e = new GraphEvaluator(); e.evaluate(updated, frame);
    expect(e.inspectProps("target").x).toBe(42);
    expect(insertIntoWire(graph, "wire", node("bad", "Color"))).toBeNull();
    expect(graph.nodes).toHaveLength(2);
  });
  it("retains the selected analyzer channel on the upstream wire", () => {
    const graph: Graph = { nodes: [node("source", "Audio Analysis"), node("target", "Circle")], connections: [{ id: "wire", from: "source", to: "target", property: "radius", channel: "volume" }] };
    const result = insertIntoWire(graph, "wire", node("middle", "Number"))!;
    expect(result.connections[0].channel).toBe("volume");
    expect(result.connections[1].channel).toBeUndefined();
    expect(validateProjectImport({ app: "NodaTU", version: 2, title: "test", settings: DEFAULT_RENDER, graph: result }).ok).toBe(true);
  });
  it("includes every type-compatible node and orders by actual insertion frequency", () => {
    localStorage.clear();
    const graph: Graph = { nodes: [node("from", "Circle"), node("to", "Bloom")], connections: [{ id: "wire", from: "from", to: "to", property: "input" }] };
    const options = wireInsertionOptions(graph, graph.connections[0]);
    expect(options.length).toBeGreaterThan(10);
    expect(options.map((o) => o.def.type)).toContain("Blur");
    recordWireInsertion("Blur"); recordWireInsertion("Blur"); recordWireInsertion("Bloom");
    expect(wireInsertionOptions(graph, graph.connections[0]).slice(0, 2).map((o) => o.def.type)).toEqual(["Blur", "Bloom"]);
    localStorage.clear();
  });
  it("passes and adjusts a color without changing the target property, including .nod import", () => {
    const color = node("color", "Color"); color.props.hue = 45; color.props.saturation = 80; color.props.luminosity = 50;
    const circle = node("circle", "Circle");
    const graph: Graph = { nodes: [color, circle], connections: [{ id: "wire", from: "color", to: "circle", property: "color" }] };
    expect(wireInsertionOptions(graph, graph.connections[0]).map((x) => x.def.type)).toEqual(["Color Adjust"]);
    const adjusted = node("adjust", "Color Adjust");
    const result = insertIntoWire(graph, "wire", adjusted)!;
    const e = new GraphEvaluator(); e.evaluate(result, frame);
    expect(e.inspectProps("circle").color).toEqual({ h: 45, s: 80, l: 50 });
    adjusted.props.hueShift = 90; adjusted.props.saturationShift = -10;
    e.evaluate(result, frame); expect(e.inspectProps("circle").color).toEqual({ h: 135, s: 70, l: 50 });
    expect(validateProjectImport({ app: "NodaTU", version: 2, title: "test", settings: DEFAULT_RENDER, graph: result }).ok).toBe(true);
  });
  it("keeps instance geometry and permits transforming it instead of offering image effects", () => {
    const graph: Graph = { nodes: [node("sphere", "Sphere"), node("circle", "Circle")], connections: [{ id: "wire", from: "sphere", to: "circle", property: "instance" }] };
    expect(wireInsertionOptions(graph, graph.connections[0]).map((x) => x.def.type)).toContain("Geometry Transform");
    const transform = node("transform", "Geometry Transform");
    const result = insertIntoWire(graph, "wire", transform)!;
    const e = new GraphEvaluator(); e.evaluate(graph, frame);
    const before = e.inspectValue("circle");
    e.evaluate(result, frame); const after = e.inspectValue("circle");
    if (before.type !== "figure" || after.type !== "figure" || before.value?.kind !== "instances" || after.value?.kind !== "instances") throw Error("missing instances");
    expect(after.value.points).toEqual(before.value.points);
    transform.props.x = 20; e.evaluate(result, frame);
    const shifted = e.inspectValue("circle");
    if (shifted.type !== "figure" || shifted.value?.kind !== "instances") throw Error("missing shifted instances");
    expect(shifted.value.points[0].x).toBeCloseTo(before.value.points[0].x + 20);
  });
  it("inserts Multiply into an OSC Hub wire, preserving channel and scaling with offset", () => {
    oscStore.entries.set("/macro/1", {
      address: "/macro/1",
      value: 0.45,
      values: [0.45],
      text: null,
      updatedMs: 1,
      count: 1,
    });
    const hub = node("hub", "OSC Hub");
    hub.props.channels = "/macro/1\n/tempo";
    const circle = node("circle", "Circle");
    const graph: Graph = {
      nodes: [hub, circle],
      connections: [{ id: "wire", from: "hub", to: "circle", property: "radius", channel: "/macro/1" }],
    };
    expect(wireInsertionOptions(graph, graph.connections[0]).map((o) => o.def.type)).toContain("Multiply");
    const mult = node("mult", "Multiply");
    mult.props.multiplier = 100;
    mult.props.offset = 20;
    const result = insertIntoWire(graph, "wire", mult)!;
    expect(result.connections[0].channel).toBe("/macro/1");
    expect(result.connections[1].channel).toBeUndefined();
    const fig = new GraphEvaluator().evaluate(result, frame)[0];
    if (fig?.kind !== "shape") throw new Error("Circle missing");
    expect(fig.size).toBeCloseTo(65);
    expect(validateProjectImport({ app: "NodaTU", version: 2, title: "test", settings: DEFAULT_RENDER, graph: result }).ok).toBe(true);
    oscStore.entries.clear();
  });
  it("smooths Multiply output across successive frames", () => {
    const numNode = node("n", "Number");
    numNode.props.value = 0;
    const mult = node("m", "Multiply");
    mult.props.multiplier = 10;
    mult.props.smoothing = 0.2;
    const circle = node("c", "Circle");
    const g: Graph = {
      nodes: [numNode, mult, circle],
      connections: [
        { id: "w1", from: "n", to: "m", property: "input" },
        { id: "w2", from: "m", to: "c", property: "radius" },
      ],
    };
    const e = new GraphEvaluator();
    e.evaluate(g, { ...frame, time: 0 });
    numNode.props.value = 1;
    const fig = e.evaluate(g, { ...frame, time: 0.1 })[0];
    if (fig?.kind !== "shape") throw new Error("Circle missing");
    expect(fig.size).toBeGreaterThan(0);
    expect(fig.size).toBeLessThan(10);
  });
  it("supports Multiply values up to 1000000 and preserves them in project import", () => {
    const numNode = node("n", "Number");
    numNode.props.value = 0.0002;
    const mult = node("m", "Multiply");
    mult.props.multiplier = 1000000;
    const circle = node("c", "Circle");
    const g: Graph = {
      nodes: [numNode, mult, circle],
      connections: [
        { id: "w1", from: "n", to: "m", property: "input" },
        { id: "w2", from: "m", to: "c", property: "radius" },
      ],
    };
    const fig = new GraphEvaluator().evaluate(g, frame)[0];
    if (fig?.kind !== "shape") throw new Error("Circle missing");
    expect(fig.size).toBeCloseTo(200);
    expect(validateProjectImport({ app: "NodaTU", version: 2, title: "test", settings: DEFAULT_RENDER, graph: g }).ok).toBe(true);
  });
});
