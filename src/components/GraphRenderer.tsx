import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Graph } from "../lib/types";
import { GraphEvaluator, SceneRenderer, type FrameContext } from "../lib/engine";
import { renderLayerComposition } from "../lib/layers";
import { clearInspection, inspectFrame } from "../lib/liveInspection";

export interface RenderHandle {
  capture: () => string | null;
  /** Live canvas of the render view — used for MediaRecorder capture. */
  getCanvas: () => HTMLCanvasElement | null;
}

interface GraphRendererProps {
  graph: Graph;
  playing: boolean;
  speed: number;
  transparent: boolean;
  className?: string;
}

/**
 * Renders the node graph itself. The scene is re-evaluated from the graph every
 * frame; when the transport is paused the loop stops and only re-renders on
 * graph, settings or size changes.
 */
export const GraphRenderer = forwardRef<RenderHandle, GraphRendererProps>(function GraphRenderer(
  { graph, playing, speed, transparent, className },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({
    graph,
    playing,
    speed,
    transparent,
    time: 0,
    pointer: { x: 0, y: 0 },
    width: 1,
    height: 1,
  });
  live.current.graph = graph;
  live.current.playing = playing;
  live.current.speed = speed;
  live.current.transparent = transparent;
  const kickRef = useRef<() => void>(() => undefined);

  useImperativeHandle(ref, () => ({
    capture: () => canvasRef.current?.toDataURL("image/png") ?? null,
    getCanvas: () => canvasRef.current,
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const evaluator = new GraphEvaluator();
    const renderer = new SceneRenderer(() => kickRef.current());
    const layerSurface = document.createElement("canvas");
    const frame: FrameContext = { time: 0, width: 1, height: 1, pointer: { x: 0, y: 0 }, playing: true };
    evaluator.sampler = (figure, x, y) => renderer.sampleLuminance(figure, frame, x, y);

    let raf = 0;
    let disposed = false;
    let last = performance.now();
    let lastInspection = -Infinity;

    const draw = (now: number) => {
      raf = 0;
      if (disposed) return;
      const s = live.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (s.playing) s.time += dt * s.speed;
      frame.time = s.time;
      frame.width = s.width;
      frame.height = s.height;
      frame.pointer.x = s.pointer.x;
      frame.pointer.y = s.pointer.y;
      frame.playing = s.playing;
      const figures = evaluator.evaluate(s.graph, frame);
      let inspection: ReturnType<typeof inspectFrame> = null;
      if (!s.playing || now - lastInspection >= 1000 / 15) {
        lastInspection = now;
        inspection = inspectFrame(evaluator, s.graph, frame);
        renderer.onFigureDrawn = inspection;
      } else renderer.onFigureDrawn = null;
      renderLayerComposition(ctx, renderer, s.graph, figures, frame, s.transparent, layerSurface);
      inspection?.finish();
      renderer.onFigureDrawn = null;
      if (s.playing) raf = requestAnimationFrame(draw);
    };
    const kick = () => {
      if (raf === 0 && !disposed) raf = requestAnimationFrame(draw);
    };
    kickRef.current = kick;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      live.current.width = w;
      live.current.height = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      kick();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      live.current.pointer.x = event.clientX - rect.left - rect.width / 2;
      live.current.pointer.y = rect.height / 2 - (event.clientY - rect.top);
    };
    canvas.addEventListener("pointermove", onMove);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      clearInspection(evaluator);
      renderer.dispose();
      canvas.removeEventListener("pointermove", onMove);
      kickRef.current = () => undefined;
    };
  }, []);

  useEffect(() => {
    kickRef.current();
  }, [graph, playing, speed, transparent]);

  return <canvas ref={canvasRef} className={className ?? "h-full w-full"} />;
});
