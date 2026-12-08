import { describe, expect, it } from "vitest";
import { audioOutput, frequencyLevel } from "./audioAnalysis";

describe("audio frequency analysis", () => {
  const fftSize = 1024;
  const sampleRate = 10240; // 10 Hz per bin
  const data = new Uint8Array(fftSize / 2);
  data[10] = 255;
  data[100] = 128;
  it("separates bands and averages exactly the selected bins", () => {
    expect(frequencyLevel(data, sampleRate, fftSize, 100, 100)).toBe(1);
    expect(frequencyLevel(data, sampleRate, fftSize, 1000, 1000)).toBeCloseTo(128 / 255);
    expect(frequencyLevel(data, sampleRate, fftSize, 90, 110)).toBeCloseTo(1 / 3);
    expect(frequencyLevel(data, sampleRate, fftSize, 200, 300)).toBe(0);
  });
  it("handles narrow, reversed, invalid and out-of-range bands", () => {
    expect(frequencyLevel(data, sampleRate, fftSize, 98, 102)).toBe(1);
    expect(frequencyLevel(data, sampleRate, fftSize, 200, 100)).toBe(0);
    expect(frequencyLevel(data, sampleRate, fftSize, 6000, 7000)).toBe(0);
    expect(frequencyLevel(data, sampleRate, fftSize, NaN, 100)).toBe(0);
  });
  it("gates the unscaled level and preserves gain and floor of older graphs", () => {
    expect(audioOutput(0.1, 2, 11, 5)).toBe(0);
    expect(audioOutput(0.1, 2, 10, 5)).toBeCloseTo(25);
    expect(audioOutput(0.5, 1, 0, -2)).toBe(48);
  });
});
