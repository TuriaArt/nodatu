import { frequencyLevel, smoothEnvelope, type EnvelopeState } from "./audioAnalysis";
import type { AudioSnapshot } from "./audioSnapshot";

export type AnalyzerChannel = "kick" | "snare" | "low" | "mid" | "high" | "rhythm" | "volume";
export type AnalyzerValues = Record<AnalyzerChannel, number>;
export interface BandState { value: number; min: number; max: number; time: number }
export interface BeatState { prevEnergy: number; avg: number; peak: number; pulse: number; time: number }
export interface AnalyzerState {
  bands: Partial<Record<"low" | "mid" | "high", BandState>>;
  volume?: EnvelopeState;
  beats: Partial<Record<"kick" | "snare" | "rhythm", BeatState>>;
}
export interface AnalyzerParams { gain: number; smooth: number; beatSensitivity: number; beatDecay: number }
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Track each band's own moving dynamic range, independently of its absolute level. */
export function bandStep(energy: number, gain: number, smooth: number, time: number, previous?: BandState): BandState {
  if (!previous || time < previous.time) return { min: energy, max: Math.max(energy, 0.05), value: 0, time };
  const dt = Math.min(0.2, time - previous.time);
  if (dt <= 0) return previous;
  const alpha = 1 - Math.exp(-dt / 3);
  const min = Math.min(energy, previous.min + (energy - previous.min) * alpha);
  const max = Math.max(energy, previous.max + (energy - previous.max) * alpha);
  const span = Math.max(0.08, max - min);
  const raw = energy < 0.02 ? 0 : clamp((energy - min) / span * Math.max(0, gain), 0, 1);
  const value = smoothEnvelope(raw, time, previous, Math.max(0, smooth) * 0.25, Math.max(0, smooth)).value;
  return { min, max, value, time };
}

export function beatStep(energy: number, sensitivity: number, decay: number, time: number, previous?: BeatState): BeatState {
  if (!previous || time < previous.time) return { prevEnergy: energy, avg: energy, peak: 0.04, pulse: 0, time };
  const dt = Math.min(0.2, time - previous.time);
  if (dt <= 0) return previous;
  const flux = Math.max(0, energy - previous.prevEnergy);
  const aboveAvg = Math.max(0, energy - previous.avg);
  const onset = flux * 2.5 + aboveAvg;
  const avg = previous.avg + (energy - previous.avg) * (1 - Math.exp(-dt / 0.35));
  const peak = onset > previous.peak ? onset : Math.max(0.03, previous.peak * Math.exp(-dt / 2.5));
  const norm = energy < 0.03 ? 0 : Math.min(1, onset / peak);
  const cutoff = 1 - clamp(sensitivity, 0, 100) / 100 * 0.78;
  const decayed = decay <= 0 ? 0 : previous.pulse * Math.exp(-dt / decay);
  const pulse = norm > cutoff ? Math.max(decayed, Math.min(1, 0.55 + 0.45 * (norm - cutoff) / Math.max(0.05, 1 - cutoff))) : decayed;
  return { prevEnergy: energy, avg, peak, pulse, time };
}

export function analyzeAudio(snapshot: AudioSnapshot | null, p: AnalyzerParams, time: number, previous?: AnalyzerState): { values: AnalyzerValues; state: AnalyzerState } {
  const energy = (min: number, max: number) => snapshot ? frequencyLevel(snapshot.frequencyData, snapshot.sampleRate, snapshot.fftSize, min, max) : 0;
  const bands: AnalyzerState["bands"] = {}, beats: AnalyzerState["beats"] = {};
  const smooth = Math.max(0, p.smooth);
  for (const [id, low, high] of [["low", 20, 250], ["mid", 250, 2000], ["high", 2000, 12000]] as const) {
    bands[id] = bandStep(energy(low, high), p.gain, smooth, time, previous?.bands[id]);
  }
  const volume = smoothEnvelope(Math.min(1, (snapshot?.rms ?? 0) * Math.max(0, p.gain) * 2.5), time, previous?.volume, smooth * 0.25, smooth);
  for (const [id, low, high] of [["kick", 20, 150], ["snare", 200, 4000], ["rhythm", 20, 12000]] as const) {
    beats[id] = beatStep(energy(low, high), p.beatSensitivity, p.beatDecay, time, previous?.beats[id]);
  }
  return { values: { low: bands.low!.value * 100, mid: bands.mid!.value * 100, high: bands.high!.value * 100, volume: volume.value * 100, kick: beats.kick!.pulse * 100, snare: beats.snare!.pulse * 100, rhythm: beats.rhythm!.pulse * 100 }, state: { bands, beats, volume } };
}
