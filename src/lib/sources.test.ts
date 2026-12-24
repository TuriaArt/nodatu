import { describe, expect, it, vi } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps, NODE_MAP, compatibleProps } from "./nodes";
import * as stores from "./stores";
import type { Graph, GraphNode } from "./types";

const evaluate = (type: string, props: Record<string, number | boolean> = {}) => {
  const node: GraphNode = { id: type, type, shape: "circle", x: 0, y: 0, props: { ...defaultProps(type), ...props } };
  return new GraphEvaluator().evaluate({ nodes: [node], connections: [] }, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true })[0];
};

describe("source controls", () => {
  it("resolves independent fill and stroke for all 2D shapes", () => {
    for (const type of ["Circle", "Square", "Triangle", "Polygon"]) {
      expect(evaluate(type, { fillOpacity: 35, strokeOpacity: 65, strokeWidth: 8, opacity: 50 })).toMatchObject({ kind: "shape", fillOpacity: 0.35, strokeOpacity: 0.65, strokeWidth: 8, opacity: 0.5, strokeColor: "rgb(255, 255, 255)" });
      expect(evaluate(type, { fillOpacity: -10, strokeOpacity: 150, strokeWidth: -5 })).toMatchObject({ fillOpacity: 0, strokeOpacity: 1, strokeWidth: 0 });
      for (const stream of ["Color", "Color Adjust"]) expect(compatibleProps(stream, type).map((prop) => prop.name)).toContain("strokeColor");
      for (const stream of ["Wave", "Remap", "Audio Analysis"]) for (const name of ["fillOpacity", "strokeOpacity", "strokeWidth"]) expect(compatibleProps(stream, type).map((prop) => prop.name)).toContain(name);
    }
  });
  it("applies connected colors, wave, remap and analysis independently", () => {
    const mock = vi.spyOn(stores, "liveAudioSnapshot").mockReturnValue({ frequencyData: new Uint8Array(1024), fftSize: 2048, sampleRate: 48000, rms: 0.2 });
    try {
      const node = (id: string, type: string, props: GraphNode["props"] = {}): GraphNode => ({ id, type, shape: "circle", x: 0, y: 0, props: { ...defaultProps(type), ...props } });
      const graph: Graph = { nodes: [node("shape", "Circle", { color: "#ff0000" }), node("color", "Color", { hue: 240, saturation: 100, luminosity: 50 }), node("wave", "Wave", { amplitude: 0, offset: 8 }), node("remap", "Remap", { input: 50, inMin: 0, inMax: 100, outMin: 0, outMax: 100 }), node("analysis", "Audio Analysis", { smooth: 0 })], connections: [
        { id: "color", from: "color", to: "shape", property: "strokeColor" },
        { id: "wave", from: "wave", to: "shape", property: "strokeWidth" },
        { id: "fill", from: "remap", to: "shape", property: "fillOpacity" },
        { id: "stroke", from: "analysis", to: "shape", property: "strokeOpacity", channel: "volume" },
      ] };
      const result = new GraphEvaluator().evaluate(graph, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true })[0];
      expect(result).toMatchObject({ kind: "shape", color: "rgb(255, 0, 0)", strokeColor: "rgb(0, 0, 255)", strokeWidth: 8, fillOpacity: 0.5, strokeOpacity: 0.5 });
    } finally { mock.mockRestore(); }
  });
  it("exposes signal animation speed and squash under honest names", () => {
    expect(evaluate("Signal", { speed: -2 })).toMatchObject({ kind: "signal", speed: -2 });
    expect(NODE_MAP.Signal.props.find((p) => p.name === "speed")).toMatchObject({ min: -10, max: 10, default: 3 });
    expect(evaluate("Bouncing", { squash: 12 })).toMatchObject({ kind: "bouncing", bounce: 12 });
    expect(NODE_MAP.Bouncing.props.some((p) => p.name === "bounciness")).toBe(false);
  });
  it("labels unsupported ISF and removes nonfunctional parameters", () => {
    expect(NODE_MAP["ISF Parser"].label).toContain("заглушка");
    expect(NODE_MAP["ISF Parser"].props.map((p) => p.name)).toEqual([]);
    expect(evaluate("ISF Parser")).toMatchObject({ kind: "placeholder", label: expect.stringContaining("заглушка") });
  });
  it("exposes a playback switch instead of an ineffective sound option", () => {
    expect(NODE_MAP.Video.props.find((p) => p.name === "play")).toMatchObject({ default: true });
    expect(NODE_MAP.Video.props.some((p) => p.name === "muted" || p.name === "autoplay")).toBe(false);
  });
});
