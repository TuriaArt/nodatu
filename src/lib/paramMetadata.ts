import type { PropDef } from "./types";

type Override = Partial<Pick<PropDef, "min" | "max" | "step" | "sliderMin" | "sliderMax" | "randomMin" | "randomMax" | "randomizable">>;
const slider = (min: number, max: number): Override => ({ sliderMin: min, sliderMax: max });
const range = (sliderMin: number, sliderMax: number, randomMin: number, randomMax: number): Override => ({ sliderMin, sliderMax, randomMin, randomMax });
const overrides: Record<string, Record<string, Override>> = {
  Circle: { sides: range(3, 128, 24, 96) },
  Polygon: { sides: range(3, 32, 3, 10) },
  Square: { corner: range(0, 200, 0, 60) },
  Sphere: { detail: range(2, 16, 4, 10) },
  Wave: { frequency: range(.05, 4, .15, 1.8), amplitude: range(0, 400, 15, 160), offset: slider(-400, 400) },
  Counter: { increment: slider(-10, 10), speed: range(0, 5, .2, 4), offset: range(-360, 360, -180, 180) },
  Color: { hue: range(0, 360, 0, 360), saturation: range(0, 100, 55, 95), luminosity: range(0, 100, 45, 75) },
  Audio: { gain: slider(0, 4), attack: slider(0, 1), release: slider(0, 1.5), outMin: slider(-300, 500), outMax: slider(-300, 500) },
  OSC: {
    argIndex: { ...slider(0, 15), randomizable: false },
    inMin: { ...slider(-100, 100), randomizable: false },
    inMax: { ...slider(-100, 100), randomizable: false },
    outMin: { ...slider(-300, 500), randomizable: false },
    outMax: { ...slider(-300, 500), randomizable: false },
    smooth: slider(0, 1),
    fallback: { ...slider(0, 100), randomizable: false },
  },
  "OSC Hub": {
    smooth: slider(0, 1),
  },
  Remap: { input: slider(-360, 360), inMin: slider(-360, 360), inMax: slider(-360, 360), outMin: slider(-360, 360), outMax: slider(-360, 360), curve: slider(.25, 3), smoothing: slider(0, 1) },
  Multiply: { input: slider(-360, 360), multiplier: slider(-1000, 1000), offset: slider(-400, 400), smoothing: slider(0, 1) },
  Noise: { width: range(64, 1920, 160, 520), height: range(64, 1920, 160, 520), period: range(12, 300, 35, 180), harmonics: range(0, 8, 1, 5), roughness: range(0, 1, .25, .75), amplitude: range(0, 2, .5, 1.5), speed: range(-3, 3, -1.2, 1.2), seed: range(0, 9999, 0, 9999) },
  Signal: { frequency: range(0, 12, .8, 5), amplitude: range(0, 400, 60, 240), speed: range(-5, 5, .5, 3) },
  Type: { size: range(16, 300, 60, 180) },
  Bouncing: { radius: range(0, 500, 30, 140), speed: range(0, 10, .5, 8), squash: range(0, 100, 35, 90) },
  Image: { width: range(0, 1280, 240, 1000), height: range(0, 720, 160, 650) },
  Video: { width: range(0, 1280, 240, 1000) },
  Particles: { imageWidth: slider(0, 1200), imageDepth: slider(-800, 800), imageThickness: slider(0, 800), rate: range(0, 200, 20, 120), lifetime: range(.1, 10, 1, 5), speed: range(0, 400, 40, 200), spread: range(0, 360, 30, 180), gravity: range(-400, 400, -100, 0), drag: range(0, 100, 0, 50), turbulence: range(0, 400, 0, 160), fadeOut: range(0, 100, 0, 75), radius: range(0, 20, 2, 8), seed: range(0, 9999, 0, 9999) },
  Grid: { spacing: range(0, 500, 35, 110), columns: range(1, 16, 3, 10), rows: range(1, 16, 3, 10) },
  Blur: { amount: range(0, 40, 2, 18) }, Chromatic: { amount: range(0, 30, 2, 14) },
  Bloom: { radius: range(0, 80, 15, 55), intensity: range(0, 150, 35, 110) },
  Trail: { decay: range(0, 100, 70, 94), blur: range(0, 20, 0, 8) },
  Kaleido: { segments: range(2, 16, 3, 12), zoom: range(25, 200, 70, 140) },
  Retro: { pixels: range(1, 24, 2, 10), colors: range(2, 32, 6, 24), scanlines: range(0, 100, 0, 50) },
  Displace: { amountX: range(-100, 100, -40, 40), amountY: range(-100, 100, -40, 40) },
  "3D Rotate": { zoom: range(25, 200, 70, 140) }, Blend: { opacity: range(0, 100, 55, 100) },
  Post: { opacity: range(0, 100, 35, 85), scale: range(75, 125, 95, 110), gain: range(0, 150, 70, 120) },
  "Geometry Transform": { scale: range(0, 200, 60, 140) },
  Instancing: { count: range(1, 1000, 20, 250), scale: range(0, 200, 10, 80), variance: range(0, 100, 0, 50) },
  Field: { min: { ...slider(-360, 360), randomizable: false }, max: { ...slider(-360, 360), randomizable: false } },
  Number: { value: range(-1000, 1000, -100, 100) },
};
const protectedNames = new Set(["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation", "angle", "origin", "fov", "cc", "channel", "minFrequency", "maxFrequency"]);
const shapes = new Set(["Circle", "Square", "Triangle", "Polygon"]);
const solid3d = new Set(["Cube", "Pyramid", "Sphere"]);

