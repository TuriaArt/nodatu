export type ImageFitMode = "fit" | "stretch" | "cover" | "custom";

/** Image and destination rectangles, centered in scene coordinates. */
export function imagePlacement(mode: ImageFitMode, naturalWidth: number, naturalHeight: number, frameWidth: number, frameHeight: number, customWidth: number, customHeight: number) {
  const nw = Math.max(1, naturalWidth), nh = Math.max(1, naturalHeight);
  const fw = Math.max(0, frameWidth), fh = Math.max(0, frameHeight);
  let sx = 0, sy = 0, sw = nw, sh = nh, dw = fw, dh = fh;
  if (mode === "fit") {
    const scale = Math.min(fw / nw, fh / nh);
    dw = nw * scale; dh = nh * scale;
  } else if (mode === "cover" && fw > 0 && fh > 0) {
    const scale = Math.max(fw / nw, fh / nh);
    sw = fw / scale; sh = fh / scale;
    sx = (nw - sw) / 2; sy = (nh - sh) / 2;
  } else if (mode === "custom") {
    dw = Math.max(0, customWidth); dh = Math.max(0, customHeight);
  }
  return { sx, sy, sw, sh, dx: -dw / 2, dy: -dh / 2, dw, dh };
}
