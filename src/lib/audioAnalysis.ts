/** Average the analyser's normalized FFT magnitudes across the requested Hz band. */
export function frequencyLevel(data: Uint8Array, sampleRate: number, fftSize: number, minHz: number, maxHz: number): number {
  if (!data.length || !Number.isFinite(sampleRate) || sampleRate <= 0 || fftSize <= 0 || !Number.isFinite(minHz) || !Number.isFinite(maxHz)) return 0;
  const nyquist = sampleRate / 2;
  const low = Math.max(0, minHz);
  const high = Math.min(nyquist, maxHz);
  if (high < low || low > nyquist || high < 0) return 0;
  const spacing = sampleRate / fftSize;
  // Include bins whose centre lies in the range; narrow ranges still select their nearest bin.
  let first = Math.max(0, Math.ceil(low / spacing));
  let last = Math.min(data.length - 1, Math.floor(high / spacing));
  if (first > last) {
    first = Math.min(data.length - 1, Math.max(0, Math.round((low + high) / (2 * spacing))));
    last = first;
  }
  let sum = 0;
  for (let i = first; i <= last; i++) sum += data[i];
  return sum / (last - first + 1) / 255;
}

export const AUDIO_BANDS = {
  subbass: { minHz: 20, maxHz: 60 }, bass: { minHz: 60, maxHz: 250 },
  mid: { minHz: 250, maxHz: 2000 }, high: { minHz: 2000, maxHz: 12000 },
  full: { minHz: 20, maxHz: 20000 },
} as const;

/** Each connected frequency overrides only its own preset boundary. */
export function resolveAudioBand(preset: string, minHz: number, maxHz: number, minConnected = false, maxConnected = false) {
  const band = Object.prototype.hasOwnProperty.call(AUDIO_BANDS, preset) ? AUDIO_BANDS[preset as keyof typeof AUDIO_BANDS] : undefined;
  return { minHz: band && !minConnected ? band.minHz : minHz, maxHz: band && !maxConnected ? band.maxHz : maxHz };
}

export interface EnvelopeState { value: number; time: number }
export function smoothEnvelope(target: number, time: number, previous: EnvelopeState | undefined, attack: number, release: number): EnvelopeState {
  if (!previous || time < previous.time) return { value: target, time };
  const dt = time - previous.time;
  if (dt <= 0) return previous;
  const tau = Math.max(0, target >= previous.value ? attack : release);
  const alpha = tau <= 0 ? 1 : 1 - Math.exp(-Math.min(0.2, dt) / tau);
  return { value: previous.value + (target - previous.value) * alpha, time };
}

export function audioTarget(level: number, gain: number, gate: number): number {
  const raw = Math.max(0, Math.min(1, level));
  return raw * 100 < Math.max(0, gate) ? 0 : Math.min(1, raw * Math.max(0, gain));
}
export function audioOutput(smoothed: number, outMin: number, outMax: number): number {
  return outMin + smoothed * (outMax - outMin);
}
