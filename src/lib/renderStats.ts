export interface RenderStatsSnapshot {
  fps: number;
  frameMs: number;
  historyMs: number[];
  playing: boolean;
}

const HISTORY_LIMIT = 28;
const WINDOW_MS = 400;

let state: RenderStatsSnapshot = {
  fps: 0,
  frameMs: 0,
  historyMs: [],
  playing: false,
};

let windowStart = 0;
let windowFrames = 0;
let smoothedMs = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function getRenderStats(): RenderStatsSnapshot {
  return state;
}

export function subscribeRenderStats(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Record one rendered frame. Publishes to subscribers at most every 400 ms so
 * UI telemetry never triggers per-frame React re-renders.
 */
export function reportRenderFrame(
  renderMs: number,
  playing: boolean,
  now = performance.now(),
): RenderStatsSnapshot | null {
  const safeMs = Number.isFinite(renderMs) ? Math.max(0, renderMs) : 0;
  smoothedMs = smoothedMs === 0 ? safeMs : smoothedMs * 0.8 + safeMs * 0.2;
  const nextHistory = state.historyMs.length >= HISTORY_LIMIT
    ? [...state.historyMs.slice(state.historyMs.length - HISTORY_LIMIT + 1), safeMs]
    : [...state.historyMs, safeMs];

  if (!windowStart) {
    windowStart = now;
    windowFrames = 1;
    state = { ...state, frameMs: smoothedMs, historyMs: nextHistory, playing };
    return null;
  }

  windowFrames += 1;
  const elapsed = now - windowStart;
  if (elapsed < WINDOW_MS) {
    state = { ...state, frameMs: smoothedMs, historyMs: nextHistory, playing };
    return null;
  }

  const fps = playing ? Math.max(0, Math.round((windowFrames * 1000) / Math.max(1, elapsed))) : 0;
  windowStart = now;
  windowFrames = 0;
  state = {
    fps,
    frameMs: smoothedMs,
    historyMs: nextHistory,
    playing,
  };
  emit();
  return state;
}

export function applyRemoteRenderStats(remote: RenderStatsSnapshot): void {
  state = {
    fps: Math.max(0, Math.round(remote.fps)),
    frameMs: Number.isFinite(remote.frameMs) ? Math.max(0, remote.frameMs) : 0,
    historyMs: Array.isArray(remote.historyMs)
      ? remote.historyMs.slice(-HISTORY_LIMIT).map((ms) => (Number.isFinite(ms) ? Math.max(0, ms) : 0))
      : [],
    playing: Boolean(remote.playing),
  };
  emit();
}

export function resetRenderStats(playing: boolean): RenderStatsSnapshot {
  windowStart = 0;
  windowFrames = 0;
  smoothedMs = 0;
  state = {
    fps: 0,
    frameMs: 0,
    historyMs: playing ? state.historyMs : [],
    playing,
  };
  emit();
  return state;
}
