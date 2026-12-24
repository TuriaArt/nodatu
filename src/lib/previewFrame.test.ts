import { describe, expect, it } from "vitest";
import { previewFrame, validPreviewFrame } from "./previewFrame";

describe("preview frame placement", () => {
  it("starts 400 by 300 in the lower right", () => {
    expect(previewFrame(1200, 800, null)).toEqual({ x: 784, y: 484, w: 400, h: 300 });
  });
  it("restores valid dimensions and clamps to a smaller viewport", () => {
    const saved = { x: 300, y: 150, w: 600, h: 350 };
    expect(previewFrame(1200, 800, saved)).toEqual(saved);
    expect(previewFrame(500, 400, saved)).toEqual({ x: 8, y: 64, w: 484, h: 328 });
    expect(validPreviewFrame(saved)).toBe(true);
    expect(validPreviewFrame({ ...saved, w: Infinity })).toBe(false);
    expect(validPreviewFrame({ ...saved, h: -1 })).toBe(false);
  });
});
