import { describe, expect, it } from "vitest";
import { nodeVisualFamily } from "./nodeAppearance";
import { NODE_DEFS } from "./nodes";

describe("node visual families", () => {
  it.each([
    ["source2d", ["Circle", "Square", "Triangle", "Polygon", "Line", "Image", "Video", "Text", "Type", "Grid", "Bouncing"]],
    ["source3d", ["Sphere", "Cube", "Plane", "Pyramid"]],
    ["effect", ["Blur", "Chromatic", "Bloom", "Trail", "Mask", "Blend", "Displace", "Retro", "Post", "Geometry Transform", "Instancing"]],
    ["data", ["Noise", "Signal", "Wave", "Counter", "Number", "Remap", "Multiply", "MIDI CC", "OSC", "OSC Hub", "Audio", "Audio Analysis", "Mouse", "Color", "Color Adjust", "ISF Parser", "Field"]],
  ])("classifies %s nodes", (family, types) => {
    for (const type of types as string[]) expect(nodeVisualFamily(type), type).toBe(family);
  });
  it("classifies the entire current library", () => {
    for (const def of NODE_DEFS) expect(["source2d", "source3d", "effect", "data"]).toContain(nodeVisualFamily(def.type));
  });
});
