import { describe, expect, it } from "vitest";
import { displacePixels, maskPixels, softBloomHighlights } from "./effectPixels";
import { GraphEvaluator, isOutputChainEnd } from "./engine";
import { compatibleProps, defaultProps } from "./nodes";
import type { Graph } from "./types";

describe("image effects", () => {
  it("increases luminance-weighted glow coverage smoothly through the full range", () => {
    const base = new Uint8ClampedArray([32, 32, 32, 255, 240, 240, 240, 120, 255, 0, 0, 255]);
    const results = [0, 0.25, 0.5, 0.75, 1].map((value) => { const data = base.slice(); softBloomHighlights(data, value); return data; });
    for (const pixel of [0, 1, 2]) {
      const alpha = results.map((data) => data[pixel * 4 + 3]);
      expect(alpha[0]).toBe(0);
      for (let i = 1; i < alpha.length; i++) expect(alpha[i]).toBeGreaterThan(alpha[i - 1]);
      expect(alpha[2]).toBeLessThanOrEqual(Math.ceil(alpha[4] / 2));
    }
    expect(results[4][7]).toBeGreaterThan(results[4][3]);
    expect([...results[4].slice(0, 3)]).toEqual([32, 32, 32]);
  });
  it("converts luminance and alpha masks and inverts coverage", () => {
    const alpha = new Uint8ClampedArray([128, 128, 128, 128]);
    const luma = alpha.slice(), inverse = alpha.slice();
    maskPixels(alpha, "alpha", false); maskPixels(luma, "luminance", false); maskPixels(inverse, "luminance", true);
    expect(alpha[3]).toBe(128); expect(luma[3]).toBe(64); expect(inverse[3]).toBe(191);
  });
  it("uses neutral map channels, independent signed offsets and transparent outside", () => {
    const source = new Uint8ClampedArray([255,0,0,255, 0,255,0,255, 0,0,255,255]);
    const neutral = new Uint8ClampedArray([128,128,0,255, 128,128,0,255, 128,128,0,255]);
    expect(displacePixels(source, neutral, 3, 1, 2, 0)).toEqual(source);
    const map = new Uint8ClampedArray([255,128,0,255, 255,128,0,255, 255,128,0,255]);
    expect([...displacePixels(source, map, 3, 1, 1, 0)]).toEqual([0,0,0,0, 255,0,0,255, 0,255,0,255]);
    expect([...displacePixels(source, map, 3, 1, -1, 0)]).toEqual([0,255,0,255, 0,0,255,255, 0,0,0,0]);
  });
  it.each([["Mask", "mask"], ["Blend", "overlay"], ["Displace", "map"]])("%s accepts two images as one output layer", (effect, secondary) => {
    const graph: Graph = { nodes: [
      { id: "a", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") },
      { id: "b", type: "Square", shape: "circle", x: 0, y: 0, props: defaultProps("Square") },
      { id: "fx", type: effect, shape: "circle", x: 0, y: 0, props: defaultProps(effect) },
    ], connections: [ { id: "one", from: "a", to: "fx", property: "input" }, { id: "two", from: "b", to: "fx", property: secondary } ] };
    expect(compatibleProps("Square", effect).filter((p) => p.type === "figure").map((p) => p.name)).toEqual(["input", secondary]);
    expect(graph.nodes.map((n) => isOutputChainEnd(graph, n))).toEqual([false, false, true]);
    const output = new GraphEvaluator().evaluate(graph, { time: 0, width: 400, height: 300, pointer: { x: 0, y: 0 }, playing: true });
    expect(output).toHaveLength(1); expect(output[0]).toMatchObject({ kind: "effect", child: { id: "a" }, auxiliary: { id: "b" } });
  });
});
