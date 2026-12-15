import { frequencyLevel, smoothEnvelope, type EnvelopeState } from "./audioAnalysis";
import type { AudioSnapshot } from "./audioSnapshot";

export type AnalyzerChannel = "kick" | "snare" | "low" | "mid" | "high" | "rhythm" | "volume";
export type AnalyzerValues = Record<AnalyzerChannel, number>;
export interface BeatState { avg: number; pulse: number; time: number }
export interface AnalyzerState { bands: Partial<Record<"low" | "mid" | "high" | "volume", EnvelopeState>>; beats: Partial<Record<"kick" | "snare" | "rhythm", BeatState>> }
export interface AnalyzerParams { gain: number; smooth: number; lowThresh: number; midThresh: number; highThresh: number; kickThresh: number; snareThresh: number; rhythmThresh: number; beatDecay: number }
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export function softBandLevel(energy: number, threshold: number, gain: number): number {
  const t = clamp(threshold, 0, 99) / 100;
  return energy <= t ? 0 : Math.min(1, ((energy - t) / (1 - t)) * Math.max(0, gain));
}
export function beatStep(energy: number, threshold: number, decay: number, time: number, previous?: BeatState): BeatState {
  if (!previous || time < previous.time) return { avg: energy, pulse: 0, time };
  const dt = Math.min(0.2, time - previous.time);
  if (dt <= 0) return previous;
  const avg = previous.avg + (energy - previous.avg) * (1 - Math.exp(-dt / 0.4));
  const delta = energy - previous.avg;
  const trigger = 0.02 + clamp(threshold, 0, 100) / 100 * 0.25;
  const decayed = decay <= 0 ? 0 : previous.pulse * Math.exp(-dt / decay);
  return { avg, pulse: delta > trigger ? Math.max(decayed, Math.min(1, delta / (trigger * 1.5))) : decayed, time };
}
export function analyzeAudio(snapshot: AudioSnapshot | null, p: AnalyzerParams, time: number, previous?: AnalyzerState): { values: AnalyzerValues; state: AnalyzerState } {
  const energy = (min: number, max: number) => snapshot ? frequencyLevel(snapshot.frequencyData, snapshot.sampleRate, snapshot.fftSize, min, max) : 0;
  const bands: AnalyzerState["bands"] = {}, beats: AnalyzerState["beats"] = {};
  const smooth = Math.max(0, p.smooth);
  for (const [id, low, high, threshold] of [["low", 20, 250, p.lowThresh], ["mid", 250, 2000, p.midThresh], ["high", 2000, 12000, p.highThresh]] as const) {
    bands[id] = smoothEnvelope(softBandLevel(energy(low, high), threshold, p.gain), time, previous?.bands[id], smooth * 0.25, smooth);
  }
  bands.volume = smoothEnvelope(Math.min(1, (snapshot?.rms ?? 0) * Math.max(0, p.gain) * 2.5), time, previous?.bands.volume, smooth * 0.25, smooth);
  for (const [id, low, high, threshold] of [["kick", 20, 150, p.kickThresh], ["snare", 200, 4000, p.snareThresh], ["rhythm", 20, 12000, p.rhythmThresh]] as const) {
    beats[id] = beatStep(energy(low, high), threshold, p.beatDecay, time, previous?.beats[id]);
  }
  return { values: { low: bands.low!.value * 100, mid: bands.mid!.value * 100, high: bands.high!.value * 100, volume: bands.volume.value * 100, kick: beats.kick!.pulse * 100, snare: beats.snare!.pulse * 100, rhythm: beats.rhythm!.pulse * 100 }, state: { bands, beats } };
}
