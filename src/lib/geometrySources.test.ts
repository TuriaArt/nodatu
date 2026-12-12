import { describe, expect, it } from "vitest";
import { GraphEvaluator, projectWire, wireGeometry } from "./engine";
import { defaultProps, NODE_MAP } from "./nodes";
import type { GraphNode } from "./types";

const figure = (type: string, props: Record<string, number> = {}) => {
  const node: GraphNode = { id: type, type, shape: "circle", x: 0, y: 0, props: { ...defaultProps(type), ...props } };
  const result = new GraphEvaluator().evaluate({ nodes: [node], connections: [] }, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true })[0];
  if (result.kind !== "wire") throw new Error("Expected wire geometry");
  return result;
};

describe("wire source geometry", () => {
  it("retains the twelve cube edges and makes Z affect perspective", () => {
    const cube = figure("Cube");
    expect(wireGeometry("cube", cube.detail).edges).toHaveLength(12);
    expect(projectWire(figure("Cube", { z: -500 }))).not.toEqual(projectWire(cube));
    expect(NODE_MAP.Cube.props.find((p) => p.name === "fov")).toMatchObject({ min: 10, max: 170 });
  });
  it("uses independent plane width and height, centered before rotation", () => {
    const base = figure("Plane", { width: 800, height: 300 });
    expect(projectWire(base)).not.toEqual(projectWire(figure("Plane", { width: 600, height: 300 })));
    expect(projectWire(base)).not.toEqual(projectWire(figure("Plane", { width: 800, height: 600 })));
    expect(wireGeometry("plane", 8).verts.every((v) => v[1] === 0)).toBe(true);
  });
  it("exposes bounded sphere FOV, circle divisions and just one square rotation", () => {
    expect(NODE_MAP.Sphere.props.find((p) => p.name === "fov")).toMatchObject({ min: 10, max: 170 });
    expect(NODE_MAP.Square.props.filter((p) => p.name === "rot" || p.name === "rotZ").map((p) => p.name)).toEqual(["rot"]);
    expect(NODE_MAP.Circle.props.find((p) => p.name === "sides")).toMatchObject({ min: 3, max: 128 });
  });
});
