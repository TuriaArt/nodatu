// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { waveSample } from "./wave";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import { parseProjectImport, PROJECT_FILE_VERSION } from "./projectImport";
import type { Graph, GraphNode } from "./types";

const node = (id: string, type: string, props: Record<string, string | number | boolean>): GraphNode => ({ id, type, x: 0, y: 0, shape: "circle", props });
const frame = { time: 0.25, width: 100, height: 100, pointer: { x: 0, y: 0 }, playing: true };

describe("waveforms", () => {
  it("generates four periodic shapes with the same phase convention used by the preview", () => {
    expect(waveSample(Math.PI / 2, "sine")).toBeCloseTo(1);
    expect(waveSample(Math.PI / 2, "triangle")).toBeCloseTo(1);
    expect(waveSample(Math.PI, "triangle")).toBeCloseTo(0);
    expect(waveSample(0, "square")).toBe(1);
    expect(waveSample(Math.PI, "square")).toBe(-1);
    expect(waveSample(0, "sawtooth")).toBe(-1);
    expect(waveSample(Math.PI, "sawtooth")).toBe(0);
    expect(waveSample(-Math.PI, "sawtooth")).toBe(0);
    expect(waveSample(Math.PI / 2, "unknown")).toBeCloseTo(1);
  });
  it("evaluates selected and legacy waves through actual connections", () => {
    const wave = node("wave", "Wave", { frequency: 1, amplitude: 30, offset: 40, phase: 0 });
    const graph: Graph = { nodes: [wave, node("circle", "Circle", defaultProps("Circle"))], connections: [{ id: "c", from: "wave", to: "circle", property: "radius" }] };
    const evaluate = () => { const value = new GraphEvaluator().evaluate(graph, frame)[0]; if (value.kind !== "shape") throw Error("not a shape"); return value.size; };
    expect(evaluate()).toBeCloseTo(70); // old graphs default to sine
    wave.props.waveform = "sawtooth";
    expect(evaluate()).toBeCloseTo(25);
    wave.props.waveform = "square";
    expect(evaluate()).toBeCloseTo(70);
  });
  it("survives the actual project import format", () => {
    const graph: Graph = { nodes: [node("wave", "Wave", { ...defaultProps("Wave"), waveform: "triangle" })], connections: [] };
    const result = parseProjectImport(JSON.stringify({ app: "NodaTU", version: PROJECT_FILE_VERSION, title: "Wave", settings: { speed: 1, transparency: false }, graph }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.project.graph.nodes[0].props.waveform).toBe("triangle");
  });
});
