import { describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps, NODE_MAP } from "./nodes";
import type { GraphNode } from "./types";

const evaluate = (type: string, props: Record<string, number | boolean> = {}) => {
  const node: GraphNode = { id: type, type, shape: "circle", x: 0, y: 0, props: { ...defaultProps(type), ...props } };
  return new GraphEvaluator().evaluate({ nodes: [node], connections: [] }, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true })[0];
};

describe("source controls", () => {
  it("exposes signal animation speed and squash under honest names", () => {
    expect(evaluate("Signal", { speed: -2 })).toMatchObject({ kind: "signal", speed: -2 });
    expect(NODE_MAP.Signal.props.find((p) => p.name === "speed")).toMatchObject({ min: -10, max: 10, default: 3 });
    expect(evaluate("Bouncing", { squash: 12 })).toMatchObject({ kind: "bouncing", bounce: 12 });
    expect(NODE_MAP.Bouncing.props.some((p) => p.name === "bounciness")).toBe(false);
  });
  it("labels unsupported ISF and removes nonfunctional parameters", () => {
    expect(NODE_MAP["ISF Parser"].label).toContain("заглушка");
    expect(NODE_MAP["ISF Parser"].props.map((p) => p.name)).toEqual(["zindex"]);
    expect(evaluate("ISF Parser")).toMatchObject({ kind: "placeholder", label: expect.stringContaining("заглушка") });
  });
  it("exposes a playback switch instead of an ineffective sound option", () => {
    expect(NODE_MAP.Video.props.find((p) => p.name === "play")).toMatchObject({ default: true });
    expect(NODE_MAP.Video.props.some((p) => p.name === "muted" || p.name === "autoplay")).toBe(false);
  });
});
