import { describe, expect, it, vi } from "vitest";
import { GraphEvaluator, SceneRenderer } from "./engine";
import { defaultProps, NODE_MAP, compatibleProps } from "./nodes";
import { sliderBounds } from "./paramRegistry";
import { readGraph } from "./projectImport";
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
  it("supports Noise fullFrame mode, round-trips saves, and raises width/height slider bounds to 1920", () => {
    const widthProp = NODE_MAP.Noise.props.find((p) => p.name === "width")!;
    const heightProp = NODE_MAP.Noise.props.find((p) => p.name === "height")!;
    expect(defaultProps("Noise").fullFrame).toBe(false);
    expect(sliderBounds("Noise", widthProp).max).toBe(1920);
    expect(sliderBounds("Noise", heightProp).max).toBe(1920);
    expect(evaluate("Noise", { fullFrame: true })).toMatchObject({ kind: "noise", fullFrame: true });

    const graph: Graph = {
      nodes: [{ id: "n1", type: "Noise", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Noise"), fullFrame: true, speed: 0.9 } }],
      connections: [],
    };
    expect(readGraph(graph, false).ok).toBe(true);
  });
  it("renders fullFrame Noise to full 1920x1080 with high-quality smoothing and a 256x144 aspect-preserving raster", () => {
    let rasterSize: { w: number; h: number } | null = null;
    const drawCalls: Array<{ x: number; y: number; w: number; h: number; smoothing: string }> = [];
    const makeCanvas = () => {
      const canvas: Record<string, unknown> = { width: 0, height: 0 };
      const ctx = {
        canvas,
        globalCompositeOperation: "source-over",
        globalAlpha: 1,
        fillStyle: "#000",
        strokeStyle: "#000",
        lineWidth: 1,
        filter: "none",
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "low",
        setTransform: () => undefined,
        clearRect: () => undefined,
        save: () => undefined,
        restore: () => undefined,
        translate: () => undefined,
        rotate: () => undefined,
        scale: () => undefined,
        fillRect: () => undefined,
        createImageData: (w: number, h: number) => {
          rasterSize = { w, h };
          return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
        },
        putImageData: () => undefined,
        drawImage: (_source: object, x: number, y: number, dw?: number, dh?: number) => {
          drawCalls.push({ x, y, w: dw ?? 0, h: dh ?? 0, smoothing: ctx.imageSmoothingQuality });
        },
      };
      canvas.getContext = () => ctx;
      return canvas;
    };

    const prevDocument = globalThis.document;
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "canvas" ? makeCanvas() : {}) });
    try {
      const graph: Graph = {
        nodes: [{ id: "n1", type: "Noise", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Noise"), fullFrame: true, width: 1280, height: 741, speed: 0.9 } }],
        connections: [],
      };
      const frame = { time: 1, width: 1920, height: 1080, pointer: { x: 0, y: 0 }, playing: true };
      const figures = new GraphEvaluator().evaluate(graph, frame);
      const target = makeCanvas() as unknown as HTMLCanvasElement;
      const renderer = new SceneRenderer();
      renderer.render(target.getContext("2d")!, graph, figures, frame, true);

      expect(rasterSize).toEqual({ w: 256, h: 144 });
      expect(drawCalls).toContainEqual({ x: -960, y: -540, w: 1920, h: 1080, smoothing: "high" });
    } finally {
      if (prevDocument === undefined) vi.unstubAllGlobals();
      else vi.stubGlobal("document", prevDocument);
    }
  });
});
