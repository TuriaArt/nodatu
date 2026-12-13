import { describe, expect, it } from "vitest";
import { DEFAULT_GRAPH_ZOOM, GRAPH_ZOOM_LEVELS, fitGraphZoom, stepGraphZoom } from "./graphZoom";

describe("graph zoom ladder", () => {
  it("moves exactly one level in either direction and clamps endpoints", () => {
    expect(DEFAULT_GRAPH_ZOOM).toBe(1.5);
    GRAPH_ZOOM_LEVELS.forEach((level, i) => {
      expect(stepGraphZoom(level, 1)).toBe(GRAPH_ZOOM_LEVELS[Math.min(i + 1, GRAPH_ZOOM_LEVELS.length - 1)]);
      expect(stepGraphZoom(level, -1)).toBe(GRAPH_ZOOM_LEVELS[Math.max(i - 1, 0)]);
    });
  });
  it("fits using a level not above the available scale", () => {
    expect(fitGraphZoom(1.83)).toBe(1.5);
    expect(fitGraphZoom(0.71)).toBe(0.66);
    expect(fitGraphZoom(0.1)).toBe(0.25);
    expect(fitGraphZoom(5)).toBe(3);
  });
});
