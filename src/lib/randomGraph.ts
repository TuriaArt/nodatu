import { compatibleProps, NODE_MAP } from "./nodes";
import { randomInRange, randomRange } from "./paramRegistry";
import type { Connection, Graph, GraphNode } from "./types";

export const RANDOM_SOURCES = ["Circle", "Square", "Triangle", "Polygon", "Grid", "Sphere", "Signal", "Noise", "Line", "Cube"] as const;
export const RANDOM_EFFECTS = ["Bloom", "Trail", "Chromatic", "Blur", "Kaleido", "3D Rotate", "Retro"] as const;

type MakeNode = (type: string, x: number, y: number) => GraphNode;

/** Modulation affects only visible dimensions or pattern, never position or rotation. */
const ANIMATION: Record<typeof RANDOM_SOURCES[number], string> = {
  Circle: "radius", Square: "side", Triangle: "side", Polygon: "radius", Grid: "spacing",
  Sphere: "size", Signal: "amplitude", Noise: "width", Line: "length", Cube: "size",
};

export function randomGraph(makeNode: MakeNode, random: () => number = Math.random): Graph {
  const pick = <T,>(items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  const sourceType = pick(RANDOM_SOURCES);
  const effectType = pick(RANDOM_EFFECTS);
  const property = ANIMATION[sourceType];
  const sourceProp = NODE_MAP[sourceType].props.find((item) => item.name === property)!;
  const zone = randomRange(sourceType, sourceProp)!;
  const span = zone.max - zone.min;
  const center = Math.round((zone.min + zone.max) / 2 + (random() - .5) * span * .25);
  const waveAmplitude = randomRange("Wave", NODE_MAP.Wave.props.find((item) => item.name === "amplitude")!)!;
  const amplitude = Math.max(waveAmplitude.min, Math.min(waveAmplitude.max, Math.floor(Math.min(center - zone.min, zone.max - center) * (.35 + random() * .25))));
  const sample = (type: string, name: string) => {
    const prop = NODE_MAP[type].props.find((item) => item.name === name)!;
    const range = randomRange(type, prop);
    return range ? randomInRange(range, random) : Number(prop.default);
  };

  const wave = makeNode("Wave", 90, 300);
  wave.props.frequency = sample("Wave", "frequency");
  wave.props.offset = center;
  wave.props.amplitude = amplitude;

  const color = makeNode("Color", 90, 470);
  color.fill = "orange";
  color.icon = "dot";
  color.props.hue = sample("Color", "hue");

  const source = makeNode(sourceType, 260, 250);
  source.fill = "green";
  // Canvas coordinates are source properties; node.x/y above are editor layout.
  for (const name of ["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation"]) {
    if (NODE_MAP[sourceType].props.some((prop) => prop.name === name)) source.props[name] = 0;
  }
  source.props[property] = center;
  const variation: Partial<Record<typeof RANDOM_SOURCES[number], string[]>> = {
    Circle: ["sides"], Polygon: ["sides"], Square: ["corner"], Grid: ["columns", "rows"], Sphere: ["detail"],
    Noise: ["height", "period", "seed", "speed"], Signal: ["speed"],
  };
  for (const name of variation[sourceType] ?? []) source.props[name] = sample(sourceType, name);

  const effect = makeNode(effectType, 470, 320);
  // Downsampling a two-pixel line can erase it completely.
  if (effectType === "Retro" && sourceType === "Line") effect.props.pixels = 1;
  const post = makeNode("Post", 640, 420);
  const connections: Connection[] = [];
  const addWire = (from: GraphNode, to: GraphNode, property?: string, accent?: Connection["accent"]) => {
    const occupied = new Set(connections.filter((connection) => connection.to === to.id).map((connection) => connection.property));
    const prop = compatibleProps(from.type, to.type).find((item) => !occupied.has(item.name) && (!property || item.name === property));
    if (prop) connections.push({ id: `c-${from.id}-${to.id}-${prop.name}`, from: from.id, to: to.id, property: prop.name, accent });
  };
  addWire(wave, source, property);
  addWire(color, source);
  addWire(source, effect, "input", "scene");
  addWire(effect, post, "input", "scene");
  return { nodes: [wave, color, source, effect, post], connections };
}
