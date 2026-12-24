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
  drag: number;
  turbulence: number;
  seed: number;
  /** null means an image is connected but not ready; undefined uses the point emitter. */
  image?: ParticleImage | null;
  imageWidth?: number;
}
export interface ParticleImage { width: number; height: number; data: Uint8ClampedArray; cumulative: Float64Array; total: number }
interface ParticleImageBirth { zBrightness: number; zRandom: number; color: string; alpha: number }
interface Particle { image?: ParticleImageBirth; x: number; y: number; vx: number; vy: number; age: number; lifetime: number; phaseX: number; phaseY: number; freqX: number; freqY: number }
export interface ParticleState { time: number; carry: number; nextId: number; particles: Particle[] }

const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const hash = (id: number, seed: number) => {
  const value = Math.sin(id * 127.1 + seed * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
/** Build an alpha-weighted distribution once per image, not once per frame or particle. */
export function particleImage(width: number, height: number, data: Uint8ClampedArray): ParticleImage {
  const cumulative = new Float64Array(width * height);
  let total = 0;
  for (let i = 0; i < cumulative.length; i++) { total += data[i * 4 + 3] / 255; cumulative[i] = total; }
  return { width, height, data, cumulative, total };
}
function imageBirth(image: ParticleImage, id: number, seed: number, width: number): { x: number; y: number; image: ParticleImageBirth } | null {
  if (!image.total) return null;
  const target = hash(id, seed + 67) * image.total;
  let lo = 0, hi = image.cumulative.length - 1;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (image.cumulative[mid] <= target) lo = mid + 1; else hi = mid; }
  const x = ((lo % image.width + hash(id, seed + 71)) / image.width - .5) * width;
  const y = (.5 - (Math.floor(lo / image.width) + hash(id, seed + 73)) / image.height) * width * image.height / image.width;
  const o = lo * 4, r = image.data[o], g = image.data[o + 1], b = image.data[o + 2];
  return { x, y, image: { zBrightness: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 - .5, zRandom: hash(id, seed + 79) - .5, color: `rgb(${r}, ${g}, ${b})`, alpha: image.data[o + 3] / 255 } };
}

/** Integrate a smooth, per-particle oscillating force plus exponential drag. */
function advanceParticle(p: Particle, dt: number, gravity: number, drag: number, turbulence: number): Particle {
  const k = drag < .0001 ? 0 : drag;
  const decay = k ? Math.exp(-k * dt) : 1;
  const i1 = k ? -Math.expm1(-k * dt) / k : dt;
  const i2 = k ? (dt - i1) / k : dt * dt / 2;
  const oscillation = (phase: number, frequency: number) => {
    if (!turbulence) return { velocity: 0, position: 0 };
    const start = frequency * p.age + phase, end = start + frequency * dt;
    const impulse = (Math.cos(start) - Math.cos(end)) / frequency;
    if (!k) return { velocity: impulse, position: dt * Math.cos(start) / frequency - (Math.sin(end) - Math.sin(start)) / (frequency * frequency) };
    const real = Math.cos(end) - decay * Math.cos(start), imag = Math.sin(end) - decay * Math.sin(start);
    const velocity = (k * imag - frequency * real) / (k * k + frequency * frequency);
    return { velocity, position: (impulse - velocity) / k };
  };
  const tx = oscillation(p.phaseX, p.freqX), ty = oscillation(p.phaseY, p.freqY);
  return { ...p,
    x: p.x + p.vx * i1 + turbulence * tx.position,
    y: p.y + p.vy * i1 + gravity * i2 + turbulence * ty.position,
    vx: p.vx * decay + turbulence * tx.velocity,
    vy: p.vy * decay + gravity * i1 + turbulence * ty.velocity,
    age: p.age + dt,
  };
}

/** 0% disables fading; 100% fades over the whole lifetime. */
export function particleAlpha(age: number, lifetime: number, fadeOut: number): number {
  const fraction = clamp(finite(fadeOut, 0), 0, 100) / 100;
  return fraction === 0 ? 1 : clamp((1 - age / lifetime) / fraction, 0, 1);
}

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
  const drag = clamp(finite(input.drag, 0), 0, 100) * .05, turbulence = clamp(finite(input.turbulence, 0), 0, 1000);
  const seed = Math.round(clamp(finite(input.seed, 0), 0, 9999));
  const particles = previous.particles.map((p) => advanceParticle(p, dt, gravity, drag, turbulence)).filter((p) => p.age < p.lifetime);
  const total = previous.carry + rate * dt;
  const births = Math.floor(total + 1e-9), carry = Math.max(0, total - births);
  // Keep only the newest potentially living births: work remains bounded even after a long frame.
  const first = Math.max(0, births - MAX_PARTICLES, Math.floor(births - rate * lifetime) - 1);
  for (let i = first; i < births; i++) {
    const age = Math.max(0, dt - (i + 1 - previous.carry) / rate);
    if (age >= lifetime) continue;
    const id = previous.nextId + i;
    const direction = (angle + (hash(id, seed) - .5) * spread) * Math.PI / 180;
    const birth = input.image ? imageBirth(input.image, id, seed, clamp(finite(input.imageWidth ?? 600, 600), 0, 4000)) : null;
    if (input.image !== undefined && !birth) continue;
    const particle: Particle = { x: x + (birth?.x ?? 0), y: y + (birth?.y ?? 0), image: birth?.image, vx: Math.cos(direction) * speed, vy: Math.sin(direction) * speed, age: 0, lifetime,
      phaseX: hash(id, seed + 11) * Math.PI * 2, phaseY: hash(id, seed + 23) * Math.PI * 2,
      freqX: 1.2 + hash(id, seed + 37) * 1.8, freqY: 1.2 + hash(id, seed + 53) * 1.8 };
    particles.push(advanceParticle(particle, age, gravity, drag, turbulence));
  }
  return { time: t, carry, nextId: previous.nextId + births, particles: particles.slice(-MAX_PARTICLES) };
}
