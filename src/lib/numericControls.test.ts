import { describe, expect, it } from "vitest";
import { numericResetValue, snapSliderZero } from "./numericControls";
import type { PropDef } from "./types";

const number = (min: number, max: number, value: number, step = 1): PropDef => ({ name: "n", type: "number", min, max, default: value, step });
describe("mouse numeric controls", () => {
  it("resets to zero only when zero lies within the range", () => {
    expect(numericResetValue(number(-10, 10, 0.4, 0.1))).toBe(0);
    expect(numericResetValue(number(0, 100, 100))).toBe(0);
    expect(numericResetValue(number(10, 170, 60))).toBe(60);
    expect(numericResetValue(number(-100, -1, -20))).toBe(-20);
  });
  it("uses slider bounds rather than hard bounds for zero snapping", () => {
    const prop = number(-4000, 4000, 0);
    expect(snapSliderZero(10, prop, { min: -640, max: 640 })).toBe(0);
    expect(snapSliderZero(11, prop, { min: -640, max: 640 })).toBe(11);
  });
  it("snaps a small symmetric zone around zero without changing larger positions", () => {
    const prop = number(-10, 10, 0.4, 0.1);
    expect(snapSliderZero(-0.2, prop)).toBe(0);
    expect(snapSliderZero(0.2, prop)).toBe(0);
    expect(snapSliderZero(1, prop)).toBe(1);
    expect(snapSliderZero(1, number(0, 100, 1))).toBe(1);
  });
});
