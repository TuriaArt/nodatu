import { describe, expect, it } from "vitest";
import { DEFAULT_RENDER_SETTINGS, FRAME_RATIOS, FRAME_RESOLUTIONS, frameSize, normalizeRenderSettings, normalizedPreviewSize } from "./renderSettings";
import { parseProjectImport } from "./projectImport";
import { INITIAL_GRAPH } from "./initialGraph";

describe("render frame settings", () => {
  it("uses an exact aspect and even dimensions at every resolution", () => {
    for (const ratio of FRAME_RATIOS) for (const resolution of FRAME_RESOLUTIONS) {
      const { width, height } = frameSize(ratio, resolution);
      const [x, y] = ratio.split(":").map(Number);
      expect(width * y).toBe(height * x);
      expect(width % 2).toBe(0); expect(height % 2).toBe(0);
      expect(Math.min(width, height)).toBe(resolution);
    }
  });
  it("fits the nearest rectangle of the chosen aspect within the available area", () => {
    expect(normalizedPreviewSize(800, 500, "16:9", 1000, 1000)).toEqual({ w: 821, h: 462 });
    const result = normalizedPreviewSize(800, 500, "9:16", 400, 600);
    expect(result.w).toBeLessThanOrEqual(400); expect(result.h).toBeLessThanOrEqual(600);
    expect(result.w / result.h).toBeCloseTo(9 / 16, 2);
  });
  it("imports legacy settings with defaults and preserves valid new settings", () => {
    const data = { app: "NodaTU", version: 2, title: "test", graph: INITIAL_GRAPH, settings: { speed: 1, transparency: false } };
    const legacy = parseProjectImport(JSON.stringify(data));
    expect(legacy.ok && legacy.project.settings).toEqual(DEFAULT_RENDER_SETTINGS);
    const selected = { ...DEFAULT_RENDER_SETTINGS, aspectRatio: "9:16", resolution: 540, displayMode: "fill" };
    const imported = parseProjectImport(JSON.stringify({ ...data, settings: selected }));
    expect(imported.ok && imported.project.settings).toEqual(selected);
    expect(parseProjectImport(JSON.stringify({ ...data, settings: { ...selected, aspectRatio: "garbage" } })).ok).toBe(false);
    expect(normalizeRenderSettings(undefined)).toEqual(DEFAULT_RENDER_SETTINGS);
  });
});
