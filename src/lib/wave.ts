export type WaveShape = "sine" | "triangle" | "square" | "sawtooth";

/** All shapes repeat every two pi radians. */
export function waveSample(phase: number, shape: string): number {
  const cycle = ((phase / (2 * Math.PI)) % 1 + 1) % 1;
  switch (shape) {
    case "triangle": return 2 / Math.PI * Math.asin(Math.sin(phase));
    case "square": return cycle < 0.5 ? 1 : -1;
    case "sawtooth": return 2 * cycle - 1;
    default: return Math.sin(phase);
  }
}