/** Apply the audited schema to catalogue definitions once, before any UI or evaluator uses them. */
export function applyParamMetadata(type: string, prop: PropDef): PropDef {
  if (prop.type !== "number") return prop;
  let patch: Override = {};
  if (prop.name === "x" || prop.name === "y") patch = { min: -4000, max: 4000, ...slider(prop.name === "x" ? -640 : -360, prop.name === "x" ? 640 : 360) };
  if (prop.name === "z") patch = { min: -3000, max: 3000, ...slider(-600, 600) };
  if (prop.name === "fov") patch = { min: 10, max: 170, ...slider(25, 120) };
  if (shapes.has(type) && prop.name === "radius") patch = range(0, 500, 60, 220);
  if (shapes.has(type) && prop.name === "side") patch = range(0, 500, 120, 320);
  if (solid3d.has(type) && prop.name === "size") patch = range(0, 500, 110, 260);
  if (type === "Line" && prop.name === "length") patch = range(0, 1200, 140, 460);
  if (type === "Plane" && (prop.name === "width" || prop.name === "height")) patch = range(0, 1200, 200, 900);
  if ((solid3d.has(type) || type === "Plane") && prop.name === "strokeWidth") patch = range(0, 16, 1, 6);
  if (type === "Line" && prop.name === "strokeWidth") patch = range(0, 16, 1, 6);
  if (shapes.has(type) && prop.name === "strokeWidth") patch = range(0, 16, 0, 6);
  if (shapes.has(type) && prop.name === "fillOpacity") patch = range(0, 100, 55, 100);
  if (shapes.has(type) && prop.name === "strokeOpacity") patch = range(0, 100, 50, 100);
  if (prop.name === "opacity" && type !== "Post") patch = range(0, 100, 55, 100);
  patch = { ...patch, ...overrides[type]?.[prop.name] };
  const min = patch.min ?? prop.min ?? -1000, max = patch.max ?? prop.max ?? 1000;
  const sliderMin = patch.sliderMin ?? prop.sliderMin ?? min, sliderMax = patch.sliderMax ?? prop.sliderMax ?? max;
  const randomizable = !prop.hidden && !protectedNames.has(prop.name) && !(type === "Remap" && ["inMin", "inMax", "outMin", "outMax"].includes(prop.name)) && (patch.randomizable ?? prop.randomizable ?? true);
  return { ...prop, ...patch, min, max, step: patch.step ?? prop.step ?? 1, sliderMin, sliderMax, randomizable, ...(randomizable ? { randomMin: patch.randomMin ?? prop.randomMin ?? sliderMin, randomMax: patch.randomMax ?? prop.randomMax ?? sliderMax } : {}) };
}
