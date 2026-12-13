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

describe("fitting graph content", () => {
  it("fits the entire union with padding using a supported zoom, without zooming in for automatic adjustments", async () => {
    const { fitGraphToRegions, graphBoundsVisible } = await import("./graphZoom");
    const original = { left: 100, top: 200, right: 400, bottom: 500 };
    const copy = { left: 100, top: 550, right: 400, bottom: 850 };
    const union = { left: original.left, top: original.top, right: original.right, bottom: copy.bottom };
    const viewport = { left: 16, top: 72, right: 1000, bottom: 700 };
    const current = { x: 50, y: 50, scale: 1.5 };
    const fitted = fitGraphToRegions(union, [viewport], current, current.scale, true);
    expect(fitted.fits).toBe(true);
    expect(fitted.view.scale).toBeLessThanOrEqual(current.scale);
    expect(graphBoundsVisible(original, viewport, fitted.view)).toBe(true);
    expect(graphBoundsVisible(copy, viewport, fitted.view)).toBe(true);
    expect(GRAPH_ZOOM_LEVELS).toContain(fitted.view.scale);
    expect(fitGraphToRegions(union, [viewport], fitted.view, fitted.view.scale, true).view).toEqual(fitted.view);
  });
  it("fits into a clear region outside panels and reports content too large for the 25% minimum", async () => {
    const { graphViewRegions, fitGraphToRegions, graphBoundsVisible } = await import("./graphZoom");
    const viewport = { left: 0, top: 70, right: 1200, bottom: 800 };
    const panel = { left: 0, top: 70, right: 360, bottom: 700 };
    const regions = graphViewRegions(viewport, [panel]);
    const graph = { left: 0, top: 0, right: 500, bottom: 700 };
    const fit = fitGraphToRegions(graph, regions, { x: 0, y: 0, scale: 1.5 }, 1.5, true);
    expect(fit.fits).toBe(true);
    expect(regions.some((r) => graphBoundsVisible(graph, r, fit.view))).toBe(true);
    const impossible = fitGraphToRegions({ left: 0, top: 0, right: 10000, bottom: 10000 }, regions, fit.view);
    expect(impossible.fits).toBe(false);
    expect(impossible.view.scale).toBe(0.25);
  });
});
