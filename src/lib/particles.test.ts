import { describe, expect, it } from "vitest";
import { advanceParticles, particleAlpha, particleImage, MAX_PARTICLES, type ParticleOptions, type ParticleState } from "./particles";

const opts: ParticleOptions = { x: 10, y: 20, rate: 10, lifetime: 3, speed: 100, angle: 90, spread: 0, gravity: -10, drag: 0, turbulence: 0, seed: 1 };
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
  it("slows velocity exponentially without changing the zero-drag trajectory", () => {
    const config = { ...opts, x: 0, y: 0, rate: 1, speed: 100, angle: 0, spread: 0, gravity: 0, drag: 40 };
    const born = advanceParticles(advanceParticles(undefined, 0, true, config), 1, true, config);
    const result = advanceParticles(born, 2, true, { ...config, rate: 0 });
    expect(result.particles[0].vx).toBeCloseTo(100 * Math.exp(-2), 7);
    expect(result.particles[0].x).toBeCloseTo(50 * (1 - Math.exp(-2)), 7);
    const none = advanceParticles(born, 2, true, { ...config, rate: 0, drag: 0 });
    expect(none.particles[0].x).toBeCloseTo(100);
  });
  it.each([0, 1, 20, 100])("keeps turbulent motion reproducible at different frame rates with drag %s", (drag) => {
    const config = { ...opts, rate: 5, lifetime: 5, spread: 90, drag, turbulence: 150 };
    const run = (fps: number) => { let state = advanceParticles(undefined, 0, true, config); for (let i = 1; i <= fps * 2; i++) state = advanceParticles(state, i / fps, true, config); return state; };
    const slow = run(10), fast = run(120);
    expect(slow.particles).toHaveLength(10); expect(fast.particles).toHaveLength(10);
    slow.particles.forEach((p, i) => {
      expect(p.x).toBeCloseTo(fast.particles[i].x, 5); expect(p.y).toBeCloseTo(fast.particles[i].y, 5);
      expect(p.vx).toBeCloseTo(fast.particles[i].vx, 5); expect(p.vy).toBeCloseTo(fast.particles[i].vy, 5);
    });
    const still = advanceParticles(advanceParticles(undefined, 0, true, config), 2, true, { ...config, turbulence: 0 });
    expect(slow.particles[0].x).not.toBeCloseTo(still.particles[0].x, 3);
  });
  it("fades only over the chosen final fraction of lifetime", () => {
    expect(particleAlpha(9, 10, 0)).toBe(1);
    expect(particleAlpha(5, 10, 25)).toBe(1);
    expect(particleAlpha(8.75, 10, 25)).toBeCloseTo(.5);
    expect(particleAlpha(10, 10, 25)).toBe(0);
    expect(particleAlpha(5, 10, 100)).toBeCloseTo(.5);
  });
  it("samples image colors and positions deterministically, excluding transparent pixels", () => {
    const image = particleImage(3, 1, new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 0, 0, 0, 255, 255]));
    const config = { ...opts, x: 0, y: 0, speed: 0, gravity: 0, rate: 100, lifetime: 5, image, imageWidth: 300 };
    const run = (fps: number) => { let state = advanceParticles(undefined, 0, true, config); for (let i = 1; i <= fps; i++) state = advanceParticles(state, i / fps, true, config); return state; };
    const a = run(10), b = run(100);
    expect(a.particles).toHaveLength(100);
    expect(a.particles.map(p => [p.x, p.y, p.image])).toEqual(b.particles.map(p => [p.x, p.y, p.image]));
    expect(new Set(a.particles.map(p => p.image?.color))).toEqual(new Set(["rgb(255, 0, 0)", "rgb(0, 0, 255)"]));
    expect(a.particles.every(p => p.x < -50 || p.x > 50)).toBe(true);
    expect(a.particles.every(p => Math.abs(p.y) <= 50 && p.image?.alpha === 1)).toBe(true);
    expect(advanceParticles(advanceParticles(undefined, 0, true, { ...config, image: null }), 1, true, { ...config, image: null }).particles).toHaveLength(0);
    const transparent = particleImage(1, 1, new Uint8ClampedArray([255, 255, 255, 0]));
    expect(advanceParticles(advanceParticles(undefined, 0, true, { ...config, image: transparent }), 1, true, { ...config, image: transparent }).particles).toHaveLength(0);
  });
  it("clamps unsafe input, bounds work and count, and handles long discontinuities", () => {
    const extreme = { ...opts, rate: 1e10, lifetime: 1e10, speed: 1e10, gravity: -1e10 };
    const state = advanceParticles(start(), 50, true, extreme);
    expect(state.particles.length).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(state.particles.every((p) => [p.x, p.y, p.vx, p.vy, p.age].every(Number.isFinite))).toBe(true);
    expect(advanceParticles(state, 200, true, extreme).particles).toHaveLength(0);
  });
});
