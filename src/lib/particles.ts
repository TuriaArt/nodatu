/** A bounded, CPU-based 2D emitter. Positions are in frame pixels, Y points up. */
export const MAX_PARTICLES = 2000;

export interface ParticleOptions {
  x: number;
  y: number;
  rate: number;
  lifetime: number;
  speed: number;
  angle: number;
  spread: number;
  gravity: number;
  seed: number;
}
interface Particle { x: number; y: number; vx: number; vy: number; age: number; lifetime: number }
export interface ParticleState { time: number; carry: number; nextId: number; particles: Particle[] }

const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const hash = (id: number, seed: number) => {
  const value = Math.sin(id * 127.1 + seed * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
const advanceParticle = (p: Particle, dt: number, gravity: number): Particle => ({
  ...p, x: p.x + p.vx * dt, y: p.y + p.vy * dt + gravity * dt * dt / 2,
  vy: p.vy + gravity * dt, age: p.age + dt,
});

/** Birth attributes are sampled at birth; gravity acts on all existing particles. */
export function advanceParticles(previous: ParticleState | undefined, time: number, playing: boolean, input: ParticleOptions): ParticleState {
  const t = finite(time, 0);
  if (!previous || t < previous.time || t - previous.time > 60) return { time: t, carry: 0, nextId: 0, particles: [] };
  const dt = playing ? t - previous.time : 0;
  if (dt <= 0) return previous.time === t ? previous : { ...previous, time: t };
  const x = clamp(finite(input.x, 0), -4000, 4000), y = clamp(finite(input.y, 0), -4000, 4000);
  const rate = clamp(finite(input.rate, 0), 0, 1000), lifetime = clamp(finite(input.lifetime, 3), .1, 20);
  const speed = clamp(finite(input.speed, 0), 0, 2000), angle = clamp(finite(input.angle, 90), -360, 360);
  const spread = clamp(finite(input.spread, 0), 0, 360), gravity = clamp(finite(input.gravity, 0), -2000, 2000);
  const seed = Math.round(clamp(finite(input.seed, 0), 0, 9999));
  const particles = previous.particles.map((p) => advanceParticle(p, dt, gravity)).filter((p) => p.age < p.lifetime);
  const total = previous.carry + rate * dt;
  const births = Math.floor(total + 1e-9), carry = Math.max(0, total - births);
  // Keep only the newest potentially living births: work remains bounded even after a long frame.
  const first = Math.max(0, births - MAX_PARTICLES, Math.floor(births - rate * lifetime) - 1);
  for (let i = first; i < births; i++) {
    const age = Math.max(0, dt - (i + 1 - previous.carry) / rate);
    if (age >= lifetime) continue;
    const id = previous.nextId + i;
    const direction = (angle + (hash(id, seed) - .5) * spread) * Math.PI / 180;
    particles.push(advanceParticle({ x, y, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed, age: 0, lifetime }, age, gravity));
  }
  return { time: t, carry, nextId: previous.nextId + births, particles: particles.slice(-MAX_PARTICLES) };
}
