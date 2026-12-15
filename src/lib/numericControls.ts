import type { PropDef } from "./types";

export function numericResetValue(prop: PropDef): number {
  return (prop.min ?? -Infinity) <= 0 && (prop.max ?? Infinity) >= 0 ? 0 : Number(prop.default);
}

/** A small, mouse-friendly zero detent; typed and connected values remain exact. */
export function snapSliderZero(value: number, prop: PropDef, bounds?: { min: number; max: number }): number {
  const min = bounds?.min ?? prop.sliderMin ?? prop.min ?? 0, max = bounds?.max ?? prop.sliderMax ?? prop.max ?? 100;
  if (!(min < 0 && max > 0)) return value;
  const radius = Math.max(prop.step ?? 1, Math.min(10, (max - min) * 0.015));
  return Math.abs(value) <= radius ? 0 : value;
}
