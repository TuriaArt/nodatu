import type { RenderSettings } from "./types";

export const FRAME_RATIOS = ["16:9", "4:3", "1:1", "3:4", "9:16"] as const;
export const FRAME_RESOLUTIONS = [540, 720, 1080] as const;
export const DISPLAY_MODES = ["fit", "fill", "center"] as const;
export type FrameRatio = typeof FRAME_RATIOS[number];
export type FrameResolution = typeof FRAME_RESOLUTIONS[number];
export type DisplayMode = typeof DISPLAY_MODES[number];
export const DEFAULT_RENDER_SETTINGS: RenderSettings = { speed: 1, transparency: false, aspectRatio: "16:9", resolution: 720, displayMode: "fit" };

export function normalizeRenderSettings(settings: Partial<RenderSettings> | undefined): RenderSettings {
  return {
    speed: typeof settings?.speed === "number" && Number.isFinite(settings.speed) ? Math.max(0, Math.min(3, settings.speed)) : 1,
    transparency: Boolean(settings?.transparency),
    aspectRatio: FRAME_RATIOS.includes(settings?.aspectRatio as FrameRatio) ? settings!.aspectRatio! : "16:9",
    resolution: FRAME_RESOLUTIONS.includes(settings?.resolution as FrameResolution) ? settings!.resolution! : 720,
    displayMode: DISPLAY_MODES.includes(settings?.displayMode as DisplayMode) ? settings!.displayMode! : "fit",
  };
}

/** Resolution denotes the shorter edge. All listed ratios produce even video dimensions. */
export function frameSize(aspect: FrameRatio, resolution: FrameResolution): { width: number; height: number } {
  const [w, h] = aspect.split(":").map(Number);
  const factor = resolution / Math.min(w, h);
  return { width: Math.round(w * factor / 2) * 2, height: Math.round(h * factor / 2) * 2 };
}

/** Closest rectangle of the selected ratio, then fit it inside available bounds. */
export function normalizedPreviewSize(width: number, height: number, aspect: FrameRatio, maxWidth: number, maxHeight: number) {
  const [w, h] = aspect.split(":").map(Number);
  const ratio = w / h;
  const idealHeight = (ratio * width + height) / (ratio * ratio + 1);
  const resultHeight = Math.max(1, Math.min(idealHeight, maxHeight, maxWidth / ratio));
  return { w: Math.round(resultHeight * ratio), h: Math.round(resultHeight) };
}
