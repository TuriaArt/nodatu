import { describe, expect, it } from "vitest";
import { analyzeAudio, bandStep, beatStep, type AnalyzerParams } from "./audioAnalyzer";
import type { AudioSnapshot } from "./audioSnapshot";
const p: AnalyzerParams = { gain: 1, smooth: 0, beatSensitivity: 65, beatDecay: 0.22 };
const snapshot = (range: [number, number], level: number, rms = 0): AudioSnapshot => {
  const data = new Uint8Array(1024), spacing = 24000 / 1024;
  for (let i = 0; i < data.length; i++) if (i * spacing >= range[0] && i * spacing <= range[1]) data[i] = Math.round(level * 255);
  return { frequencyData: data, sampleRate: 48000, fftSize: 2048, rms };
};
describe("adaptive audio analyzer", () => {
  it.each([[0.75, 0.95], [0.1, 0.3]])("normalizes both loud and quiet bands (%s–%s)", (low, high) => {
    let state = bandStep(low, 1, 0, 0);
    expect(state.value).toBe(0);
    state = bandStep(high, 1, 0, 0.1, state);
    expect(state.value).toBeGreaterThan(0.9);
    state = bandStep((low + high) / 2, 1, 0, 0.2, state);
    expect(state.value).toBeGreaterThan(0.35); expect(state.value).toBeLessThan(0.65);
    state = bandStep(low, 1, 0, 0.3, state);
    expect(state.value).toBe(0);
    expect(bandStep(0.01, 1, 0, 0.4, state).value).toBe(0);
  });
  it("separates the three frequency bands after initialization", () => {
    for (const [id, range] of [["low", [20, 250]], ["mid", [250, 2000]], ["high", [2000, 12000]]] as const) {
      const initial = analyzeAudio(snapshot([20, 12000], 0), p, 0);
      const next = analyzeAudio(snapshot([...range], 0.9), p, 0.1, initial.state);
      for (const channel of ["low", "mid", "high"] as const) expect(next.values[channel]).toBe(channel === id ? 100 : 0);
    }
  });
  it("keeps the band range and envelope fixed on pause and resets both on rewind", () => {
    let band = bandStep(0.75, 1, 0.2, 0);
    band = bandStep(0.95, 1, 0.2, 0.1, band);
    expect(band.value).toBeGreaterThan(0); expect(band.value).toBeLessThan(1);
    expect(bandStep(0.1, 1, 0.2, 0.1, band)).toEqual(band);
    expect(bandStep(0.3, 1, 0.2, 0.05, band)).toEqual({ min: 0.3, max: 0.3, value: 0, time: 0.05 });
  });
  it("detects small transients on a loud background, decays, freezes and resets", () => {
    let beat = beatStep(0.85, 65, 0.22, 0);
    for (let i = 1; i <= 10; i++) beat = beatStep(0.85, 65, 0.22, i * 0.1, beat);
    const pulse = beatStep(0.92, 65, 0.22, 1.1, beat);
    expect(pulse.pulse).toBeGreaterThan(0.5);
    expect(beatStep(0.92, 0, 0.22, 1.1, beat).pulse).toBe(0);
    expect(beatStep(0.4, 65, 0.22, 1.1, pulse)).toEqual(pulse);
    let after = pulse;
    for (let i = 12; i <= 80; i++) after = beatStep(0.85, 65, 0.22, i * 0.1, after);
    expect(after.pulse).toBeLessThan(0.001);
    expect(beatStep(0.6, 65, 0.22, 0, after)).toEqual({ prevEnergy: 0.6, avg: 0.6, peak: 0.04, pulse: 0, time: 0 });
  });
  it("increases sensitivity to smaller onsets after a stronger peak", () => {
    const base = beatStep(0.85, 65, 0.22, 0);
    const strong = beatStep(0.95, 65, 0.22, 0.1, base);
    const recovered = beatStep(0.85, 65, 0.01, 0.4, strong);
    const sensitive = beatStep(0.89, 100, 0.01, 0.5, recovered);
    const strict = beatStep(0.89, 10, 0.01, 0.5, recovered);
    expect(sensitive.pulse).toBeGreaterThan(0.5);
    expect(strict.pulse).toBeLessThan(0.01);
  });
  it("detects kick, snare and rhythm on a small spike in a loud spectrum", () => {
    const loud = snapshot([20, 12000], 0.85), spike = snapshot([20, 12000], 0.92);
    let result = analyzeAudio(loud, p, 0);
    for (let i = 1; i <= 10; i++) result = analyzeAudio(loud, p, i * 0.1, result.state);
    const disabled = analyzeAudio(spike, { ...p, beatSensitivity: 0 }, 1.1, result.state);
    const hit = analyzeAudio(spike, p, 1.1, result.state);
    for (const id of ["kick", "snare", "rhythm"] as const) { expect(hit.values[id]).toBeGreaterThan(50); expect(disabled.values[id]).toBe(0); }
    let decay = hit;
    for (let i = 12; i <= 80; i++) decay = analyzeAudio(loud, p, i * 0.1, decay.state);
    for (const id of ["kick", "snare", "rhythm"] as const) expect(decay.values[id]).toBeLessThan(0.1);
  });
  it("smooths RMS, freezes all seven outputs on pause, and decays to silence", () => {
    const a = analyzeAudio(null, { ...p, smooth: 0.2 }, 0);
    const b = analyzeAudio(snapshot([20, 12000], 1, 0.2), { ...p, smooth: 0.2 }, 0.1, a.state);
    expect(b.values.volume).toBeCloseTo(50 * (1 - Math.exp(-0.1 / 0.05)));
    expect(analyzeAudio(null, { ...p, smooth: 0.2 }, 0.1, b.state).values).toEqual(b.values);
    let silent = b;
    for (let i = 2; i <= 100; i++) silent = analyzeAudio(null, { ...p, smooth: 0.2 }, i * 0.1, silent.state);
    for (const value of Object.values(silent.values)) expect(value).toBeLessThan(0.001);
  });
});
