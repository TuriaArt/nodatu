import { describe, expect, it } from "vitest";
import { advanceParticles, MAX_PARTICLES, type ParticleOptions, type ParticleState } from "./particles";

const opts: ParticleOptions = { x: 10, y: 20, rate: 10, lifetime: 3, speed: 100, angle: 90, spread: 0, gravity: -10, seed: 1 };
const start = () => advanceParticles(undefined, 0, true, opts);
function simulate(fps: number, seconds: number): ParticleState {
  let state = start();
  for (let i = 1; i <= fps * seconds; i++) state = advanceParticles(state, i / fps, true, opts);
  return state;
}

describe("2D particle emitter", () => {
  it("emits at a rate independent of frame count and integrates velocity and gravity", () => {
    const slow = simulate(10, 2), fast = simulate(60, 2);
    expect(slow.particles).toHaveLength(20); expect(fast.particles).toHaveLength(20);
    expect(slow.nextId).toBe(fast.nextId);
    for (let i = 0; i < slow.particles.length; i++) {
      expect(slow.particles[i].x).toBeCloseTo(fast.particles[i].x, 6);
      expect(slow.particles[i].y).toBeCloseTo(fast.particles[i].y, 6);
      expect(slow.particles[i].age).toBeCloseTo(fast.particles[i].age, 6);
    }
    expect(fast.particles[0].y).toBeCloseTo(20 + 100 * 1.9 - 5 * 1.9 ** 2);
  });
  it("freezes when paused, resumes without a time jump, expires particles and resets on rewind", () => {
    let state = advanceParticles(start(), 1, true, opts);
    const paused = advanceParticles(state, 5, false, opts);
    expect(paused.particles).toEqual(state.particles);
    state = advanceParticles(paused, 5.1, true, { ...opts, rate: 0 });
    expect(state.particles[0].age).toBeCloseTo(paused.particles[0].age + .1);
    state = advanceParticles(state, 9, true, { ...opts, rate: 0 });
    expect(state.particles).toHaveLength(0);
    expect(advanceParticles(state, 0, true, opts).particles).toHaveLength(0);
  });
  it("samples the emitter position, speed and lifetime at birth, with reproducible spread", () => {
    const a = advanceParticles(start(), 1, true, { ...opts, spread: 180 });
    const b = advanceParticles(start(), 1, true, { ...opts, spread: 180 });
    expect(a).toEqual(b);
    expect(advanceParticles(start(), 1, true, { ...opts, spread: 180, seed: 2 }).particles).not.toEqual(a.particles);
    const stopped = advanceParticles(a, 1.1, true, { ...opts, x: 500, speed: 0, lifetime: .2, rate: 10, spread: 0, gravity: 0 });
    expect(stopped.particles[0].x).not.toBe(500);
    expect(stopped.particles.at(-1)).toMatchObject({ x: 500, vx: 0, vy: 0, lifetime: .2 });
  });
  it("clamps unsafe input, bounds work and count, and handles long discontinuities", () => {
    const extreme = { ...opts, rate: 1e10, lifetime: 1e10, speed: 1e10, gravity: -1e10 };
    const state = advanceParticles(start(), 50, true, extreme);
    expect(state.particles.length).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(state.particles.every((p) => [p.x, p.y, p.vx, p.vy, p.age].every(Number.isFinite))).toBe(true);
    expect(advanceParticles(state, 200, true, extreme).particles).toHaveLength(0);
  });
});
