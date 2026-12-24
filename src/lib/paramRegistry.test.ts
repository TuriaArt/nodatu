import { describe, expect, it } from "vitest";
import { NODE_DEFS } from "./nodes";
import { getParamMeta, randomRange, sliderBounds } from "./paramRegistry";

describe("numeric parameter registry", () => {
  it("covers every numeric definition with valid hard, slider and random bounds", () => {
    for (const node of NODE_DEFS) for (const prop of node.props.filter((item) => item.type === "number")) {
      const id = `${node.type}.${prop.name}`, meta = getParamMeta(node.type, prop.name), bounds = sliderBounds(node.type, prop), value = Number(prop.default);
      for (const x of [meta.min, meta.max, bounds.min, bounds.max, bounds.step, value]) expect(Number.isFinite(x), id).toBe(true);
      expect(meta.min!, id).toBeLessThanOrEqual(bounds.min); expect(bounds.min, id).toBeLessThanOrEqual(value);
      expect(value, id).toBeLessThanOrEqual(bounds.max); expect(bounds.max, id).toBeLessThanOrEqual(meta.max!); expect(bounds.step, id).toBeGreaterThan(0);
      const random = randomRange(node.type, prop);
      if (random) { expect(meta.min!, id).toBeLessThanOrEqual(random.min); expect(random.min, id).toBeLessThan(random.max); expect(random.max, id).toBeLessThanOrEqual(meta.max!); expect(random.step, id).toBeGreaterThan(0); }
      if (["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation", "angle", "fov", "cc", "channel", "minFrequency", "maxFrequency"].includes(prop.name) || prop.hidden) expect(random, id).toBeNull();
    }
  });
});
