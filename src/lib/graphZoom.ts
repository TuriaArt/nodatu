export const GRAPH_ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const;
export const DEFAULT_GRAPH_ZOOM = 1.5;

/** Pick the next strictly larger or smaller level, clamping at the ends. */
export function stepGraphZoom(scale: number, direction: 1 | -1): number {
  if (direction > 0) return GRAPH_ZOOM_LEVELS.find((level) => level > scale + 1e-9) ?? GRAPH_ZOOM_LEVELS[GRAPH_ZOOM_LEVELS.length - 1];
  return [...GRAPH_ZOOM_LEVELS].reverse().find((level) => level < scale - 1e-9) ?? GRAPH_ZOOM_LEVELS[0];
}

/** Largest level that still fits, with a bounded minimum. */
export function fitGraphZoom(maximum: number): number {
  return [...GRAPH_ZOOM_LEVELS].reverse().find((level) => level <= maximum + 1e-9) ?? GRAPH_ZOOM_LEVELS[0];
}

export interface GraphBounds { left: number; top: number; right: number; bottom: number }
export interface GraphView { x: number; y: number; scale: number }

/** Fit one complete world-space rectangle into a screen-space rectangle on the zoom ladder. */
export function fitGraphBounds(bounds: GraphBounds, viewport: GraphBounds, maxScale = 3): { view: GraphView; fits: boolean } {
  const width = Math.max(1, bounds.right - bounds.left), height = Math.max(1, bounds.bottom - bounds.top);
  const maximum = Math.min(maxScale, (viewport.right - viewport.left) / width, (viewport.bottom - viewport.top) / height);
  const scale = fitGraphZoom(maximum);
  return {
    view: { scale, x: (viewport.left + viewport.right - (bounds.left + bounds.right) * scale) / 2, y: (viewport.top + viewport.bottom - (bounds.top + bounds.bottom) * scale) / 2 },
    fits: maximum >= scale - 1e-9,
  };
}

export function graphBoundsVisible(bounds: GraphBounds, viewport: GraphBounds, view: GraphView): boolean {
  return bounds.left * view.scale + view.x >= viewport.left && bounds.right * view.scale + view.x <= viewport.right &&
    bounds.top * view.scale + view.y >= viewport.top && bounds.bottom * view.scale + view.y <= viewport.bottom;
}

/** Rectangular visible regions excluding floating panels, using canvas-relative coordinates. */
export function graphViewRegions(viewport: GraphBounds, obstacles: GraphBounds[]): GraphBounds[] {
  const clipped = obstacles.map((r) => ({ left: Math.max(r.left, viewport.left), top: Math.max(r.top, viewport.top), right: Math.min(r.right, viewport.right), bottom: Math.min(r.bottom, viewport.bottom) })).filter((r) => r.left < r.right && r.top < r.bottom);
  const xs = [...new Set([viewport.left, viewport.right, ...clipped.flatMap((r) => [r.left, r.right])])].sort((a, b) => a - b);
  const ys = [...new Set([viewport.top, viewport.bottom, ...clipped.flatMap((r) => [r.top, r.bottom])])].sort((a, b) => a - b);
  const regions: GraphBounds[] = [];
  for (let l = 0; l < xs.length - 1; l++) for (let r = l + 1; r < xs.length; r++) for (let t = 0; t < ys.length - 1; t++) for (let b = t + 1; b < ys.length; b++) {
    const area = { left: xs[l], right: xs[r], top: ys[t], bottom: ys[b] };
    if (area.right - area.left < 32 || area.bottom - area.top < 32) continue;
    if (!clipped.some((p) => area.left < p.right && area.right > p.left && area.top < p.bottom && area.bottom > p.top)) regions.push(area);
  }
  return regions;
}

/** Keep the current view when possible; otherwise fit the complete bounds to the best unobstructed region. */
export function fitGraphToRegions(bounds: GraphBounds, regions: GraphBounds[], current: GraphView, maxScale = 3, preserveVisible = false): { view: GraphView; fits: boolean } {
  if (preserveVisible && regions.some((r) => graphBoundsVisible(bounds, r, current))) return { view: current, fits: true };
  const width = Math.max(1, bounds.right - bounds.left), height = Math.max(1, bounds.bottom - bounds.top);
  const candidates = regions.map((region) => {
    const fitted = fitGraphBounds(bounds, region, maxScale);
    const rawScale = Math.min(maxScale, (region.right - region.left) / width, (region.bottom - region.top) / height);
    const distance = Math.hypot(fitted.view.x - current.x, fitted.view.y - current.y);
    return { ...fitted, rawScale, distance };
  });
  candidates.sort((a, b) => Number(b.fits) - Number(a.fits) || b.view.scale - a.view.scale || (a.fits ? a.distance - b.distance : b.rawScale - a.rawScale));
  return candidates[0];
}
