import { NODE_MAP } from "./nodes";
import type { PropDef } from "./types";

export type ParamMeta = Pick<PropDef, "min" | "max" | "sliderMin" | "sliderMax" | "step" | "randomMin" | "randomMax" | "randomizable">;
export function getParamMeta(nodeType: string, propName: string): ParamMeta {
  const prop = NODE_MAP[nodeType]?.props.find((item) => item.type === "number" && item.name === propName);
  if (!prop) throw new Error(`Unknown numeric parameter: ${nodeType}.${propName}`);
  const { min, max, sliderMin, sliderMax, step, randomMin, randomMax, randomizable } = prop;
  return { min, max, sliderMin, sliderMax, step, randomMin, randomMax, randomizable };
}
export function sliderBounds(_nodeType: string, prop: PropDef): { min: number; max: number; step: number } {
  return { min: prop.sliderMin ?? prop.min ?? 0, max: prop.sliderMax ?? prop.max ?? 100, step: prop.step ?? 1 };
}
export function randomRange(_nodeType: string, prop: PropDef): { min: number; max: number; step: number } | null {
  if (prop.type !== "number" || prop.hidden || prop.randomizable === false) return null;
  const min = prop.randomMin ?? prop.sliderMin ?? prop.min ?? 0, max = prop.randomMax ?? prop.sliderMax ?? prop.max ?? 100;
  return max > min ? { min, max, step: prop.step ?? 1 } : null;
}
export function randomInRange(range: { min: number; max: number; step: number }, random: () => number, old?: unknown): number {
  const count = Math.floor((range.max - range.min) / range.step + 1e-9);
  let index = Math.max(0, Math.min(count, Math.floor(random() * (count + 1))));
  let value = Number((range.min + index * range.step).toFixed(8));
  if (value === old && count > 0) { index = (index + 1) % (count + 1); value = Number((range.min + index * range.step).toFixed(8)); }
  return value;
}
