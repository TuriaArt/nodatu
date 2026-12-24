import { describe, expect, it } from "vitest";
import { noiseField } from "./noise";
import type { NoiseOptions } from "./noise";

const defaults: NoiseOptions = { areaWidth: 240, areaHeight: 136, period: 80, harmonics: 2, roughness: 0.5, amplitude: 1, offset: 0.5, exponent: 1, seed: 0, mode: "monochrome", time: 1.25 };
const field = (patch: Partial<NoiseOptions> = {}, width = 120, height = 68) => {
  const data = new Uint8ClampedArray(width * height * 4);
  noiseField(data, width, height, { ...defaults, ...patch });
  return data;
};

describe("smooth value noise", () => {
  it("is deterministic, continuous and fully opaque with no edge fade", () => {
    const a = field(), b = field({ time: 1.251 });
    expect(field()).toEqual(a);
    expect(field({ time: 2 })).not.toEqual(a);
    let maxSpatial = 0, maxTemporal = 0;
    for (let y = 1; y < 67; y++) for (let x = 1; x < 119; x++) {
      const i = (y * 120 + x) * 4;
      maxSpatial = Math.max(maxSpatial, Math.abs(a[i] - a[i + 4]), Math.abs(a[i] - a[i + 120 * 4]));
      maxTemporal = Math.max(maxTemporal, Math.abs(a[i] - b[i]));
      expect(a[i + 3]).toBe(255);
    }
    expect(maxSpatial).toBeLessThan(40);
    expect(maxTemporal).toBeLessThan(3);
    expect(a[3]).toBe(255);
  });
  it("uses each harmonic, roughness, period and seed independently", () => {
    for (let harmonics = 0; harmonics < 8; harmonics++) expect(field({ period: 1000, roughness: 1, harmonics }, 256, 144)).not.toEqual(field({ period: 1000, roughness: 1, harmonics: harmonics + 1 }, 256, 144));
    // Once the wavelength is below the output raster's Nyquist limit, it is filtered, not aliased.
    expect(field({ harmonics: 8, roughness: 1 })).toEqual(field({ harmonics: 5, roughness: 1 }));
    expect(field({ roughness: 0, harmonics: 8 })).toEqual(field({ roughness: 0, harmonics: 0 }));
    expect(field({ roughness: 0.8 })).not.toEqual(field());
    const variation = (data: Uint8ClampedArray) => {
      let sum = 0;
      for (let y = 0; y < 68; y++) for (let x = 0; x < 119; x++) sum += Math.abs(data[(y * 120 + x) * 4] - data[(y * 120 + x + 1) * 4]);
      return sum;
    };
    expect(variation(field({ period: 40 }))).toBeGreaterThan(variation(field({ period: 160 })));
    expect(field({ seed: 1 })).not.toEqual(field());
  });
  it("separates amplitude, midpoint, exponent, monochrome and color", () => {
    const flat = field({ amplitude: 0, offset: 0.25, exponent: 1 });
    for (let i = 0; i < flat.length; i += 4) expect([...flat.slice(i, i + 4)]).toEqual([64, 64, 64, 255]);
    expect(field({ offset: 0.3 })).not.toEqual(field());
    expect(field({ exponent: 2 })).not.toEqual(field());
    const mono = field(), color = field({ mode: "color" });
    expect(mono[0]).toBe(mono[1]); expect(mono[1]).toBe(mono[2]);
    expect(Array.from({ length: color.length / 4 }, (_, i) => color[i * 4] !== color[i * 4 + 1]).some(Boolean)).toBe(true);
    expect(field({ mode: "tint" })).toEqual(mono);
  });
  it("reshapes the signed field around the midpoint and changes contrast with amplitude", () => {
    const deviation = (a: Uint8ClampedArray) => { let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i] - 127.5); return sum; };
    expect(deviation(field({ exponent: 3 }))).toBeLessThan(deviation(field({ exponent: 1 })));
    expect(deviation(field({ exponent: 0.5 }))).toBeGreaterThan(deviation(field({ exponent: 1 })));
    expect(deviation(field({ amplitude: 1.5 }))).toBeGreaterThan(deviation(field({ amplitude: 0.5 })));
  });
  it("evolves in place instead of translating the same field", () => {
    const before = field({ time: 0 }), after = field({ time: 1 });
    let translationError = 0;
    // A one-unit time change used to move the field by exactly one period (40 raster pixels).
    for (let y = 0; y < 68; y++) for (let x = 0; x < 80; x++) translationError += Math.abs(after[(y * 120 + x) * 4] - before[(y * 120 + x + 40) * 4]);
    expect(translationError).toBeGreaterThan(10000);
    expect(field({ time: -0.4 })).toEqual(field({ time: -0.4 }));
  });
  it("preserves the same sampled field when the area grows", () => {
    const a = field({ areaWidth: 100, areaHeight: 50 }, 51, 26);
    const b = field({ areaWidth: 200, areaHeight: 100 }, 101, 51);
    for (let y = 0; y < 26; y++) for (let x = 0; x < 51; x++) expect(a[(y * 51 + x) * 4]).toBe(b[(y * 101 + x) * 4]);
  });
});
