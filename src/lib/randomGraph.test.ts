import { describe, expect, it } from "vitest";
import { randomGraph, RANDOM_EFFECTS, RANDOM_SOURCES } from "./randomGraph";
import { defaultProps, NODE_MAP } from "./nodes";
import { randomRange } from "./paramRegistry";
import { GraphEvaluator } from "./engine";
import type { GraphNode } from "./types";

let count = 0;
const makeNode = (type: string, x: number, y: number): GraphNode => ({ id: `${type}-${count++}`, type, x, y, shape: "circle", props: defaultProps(type) });
const rng = (source: number, effect: number, remaining: number) => {
  const values = [(source + 0.5) / RANDOM_SOURCES.length, (effect + 0.5) / RANDOM_EFFECTS.length];
  return () => values.shift() ?? remaining;
};

describe("random scenes", () => {
  it("centers all sources, keeps rotations at zero and only animates safe parameters", () => {
    for (let source = 0; source < RANDOM_SOURCES.length; source++) for (let effect = 0; effect < RANDOM_EFFECTS.length; effect++) for (const edge of [0, 0.999999]) {
      const graph = randomGraph(makeNode, rng(source, effect, edge));
      const sources = graph.nodes.filter((node) => NODE_MAP[node.type].family === "sources");
      expect(sources).toHaveLength(1);
      const node = sources[0];
      if (node.type === "Line" && graph.nodes[3].type === "Retro") expect(graph.nodes[3].props.pixels).toBe(1);
      expect(node.type).toBe(RANDOM_SOURCES[source]);
      expect([node.props.x, node.props.y]).toEqual([0, 0]);
      for (const name of ["z", "rot", "rotX", "rotY", "rotZ", "rotation"]) if (name in node.props) expect(node.props[name]).toBe(0);
      expect(graph.connections.filter((wire) => wire.to === node.id).map((wire) => wire.property)).not.toContain("x");
      expect(graph.connections.filter((wire) => wire.to === node.id).map((wire) => wire.property)).not.toContain("y");
      const animated = graph.connections.find((wire) => graph.nodes.find((n) => n.id === wire.from)?.type === "Wave")!;
      const wave = graph.nodes.find((n) => n.type === "Wave")!;
      expect(Number(wave.props.offset) - Number(wave.props.amplitude)).toBeGreaterThan(0);
      expect(["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation"]).not.toContain(animated.property);
      for (const time of [0, 0.5, 2, 100]) {
        const evaluator = new GraphEvaluator();
        evaluator.evaluate(graph, { time, width: 1280, height: 720, pointer: { x: 0, y: 0 }, playing: true });
        const actual = evaluator.inspectProps(node.id);
        expect([actual.x, actual.y]).toEqual([0, 0]);
        for (const name of ["z", "rot", "rotX", "rotY", "rotZ", "rotation"]) if (name in actual) expect(actual[name]).toBe(0);
        expect(Number(actual[animated.property])).toBeGreaterThan(0);
      }
      if ("opacity" in node.props) expect(node.props.opacity).toBeGreaterThan(0);
      if ("strokeWidth" in node.props) {
        if (["Circle", "Square", "Triangle", "Polygon"].includes(node.type)) expect(node.props.fillOpacity).toBeGreaterThan(0);
        else expect(node.props.strokeWidth).toBeGreaterThan(0);
      }
    }
  });
  it("keeps animated signals inside the audited range over 100 scenes per source", () => {
    for (let source = 0; source < RANDOM_SOURCES.length; source++) for (let i = 0; i < 100; i++) {
      const values = [(source + .5) / RANDOM_SOURCES.length, Math.random()];
      const graph = randomGraph(makeNode, () => values.shift() ?? Math.random());
      const target = graph.nodes[2], wave = graph.nodes[0];
      const wire = graph.connections.find((item) => item.from === wave.id && item.to === target.id)!;
      const prop = NODE_MAP[target.type].props.find((item) => item.name === wire.property)!;
      const range = randomRange(target.type, prop)!;
      expect(Number(wave.props.offset) - Number(wave.props.amplitude)).toBeGreaterThanOrEqual(range.min);
      expect(Number(wave.props.offset) + Number(wave.props.amplitude)).toBeLessThanOrEqual(range.max);
      for (const name of ["amplitude", "frequency", "offset"]) {
        const control = NODE_MAP.Wave.props.find((item) => item.name === name)!, zone = randomRange("Wave", control)!;
        expect(Number(wave.props[name])).toBeGreaterThanOrEqual(zone.min);
        expect(Number(wave.props[name])).toBeLessThanOrEqual(zone.max);
      }
    }
  });
  it("retains variation in safe scene properties", () => {
    const a = randomGraph(makeNode, rng(0, 0, 0));
    const b = randomGraph(makeNode, rng(0, 0, 0.999999));
    expect(a.nodes[1].props.hue).not.toBe(b.nodes[1].props.hue);
    expect(a.nodes[0].props.frequency).not.toBe(b.nodes[0].props.frequency);
    expect(a.nodes[0].props.offset).not.toBe(b.nodes[0].props.offset);
    expect(a.nodes[2].props.sides).not.toBe(b.nodes[2].props.sides);
  });
  it("leaves noise coordinates available for manual and connected control", () => {
    expect(NODE_MAP.Noise.props.filter((prop) => prop.name === "x" || prop.name === "y")).toMatchObject([
      { name: "x", type: "number", default: 0 }, { name: "y", type: "number", default: 0 },
    ]);
    const noise = makeNode("Noise", 0, 0), number = makeNode("Number", 0, 0);
    number.props.value = 75;
    const evaluator = new GraphEvaluator();
    const figures = evaluator.evaluate({ nodes: [noise, number], connections: [{ id: "x", from: number.id, to: noise.id, property: "x" }] }, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true });
    expect(figures[0]).toMatchObject({ kind: "noise", x: 75, y: 0 });
  });
});
