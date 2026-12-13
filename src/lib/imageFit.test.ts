import { describe, expect, it } from "vitest";
import { imagePlacement } from "./imageFit";
import { defaultProps } from "./nodes";

describe("image fit modes", () => {
  it("defaults to fitting the complete image inside the frame", () => {
    expect(defaultProps("Image").fitMode).toBe("fit");
    expect(imagePlacement("fit", 400, 400, 800, 450, 1, 1)).toEqual({ sx: 0, sy: 0, sw: 400, sh: 400, dx: -225, dy: -225, dw: 450, dh: 450 });
    expect(imagePlacement("fit", 1600, 900, 800, 450, 1, 1)).toMatchObject({ dw: 800, dh: 450 });
  });
  it("stretches, crops, or uses both custom dimensions", () => {
    expect(imagePlacement("stretch", 400, 400, 800, 400, 1, 1)).toMatchObject({ sw: 400, sh: 400, dw: 800, dh: 400 });
    expect(imagePlacement("cover", 400, 400, 800, 400, 1, 1)).toEqual({ sx: 0, sy: 100, sw: 400, sh: 200, dx: -400, dy: -200, dw: 800, dh: 400 });
    expect(imagePlacement("custom", 400, 400, 800, 400, 250, 150)).toMatchObject({ dx: -125, dy: -75, dw: 250, dh: 150 });
  });
});
