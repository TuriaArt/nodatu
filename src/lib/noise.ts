/** Parameters for deterministic interpolated value noise in image-space pixels. */
export interface NoiseOptions {
  areaWidth: number;
  areaHeight: number;
  period: number;
  harmonics: number;
  roughness: number;
  amplitude: number;
  offset: number;
  exponent: number;
  seed: number;
  mode: "monochrome" | "color" | "tint";
  time: number;
}

/** Smooth 3D value noise: time samples a third axis rather than translating the image. */
export function noiseField(data: Uint8ClampedArray, width: number, height: number, options: NoiseOptions): void {
  const { areaWidth, areaHeight, time, mode } = options;
  const period = Math.max(4, Math.min(1000, options.period));
  const harmonics = Math.max(0, Math.min(8, Math.round(options.harmonics)));
  const roughness = Math.max(0, Math.min(1, options.roughness));
  const amplitude = Math.max(0, Math.min(2, options.amplitude));
  const offset = Math.max(0, Math.min(1, options.offset));
  const exponent = Math.max(0.1, Math.min(4, options.exponent));
  const seed = Math.max(0, Math.min(9999, Math.round(options.seed)));
  const channels = mode === "color" ? 3 : 1;
  const values = new Float32Array(width * height * channels);
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const hash = (x: number, y: number, z: number, channel: number, octave: number) => {
    let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ Math.imul(z, 0x2c1b3c6d) ^ Math.imul(seed, 0x6c8e9cf5) ^ Math.imul(channel + 1, 0x9e3779b1) ^ Math.imul(octave + 1, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  let weight = 1, weightSum = 0;
  const pixelSize = Math.max(areaWidth / Math.max(1, width - 1), areaHeight / Math.max(1, height - 1));
  const tick = Math.floor(time), temporalMix = smooth(time - tick);
  for (let octave = 0; octave <= harmonics && weight > 0; octave++) {
    const step = (1 << octave) / period;
    // Sub-pixel harmonics alias into unrelated white noise. Fade them out before Nyquist.
    const samplesPerPeriod = 1 / (step * Math.max(pixelSize, 1e-9));
    const antialias = octave === 0 ? 1 : Math.max(0, Math.min(1, (samplesPerPeriod - 2) / 2));
    const effectiveWeight = weight * antialias;
    if (effectiveWeight === 0) { weight *= roughness; continue; }
    const xs = Array.from({ length: width }, (_, x) => x / Math.max(1, width - 1) * areaWidth * step);
    const ys = Array.from({ length: height }, (_, y) => y / Math.max(1, height - 1) * areaHeight * step);
    const minX = Math.floor(xs[0]), maxX = Math.floor(xs[width - 1]) + 1;
    const minY = Math.floor(ys[0]), maxY = Math.floor(ys[height - 1]) + 1;
    const columns = maxX - minX + 1, rows = maxY - minY + 1;
    // Avoid allocating huge grids at high octaves: sample the four corners directly.
    const grid = columns * rows <= width * height * 4 ? new Float32Array(columns * rows * channels) : null;
    if (grid) for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) for (let c = 0; c < channels; c++) {
      const a = hash(x + minX, y + minY, tick, c, octave);
      const b = hash(x + minX, y + minY, tick + 1, c, octave);
      grid[(y * columns + x) * channels + c] = a + (b - a) * temporalMix;
    }
    for (let y = 0; y < height; y++) {
      const iy = Math.floor(ys[y]), sy = smooth(ys[y] - iy);
      for (let x = 0; x < width; x++) {
        const ix = Math.floor(xs[x]), sx = smooth(xs[x] - ix);
        for (let c = 0; c < channels; c++) {
          const index = ((iy - minY) * columns + ix - minX) * channels + c;
          const sample = (gx: number, gy: number) => {
            const a = hash(gx, gy, tick, c, octave), b = hash(gx, gy, tick + 1, c, octave);
            return a + (b - a) * temporalMix;
          };
          const a = grid ? grid[index] : sample(ix, iy);
          const b = grid ? grid[index + channels] : sample(ix + 1, iy);
          const d = grid ? grid[index + columns * channels] : sample(ix, iy + 1);
          const e = grid ? grid[index + (columns + 1) * channels] : sample(ix + 1, iy + 1);
          values[(y * width + x) * channels + c] += (a + (b - a) * sx + (d + (e - d) * sx - a - (b - a) * sx) * sy) * effectiveWeight;
        }
      }
    }
    weightSum += effectiveWeight;
    weight *= roughness;
  }
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) {
      const value = values[i * channels + (channels === 1 ? 0 : c)] / weightSum;
      const signed = (value - 0.5) * 2;
      const shaped = Math.sign(signed) * Math.pow(Math.abs(signed), exponent);
      data[i * 4 + c] = Math.round(255 * Math.max(0, Math.min(1, offset + amplitude * shaped / 2)));
    }
    data[i * 4 + 3] = 255;
  }
}
