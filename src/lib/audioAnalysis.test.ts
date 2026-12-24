import { describe, expect, it } from "vitest";
import { AUDIO_BANDS, audioOutput, audioTarget, frequencyLevel, resolveAudioBand, smoothEnvelope } from "./audioAnalysis";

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
  it("resolves each preset and permits independent connected boundary overrides", () => {
    expect(AUDIO_BANDS).toEqual({ subbass: { minHz: 20, maxHz: 60 }, bass: { minHz: 60, maxHz: 250 }, mid: { minHz: 250, maxHz: 2000 }, high: { minHz: 2000, maxHz: 12000 }, full: { minHz: 20, maxHz: 20000 } });
    expect(resolveAudioBand("bass", 42, 123)).toEqual({ minHz: 60, maxHz: 250 });
    expect(resolveAudioBand("bass", 42, 123, true, false)).toEqual({ minHz: 42, maxHz: 250 });
    expect(resolveAudioBand("bass", 42, 123, false, true)).toEqual({ minHz: 60, maxHz: 123 });
    expect(resolveAudioBand("custom", 42, 123)).toEqual({ minHz: 42, maxHz: 123 });
  });
  it("gates before gain, clamps, and maps inverted output ranges", () => {
    expect(audioTarget(0.1, 20, 11)).toBe(0);
    expect(audioTarget(0.1, 2, 10)).toBeCloseTo(0.2);
    expect(audioTarget(0.8, 2, 0)).toBe(1);
    expect(audioOutput(0.25, 80, 260)).toBe(125);
    expect(audioOutput(0.25, 260, 80)).toBe(215);
  });
  it("produces the same envelope over equal time at different frame rates", () => {
    const simulate = (fps: number) => {
      let state = smoothEnvelope(0, 0, undefined, 0.3, 0.3);
      for (let i = 1; i <= fps; i++) state = smoothEnvelope(1, i / fps, state, 0.3, 0.3);
      return state.value;
    };
    expect(simulate(30)).toBeCloseTo(simulate(60), 10);
  });
  it("uses exponential attack and release with a paused clock, reset and zero tau", () => {
    const initial = smoothEnvelope(0, 1, undefined, 0.02, 0.35);
    const up = smoothEnvelope(1, 1.1, initial, 0.02, 0.35);
    const down = smoothEnvelope(0, 1.2, up, 0.02, 0.35);
    expect(up.value).toBeCloseTo(1 - Math.exp(-0.1 / 0.02));
    expect(down.value).toBeCloseTo(up.value * Math.exp(-0.1 / 0.35));
    expect(smoothEnvelope(0, 1.1, up, 0, 0).value).toBe(up.value);
    expect(smoothEnvelope(0, 1.2, up, 0, 0).value).toBe(0);
    expect(smoothEnvelope(0.5, 0, down, 1, 1).value).toBe(0.5);
    expect(smoothEnvelope(1, 10, initial, 1, 1).value).toBeCloseTo(1 - Math.exp(-0.2));
  });
});
