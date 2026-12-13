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
