import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Graph } from "../lib/types";
import type { DisplayMode } from "../lib/renderSettings";
import { GraphEvaluator, SceneRenderer, type FrameContext } from "../lib/engine";
import { renderLayerComposition } from "../lib/layers";
import { clearInspection, inspectFrame } from "../lib/liveInspection";
import { reportRenderFrame, resetRenderStats, type RenderStatsSnapshot } from "../lib/renderStats";

export interface RenderHandle {
  capture: () => string | null;
  /** Live canvas of the render view — used for MediaRecorder capture. */
  getCanvas: () => HTMLCanvasElement | null;
  /** Draw one current frame, including while paused. */
  refresh: () => void;
}

interface GraphRendererProps {
  graph: Graph;
  playing: boolean;
  speed: number;
  transparent: boolean;
  className?: string;
  width: number;
  height: number;
  displayMode: DisplayMode;
  targetFps?: number;
  active?: boolean;
  reportStats?: boolean;
  onStats?: (stats: RenderStatsSnapshot) => void;
}

/**
 * Renders the node graph itself. The scene is re-evaluated from the graph every
 * frame; when the transport is paused the loop stops and only re-renders on
 * graph, settings or size changes.
 */
export const GraphRenderer = forwardRef<RenderHandle, GraphRendererProps>(function GraphRenderer(
  { graph, playing, speed, transparent, className, width, height, displayMode, targetFps = 60, active = true, reportStats = true, onStats },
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
    width,
    height,
    displayMode,
    targetFps,
    active,
    reportStats,
    onStats,
  });
  live.current.graph = graph;
  live.current.playing = playing;
  live.current.speed = speed;
  live.current.transparent = transparent;
  live.current.width = width;
  live.current.height = height;
  live.current.displayMode = displayMode;
  live.current.targetFps = targetFps;
  live.current.active = active;
  live.current.reportStats = reportStats;
  live.current.onStats = onStats;
  const kickRef = useRef<() => void>(() => undefined);

  useImperativeHandle(ref, () => ({
    capture: () => canvasRef.current?.toDataURL("image/png") ?? null,
    getCanvas: () => canvasRef.current,
    refresh: () => kickRef.current(),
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
    evaluator.imageSampler = (id, src) => renderer.sampleParticleImage(id, src);

    let raf = 0;
    let disposed = false;
    let last = performance.now();
    let lastDraw = -Infinity;
    let lastInspection = -Infinity;
    let forced = false;

    const draw = (now: number) => {
      raf = 0;
      if (disposed) return;
      const s = live.current;
      const isForced = forced;
      forced = false;
      if (s.playing && s.active && !isForced && s.targetFps < 55 && now - lastDraw < 1000 / Math.max(1, s.targetFps) - 2) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (s.playing) s.time += dt * s.speed;
      frame.time = s.time;
      frame.width = s.width;
      frame.height = s.height;
      frame.pointer.x = s.pointer.x;
      frame.pointer.y = s.pointer.y;
      frame.playing = s.playing;
      const t0 = performance.now();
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
      const renderMs = performance.now() - t0;
      if (s.reportStats && s.playing) {
        const flushed = reportRenderFrame(renderMs, true, now);
        if (flushed && s.onStats) s.onStats(flushed);
      }
      if (s.playing && s.active) raf = requestAnimationFrame(draw);
    };
    const kick = () => {
      forced = true;
      if (raf === 0 && !disposed) raf = requestAnimationFrame(draw);
    };
    kickRef.current = kick;

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const s = live.current;
      const scale = s.displayMode === "center" ? 1 : s.displayMode === "fill"
        ? Math.max(rect.width / s.width, rect.height / s.height)
        : Math.min(rect.width / s.width, rect.height / s.height);
      if (!scale) return;
      s.pointer.x = (event.clientX - (rect.left + rect.width / 2)) / scale;
      s.pointer.y = ((rect.top + rect.height / 2) - event.clientY) / scale;
    };
    canvas.addEventListener("pointermove", onMove);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      clearInspection(evaluator);
      renderer.dispose();
      canvas.removeEventListener("pointermove", onMove);
      kickRef.current = () => undefined;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!playing && reportStats) {
      const paused = resetRenderStats(false);
      onStats?.(paused);
    }
    if (active) kickRef.current();
  }, [graph, playing, speed, transparent, width, height, targetFps, active, reportStats, onStats]);

  return <canvas data-render-canvas ref={canvasRef} className={className ?? "h-full w-full"} style={{ objectFit: displayMode === "fit" ? "contain" : displayMode === "fill" ? "cover" : "none", objectPosition: "center" }} />;
});
