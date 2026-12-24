export function remapValue(input: number, inMin: number, inMax: number, outMin: number, outMax: number, curve: number, invert: boolean, clamp: boolean): number {
  if (inMin === inMax) return invert ? outMax : outMin;
  let t = (input - inMin) / (inMax - inMin);
  if (clamp) t = Math.max(0, Math.min(1, t));
  t = t < 0 ? -Math.pow(-t, curve) : Math.pow(t, curve);
  if (invert) t = 1 - t;
  return outMin + t * (outMax - outMin);
}
