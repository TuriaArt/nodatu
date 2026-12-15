import { describe, expect, it } from "vitest";
import { analyzeAudio, beatStep, softBandLevel, type AnalyzerParams } from "./audioAnalyzer";
import type { AudioSnapshot } from "./audioSnapshot";
const p: AnalyzerParams = { gain: 1, smooth: 0, lowThresh: 35, midThresh: 25, highThresh: 15, kickThresh: 35, snareThresh: 35, rhythmThresh: 30, beatDecay: 0.22 };
const snapshot = (range: [number, number], level: number, rms = 0): AudioSnapshot => {
  const data = new Uint8Array(1024), spacing = 24000 / 1024;
  for (let i = 0; i < data.length; i++) if (i * spacing >= range[0] && i * spacing <= range[1]) data[i] = Math.round(level * 255);
  return { frequencyData: data, sampleRate: 48000, fftSize: 2048, rms };
};
describe("audio analyzer", () => {
  it("separates low, mid, high bands and expands energy above threshold", () => {
    expect(softBandLevel(0.35, 35, 1)).toBe(0);
    expect(softBandLevel(0.85, 35, 1)).toBeCloseTo(0.5 / 0.65);
    expect(softBandLevel(0.85, 35, 0.5)).toBeCloseTo(0.25 / 0.65);
    const low = analyzeAudio(snapshot([20, 250], 0.9), p, 0).values;
    const mid = analyzeAudio(snapshot([250, 2000], 0.9), p, 0).values;
    const high = analyzeAudio(snapshot([2000, 12000], 0.9), p, 0).values;
    expect(low.low).toBeGreaterThan(80); expect(low.mid).toBe(0); expect(low.high).toBe(0);
    expect(mid.mid).toBeGreaterThan(80); expect(mid.low).toBe(0); expect(mid.high).toBe(0);
    expect(high.high).toBeGreaterThan(80); expect(high.low).toBe(0); expect(high.mid).toBe(0);
  });
  it("detects a transient above a loud background, decays, freezes, and resets on reversal", () => {
    let beat = beatStep(0.85, 35, 0.22, 0);
    for (let i = 1; i <= 10; i++) beat = beatStep(0.85, 35, 0.22, i * 0.1, beat);
    expect(beat.pulse).toBe(0);
    const pulse = beatStep(0.98, 35, 0.22, 1.1, beat);
    expect(pulse.pulse).toBeGreaterThan(0.5);
    expect(beatStep(0.85, 35, 0.22, 1.1, pulse)).toEqual(pulse);
    const decay = beatStep(0.85, 35, 0.22, 1.2, pulse);
    expect(decay.pulse).toBeLessThan(pulse.pulse); expect(decay.pulse).toBeGreaterThan(0);
    expect(beatStep(0.6, 35, 0.22, 0, decay)).toEqual({ avg: 0.6, pulse: 0, time: 0 });
  });
  it("detects and decays kick, snare and rhythm over a loud constant spectrum", () => {
    const loud = snapshot([20, 12000], 0.85), spike = snapshot([20, 12000], 0.98);
    let result = analyzeAudio(loud, p, 0);
    for (let i = 1; i <= 10; i++) result = analyzeAudio(loud, p, i * 0.1, result.state);
    expect([result.values.kick, result.values.snare, result.values.rhythm]).toEqual([0, 0, 0]);
    const hit = analyzeAudio(spike, p, 1.1, result.state);
    for (const id of ["kick", "snare", "rhythm"] as const) expect(hit.values[id]).toBeGreaterThan(50);
    const after = analyzeAudio(loud, p, 1.2, hit.state);
    for (const id of ["kick", "snare", "rhythm"] as const) expect(after.values[id]).toBeLessThan(hit.values[id]);
  });
  it("handles volume and smooths all band outputs without drift on pause", () => {
    const a = analyzeAudio(snapshot([20, 250], 0, 0), { ...p, smooth: 0.2 }, 0);
    const b = analyzeAudio(snapshot([20, 250], 1, 0.2), { ...p, smooth: 0.2 }, 0.1, a.state);
    expect(b.values.volume).toBeCloseTo(50 * (1 - Math.exp(-0.1 / 0.05)));
    expect(b.values.low).toBeGreaterThan(0); expect(b.values.low).toBeLessThan(100);
    expect(analyzeAudio(null, { ...p, smooth: 0.2 }, 0.1, b.state).values).toEqual(b.values);
  });
});
