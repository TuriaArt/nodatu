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

// Grow-only scratch buffers eliminate per-frame and per-octave GC churn.
let valuesBuf = new Float32Array(0);
let ixBuf = new Int32Array(0);
let sxBuf = new Float32Array(0);
let gridBuf = new Float32Array(0);

function smoothstep(v: number): number {
  return v * v * (3 - 2 * v);
}

function hashValue(x: number, y: number, z: number, channel: number, octave: number, seed: number): number {
  let h =
    Math.imul(x, 0x1f123bb5) ^
    Math.imul(y, 0x5f356495) ^
    Math.imul(z, 0x2c1b3c6d) ^
    Math.imul(seed, 0x6c8e9cf5) ^
    Math.imul(channel + 1, 0x9e3779b1) ^
    Math.imul(octave + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function sampleTemporal(
  gx: number,
  gy: number,
  tick: number,
  channel: number,
  octave: number,
  seed: number,
  temporalMix: number,
): number {
  const a = hashValue(gx, gy, tick, channel, octave, seed);
  if (temporalMix === 0) return a;
  const b = hashValue(gx, gy, tick + 1, channel, octave, seed);
  return a + (b - a) * temporalMix;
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
  const pixelCount = width * height;
  const totalValues = pixelCount * channels;

  if (valuesBuf.length < totalValues) valuesBuf = new Float32Array(totalValues);
  valuesBuf.fill(0, 0, totalValues);
  if (ixBuf.length < width) ixBuf = new Int32Array(width);
  if (sxBuf.length < width) sxBuf = new Float32Array(width);

  let weight = 1;
  let weightSum = 0;
  const denomX = Math.max(1, width - 1);
  const denomY = Math.max(1, height - 1);
  const pixelSize = Math.max(areaWidth / denomX, areaHeight / denomY);
  const tick = Math.floor(time);
  const temporalMix = smoothstep(time - tick);

  for (let octave = 0; octave <= harmonics && weight > 0; octave += 1) {
    const step = (1 << octave) / period;
    // Sub-pixel harmonics alias into unrelated white noise. Fade them out before Nyquist.
    const samplesPerPeriod = 1 / (step * Math.max(pixelSize, 1e-9));
    const antialias = octave === 0 ? 1 : Math.max(0, Math.min(1, (samplesPerPeriod - 2) / 2));
    const effectiveWeight = weight * antialias;
    if (effectiveWeight === 0) {
      weight *= roughness;
      continue;
    }

    const scaleX = (areaWidth * step) / denomX;
    const scaleY = (areaHeight * step) / denomY;
    for (let x = 0; x < width; x += 1) {
      const fx = x * scaleX;
      const ix = Math.floor(fx);
      ixBuf[x] = ix;
      sxBuf[x] = smoothstep(fx - ix);
    }

    const minX = ixBuf[0];
    const maxX = ixBuf[width - 1] + 1;
    const minY = Math.floor(0);
    const maxY = Math.floor((height - 1) * scaleY) + 1;
    const columns = maxX - minX + 1;
    const rows = maxY - minY + 1;
    const gridLen = columns * rows * channels;
    // Avoid huge grids at high octaves: fall back to direct corner sampling.
    const useGrid = gridLen <= totalValues * 4;

    if (useGrid) {
      if (gridBuf.length < gridLen) gridBuf = new Float32Array(gridLen);
      if (channels === 1) {
        let ptr = 0;
        for (let gy = minY; gy <= maxY; gy += 1) {
          for (let gx = minX; gx <= maxX; gx += 1) {
            gridBuf[ptr++] = sampleTemporal(gx, gy, tick, 0, octave, seed, temporalMix);
          }
        }
      } else {
        let ptr = 0;
        for (let gy = minY; gy <= maxY; gy += 1) {
          for (let gx = minX; gx <= maxX; gx += 1) {
            gridBuf[ptr++] = sampleTemporal(gx, gy, tick, 0, octave, seed, temporalMix);
            gridBuf[ptr++] = sampleTemporal(gx, gy, tick, 1, octave, seed, temporalMix);
            gridBuf[ptr++] = sampleTemporal(gx, gy, tick, 2, octave, seed, temporalMix);
          }
        }
      }
    }

    if (channels === 1) {
      for (let y = 0; y < height; y += 1) {
        const fy = y * scaleY;
        const iy = Math.floor(fy);
        const sy = smoothstep(fy - iy);
        const rowOffset = (iy - minY) * columns;
        const rowPixels = y * width;
        if (useGrid) {
          for (let x = 0; x < width; x += 1) {
            const ix = ixBuf[x];
            const sx = sxBuf[x];
            const index = rowOffset + ix - minX;
            const a = gridBuf[index];
            const b = gridBuf[index + 1];
            const d = gridBuf[index + columns];
            const e = gridBuf[index + columns + 1];
            const top = a + (b - a) * sx;
            valuesBuf[rowPixels + x] += (top + (d + (e - d) * sx - top) * sy) * effectiveWeight;
          }
        } else {
          for (let x = 0; x < width; x += 1) {
            const ix = ixBuf[x];
            const sx = sxBuf[x];
            const a = sampleTemporal(ix, iy, tick, 0, octave, seed, temporalMix);
            const b = sampleTemporal(ix + 1, iy, tick, 0, octave, seed, temporalMix);
            const d = sampleTemporal(ix, iy + 1, tick, 0, octave, seed, temporalMix);
            const e = sampleTemporal(ix + 1, iy + 1, tick, 0, octave, seed, temporalMix);
            const top = a + (b - a) * sx;
            valuesBuf[rowPixels + x] += (top + (d + (e - d) * sx - top) * sy) * effectiveWeight;
          }
        }
      }
    } else {
      const colStride = columns * 3;
      for (let y = 0; y < height; y += 1) {
        const fy = y * scaleY;
        const iy = Math.floor(fy);
        const sy = smoothstep(fy - iy);
        const rowOffset = (iy - minY) * colStride;
        const rowBase = y * width * 3;
        if (useGrid) {
          for (let x = 0; x < width; x += 1) {
            const ix = ixBuf[x];
            const sx = sxBuf[x];
            const index = rowOffset + (ix - minX) * 3;
            const out = rowBase + x * 3;

            const a0 = gridBuf[index];
            const b0 = gridBuf[index + 3];
            const d0 = gridBuf[index + colStride];
            const e0 = gridBuf[index + colStride + 3];
            const top0 = a0 + (b0 - a0) * sx;
            valuesBuf[out] += (top0 + (d0 + (e0 - d0) * sx - top0) * sy) * effectiveWeight;

            const a1 = gridBuf[index + 1];
            const b1 = gridBuf[index + 4];
            const d1 = gridBuf[index + colStride + 1];
            const e1 = gridBuf[index + colStride + 4];
            const top1 = a1 + (b1 - a1) * sx;
            valuesBuf[out + 1] += (top1 + (d1 + (e1 - d1) * sx - top1) * sy) * effectiveWeight;

            const a2 = gridBuf[index + 2];
            const b2 = gridBuf[index + 5];
            const d2 = gridBuf[index + colStride + 2];
            const e2 = gridBuf[index + colStride + 5];
            const top2 = a2 + (b2 - a2) * sx;
            valuesBuf[out + 2] += (top2 + (d2 + (e2 - d2) * sx - top2) * sy) * effectiveWeight;
          }
        } else {
          for (let x = 0; x < width; x += 1) {
            const ix = ixBuf[x];
            const sx = sxBuf[x];
            const out = rowBase + x * 3;
            for (let c = 0; c < 3; c += 1) {
              const a = sampleTemporal(ix, iy, tick, c, octave, seed, temporalMix);
              const b = sampleTemporal(ix + 1, iy, tick, c, octave, seed, temporalMix);
              const d = sampleTemporal(ix, iy + 1, tick, c, octave, seed, temporalMix);
              const e = sampleTemporal(ix + 1, iy + 1, tick, c, octave, seed, temporalMix);
              const top = a + (b - a) * sx;
              valuesBuf[out + c] += (top + (d + (e - d) * sx - top) * sy) * effectiveWeight;
            }
          }
        }
      }
    }

    weightSum += effectiveWeight;
    weight *= roughness;
  }

  const invWeight = 1 / weightSum;
  const halfAmp = amplitude * 0.5;
  const linearExp = exponent === 1;

  if (channels === 1) {
    for (let i = 0; i < pixelCount; i += 1) {
      const signed = (valuesBuf[i] * invWeight - 0.5) * 2;
      const shaped = linearExp ? signed : Math.sign(signed) * Math.pow(Math.abs(signed), exponent);
      const raw = offset + halfAmp * shaped;
      const byte = raw <= 0 ? 0 : raw >= 1 ? 255 : Math.round(255 * raw);
      const p = i * 4;
      data[p] = byte;
      data[p + 1] = byte;
      data[p + 2] = byte;
      data[p + 3] = 255;
    }
  } else {
    for (let i = 0; i < pixelCount; i += 1) {
      const v = i * 3;
      const p = i * 4;
      for (let c = 0; c < 3; c += 1) {
        const signed = (valuesBuf[v + c] * invWeight - 0.5) * 2;
        const shaped = linearExp ? signed : Math.sign(signed) * Math.pow(Math.abs(signed), exponent);
        const raw = offset + halfAmp * shaped;
        data[p + c] = raw <= 0 ? 0 : raw >= 1 ? 255 : Math.round(255 * raw);
      }
      data[p + 3] = 255;
    }
  }
}
