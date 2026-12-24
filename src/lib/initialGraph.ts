import type { Connection, Graph, GraphNode, RenderSettings } from "./types";
import { DEFAULT_RENDER_SETTINGS } from "./renderSettings";
import { defaultProps } from "./nodes";

const node = (partial: Partial<GraphNode> & Pick<GraphNode, "id" | "type" | "x" | "y">): GraphNode => {
  const props = defaultProps(partial.type);
  return {
    shape: "circle",
    fill: "none",
    ...partial,
    props: { ...props, ...(partial.props ?? {}) },
  };
};

/**
 * "Lens Trails" — a demo patch built entirely from real nodes:
 * a wireframe Sphere drives the instancing of glowing Circles, one Counter spins
 * the sphere while a second slowly cycles the Color hue, Wave breathes the
 * radius, Bloom softens the dots and Post feeds the frame back into itself to
 * grow trails.
 */
export const INITIAL_NODES: GraphNode[] = [
  node({ id: "n-counter", type: "Counter", x: 92, y: 250, size: 56, icon: "counter", props: { speed: 9, increment: 1, offset: 0 } }),
  node({ id: "n-color", type: "Color", x: 92, y: 372, size: 56, fill: "orange", icon: "dot", props: { hue: 205 } }),
  node({ id: "n-counter-hue", type: "Counter", x: 92, y: 486, size: 56, icon: "counter", props: { speed: 0.6, increment: 1, offset: 130 } }),
  node({ id: "n-wave", type: "Wave", x: 92, y: 596, size: 56, icon: "wave", props: { frequency: 0.25, amplitude: 2.5, offset: 6 } }),
  node({ id: "n-mouse", type: "Mouse", x: 92, y: 700, size: 56, icon: "cursor" }),
  node({
    id: "n-sphere",
    type: "Sphere",
    x: 300,
    y: 300,
    size: 56,
    fill: "green",
    icon: "sphere",
    props: { size: 210, detail: 6, rotX: 0, opacity: 22, color: "#a3f0b0", strokeWidth: 1 },
  }),
  node({ id: "n-circle", type: "Circle", x: 490, y: 420, size: 56, fill: "green", icon: "dot", props: { radius: 6, color: "#a3f0b0" } }),
  node({ id: "n-bloom", type: "Bloom", x: 656, y: 508, size: 56, icon: "bloom", props: { radius: 40, intensity: 70, sensitivity: 30 } }),
  node({
    id: "n-post",
    type: "Post",
    x: 824,
    y: 566,
    size: 56,
    shape: "hex",
    icon: "post",
    props: { blendMode: "screen", opacity: 55, scale: 101.5, gain: 100 },
  }),
];

export const INITIAL_CONNECTIONS: Connection[] = [
  { id: "c-counter-rot", from: "n-counter", to: "n-sphere", property: "rotY", accent: "data" },
  { id: "c-counter-hue", from: "n-counter-hue", to: "n-color", property: "hue", accent: "data" },
  { id: "c-wave-radius", from: "n-wave", to: "n-circle", property: "radius", accent: "data" },
  { id: "c-color-fill", from: "n-color", to: "n-circle", property: "color", accent: "data" },
  { id: "c-mouse-origin", from: "n-mouse", to: "n-sphere", property: "origin", accent: "post" },
  { id: "c-sphere-instance", from: "n-sphere", to: "n-circle", property: "instance", accent: "scene" },
  { id: "c-circle-bloom", from: "n-circle", to: "n-bloom", property: "input", accent: "scene" },
  { id: "c-bloom-post", from: "n-bloom", to: "n-post", property: "input", accent: "scene" },
];

export const INITIAL_GRAPH: Graph = {
  nodes: INITIAL_NODES,
  connections: INITIAL_CONNECTIONS,
};

export const DEFAULT_RENDER: RenderSettings = DEFAULT_RENDER_SETTINGS;

export interface Template {
  id: string;
  name: string;
  author: string;
  meta: string;
  settings: RenderSettings;
  tint: string;
}

export const TEMPLATES: Template[] = [
  {
    id: "lens-trails",
    name: "Lens Trails",
    author: "NodaTU Studio",
    meta: "9 узлов · 2 выходные цепочки",
    settings: DEFAULT_RENDER,
    tint: "from-[#261436] via-[#0d1f17] to-[#070a09]",
  },
  {
    id: "magnetic-bloom",
    name: "Magnetic Bloom",
    author: "studio.noir",
    meta: "slow feedback patch",
    settings: { ...DEFAULT_RENDER, speed: 1.6 },
    tint: "from-[#0b2a1c] via-[#24123a] to-[#05080a]",
  },
  {
    id: "slow-orbit",
    name: "Slow Orbit",
    author: "rheality",
    meta: "half-speed drift",
    settings: { ...DEFAULT_RENDER, speed: 0.5 },
    tint: "from-[#2a1140] via-[#101a2e] to-[#070809]",
  },
  {
    id: "signal-garden",
    name: "Signal Garden",
    author: "mira.wav",
    meta: "transparent overlay export",
    settings: { ...DEFAULT_RENDER, speed: 1.1, transparency: true },
    tint: "from-[#1a2c10] via-[#122a28] to-[#060a08]",
  },
];
