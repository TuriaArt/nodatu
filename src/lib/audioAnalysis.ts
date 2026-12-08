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

export function audioOutput(level: number, gain: number, gate: number, floor: number): number {
  if (level * 100 < Math.max(0, gate)) return 0;
  return floor + level * gain * 100;
}
