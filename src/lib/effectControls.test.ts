import { describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps, NODE_MAP } from "./nodes";
import type { Graph } from "./types";

const graph = (effect: string): Graph => ({
  nodes: [
    { id: "source", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") },
    { id: "effect", type: effect, shape: "circle", x: 0, y: 0, props: defaultProps(effect) },
  ],
  connections: [{ id: "wire", from: "source", to: "effect", property: "input" }],
});

describe("effect controls", () => {
  it("retains the source as input to the ISF placeholder", () => {
    const fig = new GraphEvaluator().evaluate(graph("ISF Effect"), { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true })[0];
    expect(fig).toMatchObject({ kind: "effect", effect: "ISF Effect", child: { id: "source" } });
    expect(NODE_MAP["ISF Effect"].label).toContain("заглушка");
    expect(NODE_MAP["ISF Effect"].props.filter((p) => !p.hidden)).toHaveLength(0);
  });
  it("does not expose controls that cannot work in the raster pipeline", () => {
    expect(NODE_MAP.Blur.props.some((p) => p.name === "useScene")).toBe(false);
    expect(NODE_MAP.Chromatic.props.some((p) => p.name === "falloff")).toBe(false);
    expect(NODE_MAP["3D Rotate"].props.some((p) => p.name === "z" || p.name === "fov")).toBe(false);
  });
});
