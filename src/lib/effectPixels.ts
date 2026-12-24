/** Smooth, luminance-weighted glow selection: increasing sensitivity increases coverage. */
export function softBloomHighlights(data: Uint8ClampedArray, sensitivity: number): void {
  const amount = Math.max(0, Math.min(1, sensitivity));
  for (let i = 0; i < data.length; i += 4) {
    const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    // Raising sensitivity both increases coverage and admits more midtones.
    data[i + 3] = Math.round(data[i + 3] * amount * luma * (0.5 + 0.5 * amount + 0.5 * (1 - amount) * luma));
  }
}

/** Convert a second image to a white alpha mask, preserving partial transparency. */
export function maskPixels(data: Uint8ClampedArray, mode: string, invert: boolean): void {
  for (let i = 0; i < data.length; i += 4) {
    const coverage = data[i + 3] / 255 * (mode === "alpha" ? 1 : (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255);
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(255 * (invert ? 1 - coverage : coverage));
  }
}

/** Bilinearly sample a source displaced by red and green channels, neutral at 128. */
export function displacePixels(source: Uint8ClampedArray, map: Uint8ClampedArray, width: number, height: number, amountX: number, amountY: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(source.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, strength = map[i + 3] / 255;
    const dx = Math.max(-1, Math.min(1, (map[i] - 128) / 127)) * amountX * strength;
    const dy = Math.max(-1, Math.min(1, (map[i + 1] - 128) / 127)) * amountY * strength;
    const sx = x - dx, sy = y - dy, x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0;
    let alpha = 0, red = 0, green = 0, blue = 0;
    for (let oy = 0; oy <= 1; oy++) for (let ox = 0; ox <= 1; ox++) {
      const px = x0 + ox, py = y0 + oy;
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const index = (py * width + px) * 4;
      const weight = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy) * source[index + 3] / 255;
      alpha += weight;
      red += source[index] * weight; green += source[index + 1] * weight; blue += source[index + 2] * weight;
    }
    if (alpha > 0) { out[i] = red / alpha; out[i + 1] = green / alpha; out[i + 2] = blue / alpha; }
    out[i + 3] = alpha * 255;
  }
  return out;
}
