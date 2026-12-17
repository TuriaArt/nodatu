// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { GraphEvaluator, SceneRenderer } from "./engine";
import { particleImage } from "./particles";
import { defaultProps, compatibleProps } from "./nodes";
import type { Graph, GraphNode } from "./types";
import { validateProjectImport } from "./projectImport";
import { DEFAULT_RENDER } from "./initialGraph";
import * as stores from "./stores";
const node = (id: string, type: string, props: GraphNode["props"] = {}): GraphNode => ({ id, type, shape: "circle", x: 0, y: 0, props: { ...defaultProps(type), ...props } });
const frame = { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true };

describe("particle graph and rendering", () => {
  it("renders visible particles and freezes them on pause", () => {
    const graph: Graph = { nodes: [node("p", "Particles", { spread: 0, speed: 100, rate: 10 })], connections: [] };
    const evaluator = new GraphEvaluator();
    evaluator.evaluate(graph, frame);
    const figure = evaluator.evaluate(graph, { ...frame, time: .5 })[0];
    expect(figure).toMatchObject({ kind: "particles", radius: 4, opacity: 1 });
    if (figure.kind !== "particles") throw Error("missing particle figure");
    expect(figure.points).toHaveLength(5);
    const paused = evaluator.evaluate(graph, { ...frame, time: .5, playing: false })[0];
    expect(paused).toEqual(figure);
    const ctx = { canvas: document.createElement("canvas"), globalAlpha: 1, globalCompositeOperation: "source-over", save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillStyle: "" };
    new SceneRenderer().draw(ctx as unknown as CanvasRenderingContext2D, figure, 800, 600, frame);
    expect(ctx.arc).toHaveBeenCalledTimes(5); expect(ctx.fill).toHaveBeenCalledTimes(1);
  });
  it("applies lifetime fade to each particle without changing layer opacity", () => {
    const graph: Graph = { nodes: [node("p", "Particles", { rate: 4, speed: 0, lifetime: 1, fadeOut: 100, opacity: 50 })], connections: [] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    const fig = evaluator.evaluate(graph, { ...frame, time: 1 })[0];
    if (fig.kind !== "particles") throw Error("missing particle figure");
    expect(fig.opacity).toBe(.5); expect(fig.alphas).toEqual([.25, .5, .75, 1]);
    const filled: number[] = [];
    const ctx = { canvas: document.createElement("canvas"), globalAlpha: 1, globalCompositeOperation: "source-over", save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), arc: vi.fn(), fill: () => filled.push(ctx.globalAlpha), fillStyle: "" };
    new SceneRenderer().draw(ctx as unknown as CanvasRenderingContext2D, fig, 800, 600, frame);
    expect(filled).toEqual([.125, .25, .375, .5]);
  });
  it("takes numeric and color inputs, routes to effects and exposes positions for instancing", () => {
    const p = node("p", "Particles"), number = node("n", "Number", { value: 20 }), color = node("c", "Color", { hue: 0, saturation: 100, luminosity: 50 });
    const graph: Graph = { nodes: [p, number, color, node("blur", "Blur")], connections: [
      { id: "rate", from: "n", to: "p", property: "rate" }, { id: "color", from: "c", to: "p", property: "color" }, { id: "effect", from: "p", to: "blur", property: "input" },
    ] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    const output = evaluator.evaluate(graph, { ...frame, time: 1 })[0];
    expect(output).toMatchObject({ kind: "effect", child: { kind: "particles", color: "rgb(255, 0, 0)", points: { length: 20 } } });
    expect(compatibleProps("Audio Analysis", "Particles").map((prop) => prop.name)).toContain("rate");
    const withInstances: Graph = { nodes: [p, node("circle", "Circle")], connections: [{ id: "points", from: "p", to: "circle", property: "instance" }] };
    const e = new GraphEvaluator(); e.evaluate(withInstances, frame);
    expect(e.evaluate(withInstances, { ...frame, time: 1 }).find((item) => item.id === "circle")).toMatchObject({ kind: "instances", points: { length: 60 } });
    expect(validateProjectImport({ app: "NodaTU", version: 2, title: "test", settings: DEFAULT_RENDER, graph }).ok).toBe(true);
  });
  it("transforms particle positions and radius with Geometry Transform", () => {
    const graph: Graph = { nodes: [node("p", "Particles", { rate: 2, speed: 0, gravity: 0, x: 20, lifetime: 2, fadeOut: 100 }), node("t", "Geometry Transform", { x: 30, scale: 200 })], connections: [{ id: "w", from: "p", to: "t", property: "input" }] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    expect(evaluator.evaluate(graph, { ...frame, time: 1 })[0]).toMatchObject({ kind: "particles", radius: 8, points: [{ x: 70, y: 0 }, { x: 70, y: 0 }], alphas: [.75, 1] });
  });
  it("lets analyzer output control the rate of newly born particles", () => {
    const mock = vi.spyOn(stores, "liveAudioSnapshot").mockReturnValue({ frequencyData: new Uint8Array(1024), fftSize: 2048, sampleRate: 48000, rms: .2 });
    try {
      const graph: Graph = { nodes: [node("audio", "Audio Analysis", { smooth: 0 }), node("p", "Particles")], connections: [{ id: "w", from: "audio", to: "p", property: "rate", channel: "volume" }] };
      const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
      const fig = evaluator.evaluate(graph, { ...frame, time: 1 })[0];
      expect(evaluator.inspectProps("p").rate).toBe(50);
      expect(fig).toMatchObject({ kind: "particles", points: { length: 50 } });
    } finally { mock.mockRestore(); }
  });
  it.each(["drag", "turbulence", "fadeOut"])("connects analyzer output to %s", (property) => {
    const mock = vi.spyOn(stores, "liveAudioSnapshot").mockReturnValue({ frequencyData: new Uint8Array(1024), fftSize: 2048, sampleRate: 48000, rms: .2 });
    try {
      expect(compatibleProps("Audio Analysis", "Particles").map((prop) => prop.name)).toContain(property);
      const graph: Graph = { nodes: [node("audio", "Audio Analysis", { smooth: 0 }), node("p", "Particles", { rate: 4, speed: 0, lifetime: 1 })], connections: [{ id: "w", from: "audio", to: "p", property, channel: "volume" }] };
      const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
      const fig = evaluator.evaluate(graph, { ...frame, time: 1 })[0];
      expect(evaluator.inspectProps("p")[property]).toBe(50);
      if (fig.kind !== "particles") throw Error("missing particle figure");
      if (property === "fadeOut") expect(fig.alphas[0]).toBeLessThan(1);
      if (property === "turbulence") expect(fig.points[0].x).not.toBe(0);
    } finally { mock.mockRestore(); }
  });
  it("turns a connected image into colored points with independently adjustable depth and rotation", () => {
    const image = particleImage(2, 1, new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]));
    const graph: Graph = { nodes: [node("img", "Image", { src: "test" }), node("p", "Particles", { rate: 40, speed: 0, gravity: 0, imageDepth: 200, imageThickness: 0, cloudRotY: 90 })], connections: [{ id: "i", from: "img", to: "p", property: "input" }] };
    const evaluator = new GraphEvaluator(); evaluator.imageSampler = () => image;
    evaluator.evaluate(graph, frame);
    const fig = evaluator.evaluate(graph, { ...frame, time: 1 })[0];
    if (fig.kind !== "particles") throw Error("missing particles");
    expect(fig.points).toHaveLength(40); expect(new Set(fig.colors)).toEqual(new Set(["rgb(0, 0, 0)", "rgb(255, 255, 255)"]));
    fig.points.forEach((p, i) => expect(p.x).toBeCloseTo(fig.colors![i] === "rgb(255, 255, 255)" ? 100 : -100));
    const saved = fig.points.map(p => p.x);
    graph.nodes[1].props.imageThickness = 200;
    const updated = evaluator.evaluate(graph, { ...frame, time: 1, playing: false })[0];
    if (updated.kind !== "particles") throw Error("missing particles");
    expect(updated.points.map(p => p.x)).not.toEqual(saved);
    expect(compatibleProps("Image", "Particles").map(p => p.name)).toContain("input");
    expect(compatibleProps("Circle", "Particles").map(p => p.name)).not.toContain("input");
  });
  it("does not fall back to a point emitter while the connected image is unavailable", () => {
    const graph: Graph = { nodes: [node("img", "Image"), node("p", "Particles")], connections: [{ id: "i", from: "img", to: "p", property: "input" }] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    expect(evaluator.evaluate(graph, { ...frame, time: 1 })[0]).toMatchObject({ kind: "particles", points: [] });
  });
  it("clears particle state when bypassed, deleted or the timeline reverses", () => {
    const p = node("p", "Particles"); const graph: Graph = { nodes: [p], connections: [] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    expect(evaluator.evaluate(graph, { ...frame, time: 1 })[0]).toMatchObject({ points: { length: 60 } });
    p.bypassed = true; expect(evaluator.evaluate(graph, { ...frame, time: 1.1 })).toHaveLength(0);
    p.bypassed = false; expect(evaluator.evaluate(graph, { ...frame, time: 1.2 })[0]).toMatchObject({ points: { length: 0 } });
    evaluator.evaluate({ nodes: [], connections: [] }, { ...frame, time: 2 });
    expect(evaluator.evaluate(graph, { ...frame, time: 3 })[0]).toMatchObject({ points: { length: 0 } });
  });
});
