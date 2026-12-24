import { describe, expect, it, vi } from "vitest";
import { blendCandidateInputDefs, blendVisibleInputDefs, nextBlendInputProperty } from "./blendInputs";
import { displacePixels, maskPixels, softBloomHighlights } from "./effectPixels";
import { GraphEvaluator, SceneRenderer, isOutputChainEnd, type EffectFigure } from "./engine";
import { buildLayerChains, compositeLayers } from "./layers";
import { replaceGraphNode } from "./nodeReplacement";
import { availableConnectionProps, compatibleProps, compatiblePropsForNode, defaultProps } from "./nodes";
import { readGraph } from "./projectImport";
import { insertIntoWire, wireInsertionOptions } from "./wireInsertion";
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

  it("supports unlimited dynamic Blend inputs, round-trips saves, and keeps extra sources out of top-level layers", () => {
    const graph: Graph = {
      nodes: [
        { id: "a", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") },
        { id: "b", type: "Square", shape: "circle", x: 0, y: 0, props: defaultProps("Square") },
        { id: "c", type: "Triangle", shape: "circle", x: 0, y: 0, props: defaultProps("Triangle") },
        { id: "d", type: "Polygon", shape: "circle", x: 0, y: 0, props: defaultProps("Polygon") },
        { id: "fx", type: "Blend", shape: "circle", x: 0, y: 0, props: defaultProps("Blend") },
      ],
      connections: [
        { id: "c1", from: "a", to: "fx", property: "input" },
        { id: "c2", from: "b", to: "fx", property: "overlay" },
        { id: "c3", from: "c", to: "fx", property: "input3" },
        { id: "c4", from: "d", to: "fx", property: "input4" },
      ],
    };

    expect(graph.nodes.map((n) => isOutputChainEnd(graph, n))).toEqual([false, false, false, false, true]);
    expect(nextBlendInputProperty(graph.connections, "fx")).toBe("input5");
    expect(blendVisibleInputDefs(graph.connections, "fx").map((p) => p.name)).toEqual(["input", "overlay", "input3", "input4", "input5"]);
    expect(compatiblePropsForNode(graph, "Circle", graph.nodes[4]).map((p) => p.name)).toEqual(["input", "overlay", "input3", "input4", "input5"]);
    // Inspecting the last connected wire must not endlessly inflate slots beyond input4.
    expect(availableConnectionProps(graph, graph.connections[3]).map((p) => p.name)).toEqual(["input4"]);
    expect(blendCandidateInputDefs(graph.connections, "fx", "c4").map((p) => p.name)).toEqual(["input", "overlay", "input3", "input4"]);

    const parsed = readGraph(graph, false);
    expect(parsed.ok).toBe(true);

    const output = new GraphEvaluator().evaluate(graph, { time: 0, width: 400, height: 300, pointer: { x: 0, y: 0 }, playing: true });
    expect(output).toHaveLength(1);
    expect(output[0]).toMatchObject({
      kind: "effect",
      effect: "Blend",
      child: { id: "a" },
      auxiliary: { id: "b" },
      extraChildren: [{ id: "c" }, { id: "d" }],
    });

    const chains = buildLayerChains(graph);
    expect(chains).toHaveLength(1);
    expect(chains[0].nodes.sort()).toEqual(["a", "b", "c", "d", "fx"]);

    // Wire insertion and node replacement preserve dynamic input3/input4 slots.
    const blur = { id: "blur1", type: "Blur", shape: "rounded" as const, x: 0, y: 0, props: defaultProps("Blur") };
    expect(wireInsertionOptions(graph, graph.connections[2]).some((opt) => opt.def.type === "Blur")).toBe(true);
    const inserted = insertIntoWire(graph, "c3", blur);
    expect(inserted?.connections.some((c) => c.from === "blur1" && c.to === "fx" && c.property === "input3")).toBe(true);

    const square = { id: "c-sq", type: "Square", shape: "circle" as const, x: 0, y: 0, props: defaultProps("Square") };
    const replaced = replaceGraphNode(graph, "c", square);
    expect(replaced?.detached).toBe(0);
    expect(replaced?.graph.connections.some((c) => c.from === "c-sq" && c.to === "fx" && c.property === "input3")).toBe(true);
  });

  it("handles disconnected Blend slot 1 cleanly in evaluation, bypass, and layer compositing", () => {
    const graph: Graph = {
      nodes: [
        { id: "b", type: "Square", shape: "circle", x: 0, y: 0, props: defaultProps("Square") },
        { id: "c", type: "Triangle", shape: "circle", x: 0, y: 0, props: defaultProps("Triangle") },
        { id: "fx", type: "Blend", shape: "circle", x: 0, y: 0, props: defaultProps("Blend") },
      ],
      connections: [
        { id: "c2", from: "b", to: "fx", property: "overlay" },
        { id: "c3", from: "c", to: "fx", property: "input3" },
      ],
    };
    const frame = { time: 0, width: 400, height: 300, pointer: { x: 0, y: 0 }, playing: true };
    const evaluated = new GraphEvaluator().evaluate(graph, frame);
    expect(evaluated).toHaveLength(1);
    expect(evaluated[0]).toMatchObject({ kind: "effect", child: { id: "b" }, auxiliary: { id: "c" } });

    const bypassed: Graph = {
      ...graph,
      nodes: graph.nodes.map((node) => (node.id === "fx" ? { ...node, bypassed: true } : node)),
    };
    const bypassedFigures = new GraphEvaluator().evaluate(bypassed, frame);
    expect(bypassedFigures).toHaveLength(1);
    expect(bypassedFigures[0].id).toBe("b");
    expect(compositeLayers(bypassed, bypassedFigures)).toHaveLength(1);
  });

  it("composites all Blend layers in order (including nested Blend) with configured mode and opacity", () => {
    type DrawOp = { op: string; alpha: number; tags: string[] };
    const canvasTags = new WeakMap<object, string[]>();
    const drawOps: DrawOp[] = [];
    const makeCanvas = () => {
      const canvas: Record<string, unknown> = { width: 0, height: 0 };
      const tags: string[] = [];
      canvasTags.set(canvas, tags);
      const ctx = {
        canvas,
        globalCompositeOperation: "source-over",
        globalAlpha: 1,
        fillStyle: "#000",
        strokeStyle: "#000",
        lineWidth: 1,
        filter: "none",
        setTransform: () => undefined,
        clearRect: () => { tags.length = 0; },
        save: () => undefined,
        restore: () => undefined,
        translate: () => undefined,
        rotate: () => undefined,
        scale: () => undefined,
        beginPath: () => undefined,
        arc: () => undefined,
        rect: () => undefined,
        roundRect: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        closePath: () => undefined,
        fill: () => { tags.push(`fill:${ctx.fillStyle}`); },
        stroke: () => undefined,
        fillRect: () => undefined,
        drawImage: (source: object) => {
          const sourceTags = canvasTags.get(source) ?? [];
          tags.push(...sourceTags);
          drawOps.push({ op: ctx.globalCompositeOperation, alpha: ctx.globalAlpha, tags: [...sourceTags] });
        },
      };
      canvas.getContext = () => ctx;
      return canvas;
    };

    const prevDocument = globalThis.document;
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "canvas" ? makeCanvas() : {}) });
    try {
      const graph: Graph = {
        nodes: [
          { id: "a", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), color: "#110000" } },
          { id: "b", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), color: "#220000" } },
          { id: "c", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), color: "#330000" } },
          { id: "inner", type: "Blend", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Blend"), blendMode: "add", opacity: 50 } },
          { id: "d", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), color: "#440000" } },
          { id: "outer", type: "Blend", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Blend"), blendMode: "screen", opacity: 75 } },
        ],
        connections: [
          { id: "i1", from: "a", to: "inner", property: "input" },
          { id: "i2", from: "b", to: "inner", property: "overlay" },
          { id: "o1", from: "inner", to: "outer", property: "input" },
          { id: "o2", from: "c", to: "outer", property: "overlay" },
          { id: "o3", from: "d", to: "outer", property: "input3" },
        ],
      };
      const frame = { time: 0, width: 100, height: 100, pointer: { x: 0, y: 0 }, playing: true };
      const figures = new GraphEvaluator().evaluate(graph, frame);
      expect(figures).toHaveLength(1);
      expect((figures[0] as EffectFigure).extraChildren?.map((child) => child.id)).toEqual(["d"]);
      expect(((figures[0] as EffectFigure).child as EffectFigure).extraChildren).toBeUndefined();
      const target = makeCanvas() as unknown as HTMLCanvasElement;
      const renderer = new SceneRenderer();
      renderer.render(target.getContext("2d")!, graph, figures, frame, true);

      const innerMix = drawOps.find((d) => d.op === "lighter" && d.alpha === 0.5);
      expect(innerMix?.tags).toEqual(["fill:rgb(34, 0, 0)"]);
      const outerMixes = drawOps.filter((d) => d.op === "screen" && d.alpha === 0.75);
      expect(outerMixes.map((d) => d.tags)).toEqual([
        ["fill:rgb(51, 0, 0)"],
        ["fill:rgb(68, 0, 0)"],
      ]);
      const finalBlit = drawOps[drawOps.length - 1];
      expect(finalBlit.tags).toEqual([
        "fill:rgb(17, 0, 0)",
        "fill:rgb(34, 0, 0)",
        "fill:rgb(51, 0, 0)",
        "fill:rgb(68, 0, 0)",
      ]);
    } finally {
      if (prevDocument === undefined) vi.unstubAllGlobals();
      else vi.stubGlobal("document", prevDocument);
    }
  });

  it("renders Bloom with bounded high-quality two-pass blur on a float16 buffer", () => {
    const getImageDataCalls: Array<{ w: number; h: number }> = [];
    const contextOptions: Array<Record<string, unknown> | undefined> = [];
    const compositeDraws: Array<{ w: number; h: number; op: string; filter: string; smoothing: string }> = [];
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
        beginPath: () => undefined,
        arc: () => undefined,
        rect: () => undefined,
        roundRect: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        closePath: () => undefined,
        fill: () => undefined,
        stroke: () => undefined,
        fillRect: () => undefined,
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          getImageDataCalls.push({ w, h });
          return { data: new Uint8ClampedArray(w * h * 4) };
        },
        putImageData: () => undefined,
        drawImage: (_source: object, _x: number, _y: number, dw?: number, dh?: number) => {
          compositeDraws.push({
            w: dw ?? 0,
            h: dh ?? 0,
            op: ctx.globalCompositeOperation,
            filter: ctx.filter,
            smoothing: ctx.imageSmoothingQuality,
          });
        },
      };
      canvas.getContext = (_type: string, options?: Record<string, unknown>) => {
        if (options) contextOptions.push(options);
        return ctx;
      };
      return canvas;
    };

    const prevDocument = globalThis.document;
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "canvas" ? makeCanvas() : {}) });
    try {
      const graph: Graph = {
        nodes: [
          { id: "a", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") },
          { id: "bloom", type: "Bloom", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Bloom"), radius: 30, intensity: 80 } },
        ],
        connections: [{ id: "c1", from: "a", to: "bloom", property: "input" }],
      };
      const frame720 = { time: 0, width: 1280, height: 720, pointer: { x: 0, y: 0 }, playing: true };
      const figures720 = new GraphEvaluator().evaluate(graph, frame720);
      const target720 = makeCanvas() as unknown as HTMLCanvasElement;
      const renderer = new SceneRenderer();
      renderer.render(target720.getContext("2d")!, graph, figures720, frame720, true);

      expect(getImageDataCalls).toEqual([{ w: 640, h: 360 }]);
      expect(contextOptions.some((opts) => opts?.colorType === "float16")).toBe(true);
      expect(compositeDraws.some((d) => d.filter === "blur(14.90px)" && d.smoothing === "high")).toBe(true);
      expect(compositeDraws.some((d) => d.op === "lighter" && d.w === 1280 && d.h === 720 && d.filter === "blur(3.50px)" && d.smoothing === "high")).toBe(true);

      getImageDataCalls.length = 0;
      compositeDraws.length = 0;
      const frame1080 = { time: 0, width: 1920, height: 1080, pointer: { x: 0, y: 0 }, playing: true };
      const figures1080 = new GraphEvaluator().evaluate(graph, frame1080);
      const target1080 = makeCanvas() as unknown as HTMLCanvasElement;
      renderer.render(target1080.getContext("2d")!, graph, figures1080, frame1080, true);

      expect(getImageDataCalls).toEqual([{ w: 720, h: 405 }]);
      expect(compositeDraws.some((d) => d.op === "lighter" && d.w === 1920 && d.h === 1080 && d.filter === "blur(3.50px)" && d.smoothing === "high")).toBe(true);
    } finally {
      if (prevDocument === undefined) vi.unstubAllGlobals();
      else vi.stubGlobal("document", prevDocument);
    }
  });

  it("uses ping-pong float16 single-pass decay+blur in Trail and drops history on mode change from add or resize", () => {
    const contextOptions: Array<Record<string, unknown> | undefined> = [];
    const fillRectOps: string[] = [];
    const drawOps: Array<{ source: object; target: object; op: string; alpha: number; filter: string }> = [];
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
        beginPath: () => undefined,
        arc: () => undefined,
        rect: () => undefined,
        roundRect: () => undefined,
        moveTo: () => undefined,
        lineTo: () => undefined,
        closePath: () => undefined,
        fill: () => undefined,
        stroke: () => undefined,
        fillRect: () => { fillRectOps.push(ctx.globalCompositeOperation); },
        drawImage: (source: object) => {
          drawOps.push({ source, target: canvas, op: ctx.globalCompositeOperation, alpha: ctx.globalAlpha, filter: ctx.filter });
        },
      };
      canvas.getContext = (_type: string, options?: Record<string, unknown>) => {
        if (options) contextOptions.push(options);
        return ctx;
      };
      return canvas;
    };

    const prevDocument = globalThis.document;
    vi.stubGlobal("document", { createElement: (tag: string) => (tag === "canvas" ? makeCanvas() : {}) });
    try {
      const makeGraph = (blendMode: string): Graph => ({
        nodes: [
          { id: "a", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") },
          { id: "trail", type: "Trail", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Trail"), decay: 88, blur: 2, blendMode } },
        ],
        connections: [{ id: "c1", from: "a", to: "trail", property: "input" }],
      });
      const frame = { time: 0, width: 640, height: 360, pointer: { x: 0, y: 0 }, playing: true };
      const renderer = new SceneRenderer();
      const target = makeCanvas() as unknown as HTMLCanvasElement;
      const targetCtx = target.getContext("2d")!;

      const gAdd = makeGraph("add");
      renderer.render(targetCtx, gAdd, new GraphEvaluator().evaluate(gAdd, frame), frame, true);
      expect(contextOptions.some((opts) => opts?.colorType === "float16")).toBe(true);
      expect(fillRectOps).not.toContain("destination-out");
      expect(drawOps.some((d) => d.filter === "blur(2px)")).toBe(false);

      // Second frame in same mode blends previous ping-pong buffer in one pass with alpha=decay and blur=2px.
      drawOps.length = 0;
      renderer.render(targetCtx, gAdd, new GraphEvaluator().evaluate(gAdd, frame), frame, true);
      const decayPass = drawOps.find((d) => d.filter === "blur(2px)");
      expect(decayPass).toMatchObject({ alpha: 0.88, op: "source-over", filter: "blur(2px)" });
      expect(fillRectOps).not.toContain("destination-out");

      // Switching from unclamped "add" to bounded "screen" drops history cleanly.
      drawOps.length = 0;
      const gScreen = makeGraph("screen");
      renderer.render(targetCtx, gScreen, new GraphEvaluator().evaluate(gScreen, frame), frame, true);
      expect(drawOps.some((d) => d.filter === "blur(2px)")).toBe(false);

      // Frame 2 in "screen" resumes history decay.
      drawOps.length = 0;
      renderer.render(targetCtx, gScreen, new GraphEvaluator().evaluate(gScreen, frame), frame, true);
      expect(drawOps.some((d) => d.filter === "blur(2px)" && d.alpha === 0.88)).toBe(true);

      // Resizing drops history cleanly.
      drawOps.length = 0;
      const resizedFrame = { ...frame, width: 800, height: 450 };
      renderer.render(targetCtx, gScreen, new GraphEvaluator().evaluate(gScreen, resizedFrame), resizedFrame, true);
      expect(drawOps.some((d) => d.filter === "blur(2px)")).toBe(false);
    } finally {
      if (prevDocument === undefined) vi.unstubAllGlobals();
      else vi.stubGlobal("document", prevDocument);
    }
  });
});
