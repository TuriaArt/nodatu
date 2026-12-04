import { useLayoutEffect, useRef, useState } from "react";
import type { Vec2 } from "../lib/types";

export interface ViewportSize {
  width: number;
  height: number;
}

export type ResizeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export interface FloatingFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clampNum = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Clamp a floating frame to the viewport. No arbitrary maximums — only screen bounds. */
export function clampFrame(
  frame: FloatingFrame,
  viewport: ViewportSize,
  opts: { minW: number; minH: number; margin?: number; topGuard?: number },
): FloatingFrame {
  const margin = opts.margin ?? 12;
  const topGuard = opts.topGuard ?? 76;
  const maxW = Math.max(opts.minW, viewport.width - margin * 2);
  const maxH = Math.max(opts.minH, viewport.height - topGuard - margin);
  const w = clampNum(frame.w, Math.min(opts.minW, maxW), maxW);
  const h = clampNum(frame.h, Math.min(opts.minH, maxH), maxH);
  return {
    w,
    h,
    x: clampNum(frame.x, margin, Math.max(margin, viewport.width - w - margin)),
    y: clampNum(frame.y, topGuard, Math.max(topGuard, viewport.height - h - margin)),
  };
}

/** Apply an 8-direction resize gesture. The opposite edge/corner stays fixed. */
export function resizeFrame(
  start: FloatingFrame,
  dir: ResizeDirection,
  dx: number,
  dy: number,
  viewport: ViewportSize,
  opts: { minW: number; minH: number; margin?: number; topGuard?: number },
): FloatingFrame {
  const margin = opts.margin ?? 12;
  const topGuard = opts.topGuard ?? 76;
  let { x, y, w, h } = start;
  if (dir.includes("e")) w = Math.max(opts.minW, start.w + dx);
  if (dir.includes("s")) h = Math.max(opts.minH, start.h + dy);
  if (dir.includes("w")) {
    const right = start.x + start.w;
    x = Math.min(start.x + dx, right - opts.minW);
    w = right - x;
  }
  if (dir.includes("n")) {
    const bottom = start.y + start.h;
    y = Math.min(start.y + dy, bottom - opts.minH);
    h = bottom - y;
  }
  return clampFrame({ x, y, w, h }, viewport, { minW: opts.minW, minH: opts.minH, margin, topGuard });
}

export function useViewportSize(): ViewportSize {
  const measure = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = useState(measure);

  useLayoutEffect(() => {
    const onResize = () => setSize(measure());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  return size;
}

/** Measure the content, not a max-height: compact panels stay fully inside the viewport. */
export function usePanelPlacement(anchor: Vec2, width: number, viewport: ViewportSize) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setHeight(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const margin = 12;
  const minTop = Math.min(76, viewport.height * 0.2);
  const preferredLeft = anchor.x + 40;
  const left =
    viewport.width < 640
      ? (viewport.width - width) / 2
      : Math.max(margin, Math.min(viewport.width - width - margin, preferredLeft));
  const top = Math.max(minTop, Math.min(viewport.height - height - margin, anchor.y - 44));

  return { ref, style: { left, top, width } };
}