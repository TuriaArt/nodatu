/** Smooth, deterministic animated value noise, written as a white alpha mask. */
export function noiseField(data: Uint8ClampedArray, width: number, height: number, detail: number, time: number): void {
  const octaves = Math.max(1, Math.min(5, Math.ceil(detail / 3)));
  const smooth = (v: number) => v * v * (3 - 2 * v);
  const hash = (x: number, y: number, t: number, octave: number) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + t * 74.7 + octave * 269.5) * 43758.5453;
    return v - Math.floor(v);
  };
  const values = new Float32Array(width * height);
  let weightSum = 0;
  for (let octave = 0; octave < octaves; octave++) {
    const weight = 1 / (1 << octave), frequency = 1 << octave;
    weightSum += weight;
    const columns = 3 * frequency + 1, rows = 2 * frequency + 1;
    const grid = new Float32Array(columns * rows);
    const tick = Math.floor(time), mix = smooth(time - tick);
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      const a = hash(x, y, tick, octave), b = hash(x, y, tick + 1, octave);
      grid[y * columns + x] = a + (b - a) * mix;
    }
    for (let y = 0; y < height; y++) {
      const fy = y / Math.max(1, height - 1) * (rows - 1), iy = Math.min(rows - 2, Math.floor(fy)), sy = smooth(fy - iy);
      for (let x = 0; x < width; x++) {
        const fx = x / Math.max(1, width - 1) * (columns - 1), ix = Math.min(columns - 2, Math.floor(fx)), sx = smooth(fx - ix);
        const a = grid[iy * columns + ix], b = grid[iy * columns + ix + 1];
        const c = grid[(iy + 1) * columns + ix], d = grid[(iy + 1) * columns + ix + 1];
        values[y * width + x] += (a + (b - a) * sx + (c + (d - c) * sx - a - (b - a) * sx) * sy) * weight;
      }
    }
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, edge = Math.min(1, x / (width * 0.06), y / (height * 0.06), (width - 1 - x) / (width * 0.06), (height - 1 - y) / (height * 0.06));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
    data[i * 4 + 3] = Math.round(255 * values[i] / weightSum * smooth(Math.max(0, edge)));
  }
}
