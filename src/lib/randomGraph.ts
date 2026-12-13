import { compatibleProps, NODE_MAP } from "./nodes";
import type { Connection, Graph, GraphNode } from "./types";

export const RANDOM_SOURCES = ["Circle", "Square", "Triangle", "Polygon", "Grid", "Sphere", "Signal", "Noise", "Line", "Cube"] as const;
export const RANDOM_EFFECTS = ["Bloom", "Trail", "Chromatic", "Blur", "Kaleido", "3D Rotate", "Retro"] as const;

type MakeNode = (type: string, x: number, y: number) => GraphNode;

/** Modulation affects only visible dimensions or pattern, never position or rotation. */
const ANIMATION: Record<typeof RANDOM_SOURCES[number], { property: string; center: number; amplitude: number }> = {
  Circle: { property: "radius", center: 125, amplitude: 35 },
  Square: { property: "side", center: 220, amplitude: 45 },
  Triangle: { property: "side", center: 220, amplitude: 45 },
  Polygon: { property: "radius", center: 130, amplitude: 35 },
  Grid: { property: "spacing", center: 60, amplitude: 15 },
  Sphere: { property: "size", center: 160, amplitude: 30 },
  Signal: { property: "frequency", center: 2.5, amplitude: 0.7 },
  Noise: { property: "width", center: 300, amplitude: 60 },
  Line: { property: "length", center: 260, amplitude: 60 },
  Cube: { property: "size", center: 160, amplitude: 30 },
};

export function randomGraph(makeNode: MakeNode, random: () => number = Math.random): Graph {
  const pick = <T,>(items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(random() * items.length))];
  const sourceType = pick(RANDOM_SOURCES);
  const effectType = pick(RANDOM_EFFECTS);
  const animation = ANIMATION[sourceType];

  const wave = makeNode("Wave", 90, 300);
  wave.props.frequency = 0.2 + random() * 1.2;
  wave.props.offset = animation.center * (0.9 + random() * 0.2);
  wave.props.amplitude = animation.amplitude * (0.7 + random() * 0.3);

  const color = makeNode("Color", 90, 470);
  color.fill = "orange";
  color.icon = "dot";
  color.props.hue = Math.floor(random() * 360);

  const source = makeNode(sourceType, 260, 250);
  source.fill = "green";
  // Canvas coordinates are source properties; node.x/y above are editor layout.
  for (const name of ["x", "y", "z", "rot", "rotX", "rotY", "rotZ", "rotation"]) {
    if (NODE_MAP[sourceType].props.some((prop) => prop.name === name)) source.props[name] = 0;
  }
  source.props[animation.property] = animation.center;
  if (sourceType === "Circle") source.props.sides = 24 + Math.floor(random() * 73);
  if (sourceType === "Polygon") source.props.sides = 3 + Math.floor(random() * 7);
  if (sourceType === "Square") source.props.corner = Math.floor(random() * 60);
  if (sourceType === "Grid") {
    source.props.columns = 4 + Math.floor(random() * 5);
    source.props.rows = 4 + Math.floor(random() * 5);
  }
  if (sourceType === "Sphere") source.props.detail = 4 + Math.floor(random() * 7);
  if (sourceType === "Noise") {
    source.props.height = 180 + Math.floor(random() * 81);
    source.props.period = 60 + Math.floor(random() * 81);
    source.props.seed = Math.floor(random() * 10000);
    source.props.speed = -0.8 + random() * 1.6;
  }
  if (sourceType === "Signal") source.props.speed = 0.5 + random() * 2.5;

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
  addWire(wave, source, animation.property);
  addWire(color, source);
  addWire(source, effect, "input", "scene");
  addWire(effect, post, "input", "scene");
  return { nodes: [wave, color, source, effect, post], connections };
}
