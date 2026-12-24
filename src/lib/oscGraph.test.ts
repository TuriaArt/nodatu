// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import { oscStore, readOscValue } from "./stores";
import type { Graph, GraphNode } from "./types";

const node = (id: string, type: string, props = {}): GraphNode => ({
  id,
  type,
  x: 0,
  y: 0,
  shape: "circle",
  props: { ...defaultProps(type), ...props },
});

const frame = { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true };

function evalRadius(oscProps: Record<string, unknown>, t = 0, evaluator = new GraphEvaluator()): number {
  const g: Graph = {
    nodes: [node("osc", "OSC", oscProps), node("circle", "Circle")],
    connections: [{ id: "w", from: "osc", to: "circle", property: "radius" }],
  };
  const figure = evaluator.evaluate(g, { ...frame, time: t })[0];
  if (figure?.kind !== "shape") throw new Error("Circle missing");
  return figure.size;
}

describe("OSC store and graph evaluation", () => {
  beforeEach(() => {
    oscStore.entries.clear();
    oscStore.totalMessages = 0;
  });

  it("normalizes OSC addresses and reads argIndex safely", () => {
    oscStore.entries.set("/track/1/volume", {
      address: "/track/1/volume",
      value: 0.4,
      values: [0.4, 0.85],
      text: null,
      updatedMs: 1,
      count: 1,
    });
    expect(readOscValue("track/1/volume", 0)).toBe(0.4);
    expect(readOscValue(" /track/1/volume ", 1)).toBe(0.85);
    expect(readOscValue("/track/1/volume", 2)).toBeNull();
    expect(readOscValue("/missing", 0)).toBeNull();
  });

  it("uses fallback when no OSC signal is present", () => {
    expect(evalRadius({ address: "/tempo", fallback: 42, smooth: 0 })).toBe(42);
  });

  it("remaps, clamps, and selects argIndex properly", () => {
    oscStore.entries.set("/fx", {
      address: "/fx",
      value: 1.5,
      values: [1.5, 0.25],
      text: null,
      updatedMs: 2,
      count: 1,
    });
    expect(evalRadius({ address: "/fx", inMin: 0, inMax: 1, outMin: 0, outMax: 100, clamp: false, smooth: 0 })).toBe(150);
    expect(evalRadius({ address: "/fx", inMin: 0, inMax: 1, outMin: 0, outMax: 100, clamp: true, smooth: 0 })).toBe(100);
    expect(evalRadius({ address: "/fx", argIndex: 1, inMin: 0, inMax: 1, outMin: 0, outMax: 200, smooth: 0 })).toBe(50);
  });

  it("smooths OSC changes across successive frames", () => {
    const evaluator = new GraphEvaluator();
    oscStore.entries.set("/tempo", {
      address: "/tempo",
      value: 0,
      values: [0],
      text: null,
      updatedMs: 1,
      count: 1,
    });
    expect(evalRadius({ address: "/tempo", smooth: 0.2 }, 0, evaluator)).toBe(0);
    oscStore.entries.set("/tempo", {
      address: "/tempo",
      value: 1,
      values: [1],
      text: null,
      updatedMs: 2,
      count: 2,
    });
    const mid = evalRadius({ address: "/tempo", smooth: 0.2 }, 0.05, evaluator);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(100);
    const later = evalRadius({ address: "/tempo", smooth: 0.2 }, 0.25, evaluator);
    expect(later).toBeGreaterThan(mid);
  });
});
