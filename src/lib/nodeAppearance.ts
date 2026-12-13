import { NODE_MAP } from "./nodes";

export type NodeVisualFamily = "source2d" | "source3d" | "effect" | "data";

/** Visual groups reflect each node's role, including generators in the source library. */
export function nodeVisualFamily(type: string): NodeVisualFamily {
  if (["Sphere", "Cube", "Plane", "Pyramid"].includes(type)) return "source3d";
  if (type === "Text") return "source2d";
  if (["Noise", "Signal", "ISF Parser", "Field"].includes(type)) return "data";
  const family = NODE_MAP[type]?.family;
  if (family === "sources") return "source2d";
  if (family === "effects" || family === "tools") return "effect";
  return "data";
}
