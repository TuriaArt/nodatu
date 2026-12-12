import { describe, expect, it } from "vitest";
import { noiseField } from "./noise";

const field = (time: number, detail = 4) => {
  const data = new Uint8ClampedArray(192 * 110 * 4);
  noiseField(data, 192, 110, detail, time);
  return data;
};

describe("smooth noise field", () => {
  it("has continuous spatial and temporal transitions, and stays deterministic", () => {
    const a = field(1.25), b = field(1.251);
    expect(field(1.25)).toEqual(a);
    expect(field(2)).not.toEqual(a);
    expect(field(1.25, 10)).not.toEqual(a);
    let maxSpatial = 0, maxTemporal = 0;
    for (let y = 10; y < 100; y++) for (let x = 10; x < 182; x++) {
      const i = (y * 192 + x) * 4 + 3;
      maxSpatial = Math.max(maxSpatial, Math.abs(a[i] - a[i + 4]), Math.abs(a[i] - a[i + 192 * 4]));
      maxTemporal = Math.max(maxTemporal, Math.abs(a[i] - b[i]));
    }
    expect(maxSpatial).toBeLessThan(15);
    expect(maxTemporal).toBeLessThan(3);
    expect(a[3]).toBe(0);
  });
});
