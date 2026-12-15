import { describe, expect, it } from "vitest";
import { remapValue } from "./remap";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import type { Graph } from "./types";

const map = (input: number, options: Partial<{ inMin: number; inMax: number; outMin: number; outMax: number; curve: number; invert: boolean; clamp: boolean }> = {}) => {
  const p = { inMin: 0, inMax: 100, outMin: -30, outMax: 30, curve: 1, invert: false, clamp: true, ...options };
  return remapValue(input, p.inMin, p.inMax, p.outMin, p.outMax, p.curve, p.invert, p.clamp);
};
describe("Remap", () => {
  it("maps normal, reversed, inverted and degenerate ranges", () => {
    expect(remapValue(25, 0, 100, 0, 100, 1, false, true)).toBe(25);
    expect(map(50)).toBe(0); expect(map(0)).toBe(-30); expect(map(100)).toBe(30);
    expect(map(25, { inMin: 100, inMax: 0 })).toBe(15);
    expect(map(25, { outMin: 30, outMax: -30 })).toBe(15);
    expect(map(25, { invert: true })).toBe(15);
    expect(map(0, { inMin: 2, inMax: 2 })).toBe(-30);
    expect(map(0, { inMin: 2, inMax: 2, invert: true })).toBe(30);
  });
  it("applies signed curves, clamping and extrapolation without NaN", () => {
    expect(map(25, { curve: 2 })).toBeCloseTo(-26.25);
    expect(map(25, { curve: 0.5 })).toBe(0);
    expect(map(200)).toBe(30);
    expect(map(200, { clamp: false })).toBe(90);
    expect(map(-25, { clamp: false, curve: 0.5 })).toBe(-60);
    expect(Number.isFinite(map(-25, { clamp: false, curve: 2 }))).toBe(true);
  });
  it("smooths each evaluator frame and stays still at the same time", () => {
    const graph: Graph = { nodes: [{ id: "r", type: "Remap", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Remap"), smoothing: 0.3 } }], connections: [] };
    const e = new GraphEvaluator();
    const at = (time: number, input: number) => { graph.nodes[0].props.input = input; e.evaluate(graph, { time, width: 10, height: 10, pointer: { x: 0, y: 0 }, playing: false }); const result = e.inspectValue("r"); if (result.type !== "number") throw Error(); return result.value; };
    expect(at(0, 0)).toBe(0); const value = at(0.1, 100); expect(value).toBeCloseTo(100 * (1 - Math.exp(-0.1 / 0.3)));
    expect(at(0.1, 0)).toBe(value); expect(at(0, 40)).toBe(40);
    graph.nodes[0].props.smoothing = 0; expect(at(0.1, 75)).toBe(75);
  });
});
