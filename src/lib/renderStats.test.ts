import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyRemoteRenderStats,
  getRenderStats,
  reportRenderFrame,
  resetRenderStats,
  subscribeRenderStats,
} from "./renderStats";

describe("renderStats", () => {
  beforeEach(() => {
    resetRenderStats(false);
  });

  it("computes real FPS over a 400 ms window and caps history at 28 samples", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeRenderStats(listener);
    try {
      // Simulate 30 frames at 16.67 ms intervals (60 fps) starting at t=1000.
      let flushed = null;
      for (let i = 0; i < 30; i += 1) {
        const result = reportRenderFrame(8 + (i % 4), true, 1000 + i * (1000 / 60));
        if (result) flushed = result;
      }
      expect(flushed).not.toBeNull();
      const stats = getRenderStats();
      expect(stats.playing).toBe(true);
      expect(stats.fps).toBeGreaterThanOrEqual(58);
      expect(stats.fps).toBeLessThanOrEqual(63);
      expect(stats.frameMs).toBeGreaterThan(7);
      expect(stats.frameMs).toBeLessThan(12);
      expect(stats.historyMs).toHaveLength(28);
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it("applies remote stats from DetachedPreview and resets cleanly on pause", () => {
    applyRemoteRenderStats({
      fps: 59,
      frameMs: 4.5,
      historyMs: [3, 4, 5],
      playing: true,
    });
    expect(getRenderStats()).toEqual({
      fps: 59,
      frameMs: 4.5,
      historyMs: [3, 4, 5],
      playing: true,
    });

    resetRenderStats(false);
    expect(getRenderStats()).toEqual({
      fps: 0,
      frameMs: 0,
      historyMs: [],
      playing: false,
    });
  });
});
