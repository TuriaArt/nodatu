export interface PreviewFrame { x: number; y: number; w: number; h: number }

export function validPreviewFrame(value: unknown): value is PreviewFrame {
  if (!value || typeof value !== "object") return false;
  const frame = value as Record<string, unknown>;
  return [frame.x, frame.y, frame.w, frame.h].every((v) => typeof v === "number" && Number.isFinite(v)) && Number(frame.w) > 0 && Number(frame.h) > 0;
}

/** Keep a saved frame accessible after the viewport changes. */
export function previewFrame(viewportWidth: number, viewportHeight: number, saved: PreviewFrame | null): PreviewFrame {
  const margin = 8;
  const top = Math.min(64, Math.max(margin, viewportHeight - margin - 1));
  const maxW = Math.max(1, viewportWidth - 2 * margin);
  const maxH = Math.max(1, viewportHeight - top - margin);
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
  if (!saved) {
    const scale = Math.min(1, maxW / 400, maxH / 300);
    const w = Math.round(400 * scale), h = Math.round(300 * scale);
    return { x: Math.max(margin, viewportWidth - w - 16), y: Math.max(top, viewportHeight - h - 16), w, h };
  }
  const w = clamp(saved.w, Math.min(320, maxW), maxW);
  const h = clamp(saved.h, Math.min(200, maxH), maxH);
  return { x: clamp(saved.x, margin, Math.max(margin, viewportWidth - w - margin)), y: clamp(saved.y, top, Math.max(top, viewportHeight - h - margin)), w, h };
}
