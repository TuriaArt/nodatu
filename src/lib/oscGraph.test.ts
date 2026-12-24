// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { nodeBox } from "../components/GraphEditor";
import { defaultProps } from "./nodes";
import { formatOscChannels, isNumericOscEntry, parseOscChannels, resolveOscChannelLabel } from "./oscChannels";
import { readGraph } from "./projectImport";
import { autoStartOscIfEnabled, clearOscActivity, getOscText, isOscEntryActive, oscStore, readOscValue, sendTestOsc, setOscAutoStart } from "./stores";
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
    clearOscActivity();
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

  it("parses, formats, filters, and labels Bitwig OSC Hub channels with live names", () => {
    expect(parseOscChannels("macro/1, /tempo\n/macro/1\n  ")).toEqual(["/macro/1", "/tempo"]);
    expect(formatOscChannels(["macro/1", "/tempo", "/macro/1"])).toBe("/macro/1\n/tempo");

    oscStore.entries.set("/macro/1/name", {
      address: "/macro/1/name",
      value: 0,
      values: [],
      text: "Mod",
      updatedMs: 1,
      count: 1,
    });
    oscStore.entries.set("/track/1/name", {
      address: "/track/1/name",
      value: 0,
      values: [],
      text: "Inst 1",
      updatedMs: 1,
      count: 1,
    });
    oscStore.entries.set("/macro/1", {
      address: "/macro/1",
      value: 0.45,
      values: [0.45],
      text: null,
      updatedMs: 1,
      count: 1,
    });

    expect(isNumericOscEntry(oscStore.entries.get("/macro/1/name")!)).toBe(false);
    expect(isNumericOscEntry(oscStore.entries.get("/macro/1")!)).toBe(true);
    expect(resolveOscChannelLabel("/macro/1", oscStore.entries)).toBe("Mod");
    expect(resolveOscChannelLabel("/macro/2", oscStore.entries)).toBe("Макрос 2");
    expect(resolveOscChannelLabel("/track/1/vu", oscStore.entries)).toBe("Inst 1 · VU");
    expect(resolveOscChannelLabel("/beat/phase", oscStore.entries)).toBe("Пульс");
    expect(resolveOscChannelLabel("/custom/lfo", oscStore.entries)).toBe("custom/lfo");
    expect(getOscText("/macro/1/name")).toBe("Mod");
  });

  it("tracks OSC entry activity across changes", async () => {
    await sendTestOsc("/macro/1", 0.2);
    expect(isOscEntryActive("/macro/1")).toBe(false);
    await sendTestOsc("/macro/1", 0.7);
    expect(isOscEntryActive("/macro/1")).toBe(true);
  });

  it("evaluates multiple independent OSC Hub channels and scales card height dynamically", () => {
    oscStore.entries.set("/macro/1", {
      address: "/macro/1",
      value: 0.5,
      values: [0.5],
      text: null,
      updatedMs: 1,
      count: 1,
    });
    oscStore.entries.set("/tempo", {
      address: "/tempo",
      value: 128,
      values: [128],
      text: null,
      updatedMs: 1,
      count: 1,
    });

    expect(nodeBox({ type: "OSC Hub", expanded: false, props: { channels: "" } }).h).toBe(84);
    expect(nodeBox({ type: "OSC Hub", expanded: false, props: { channels: "/a\n/b\n/c" } }).h).toBe(40 + 3 * 28 + 8);
    expect(nodeBox({ type: "OSC Hub", expanded: false, props: { channels: Array.from({ length: 10 }, (_, i) => `/p/${i}`).join("\n") } }).h).toBe(40 + 10 * 28 + 8);

    const g: Graph = {
      nodes: [
        node("hub", "OSC Hub", { channels: "/macro/1\n/tempo", smooth: 0 }),
        node("circle", "Circle"),
      ],
      connections: [
        { id: "w1", from: "hub", to: "circle", property: "radius", channel: "/macro/1" },
        { id: "w2", from: "hub", to: "circle", property: "x", channel: "/tempo" },
      ],
    };
    const fig = new GraphEvaluator().evaluate(g, frame)[0];
    if (fig?.kind !== "shape") throw new Error("Circle missing");
    expect(fig.size).toBe(0.5);
    expect(fig.x).toBe(128);

    const imported = readGraph(g, false);
    expect(imported.ok).toBe(true);
  });

  it("defaults autoStart to true, persists preference changes, and auto-starts safely", async () => {
    expect(oscStore.autoStart).toBe(true);
    setOscAutoStart(false);
    expect(oscStore.autoStart).toBe(false);
    expect(JSON.parse(localStorage.getItem("nodatu-osc-prefs-v1") ?? "{}")).toMatchObject({ autoStart: false });
    await expect(autoStartOscIfEnabled()).resolves.toBeUndefined();
    setOscAutoStart(true);
    expect(oscStore.autoStart).toBe(true);
    expect(JSON.parse(localStorage.getItem("nodatu-osc-prefs-v1") ?? "{}")).toMatchObject({ autoStart: true });
    await expect(autoStartOscIfEnabled()).resolves.toBeUndefined();
  });
});
