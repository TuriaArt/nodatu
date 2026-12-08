// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import { liveAudioLevel } from "./stores";
import { fileAudioLevel } from "./audioFiles";
import type { Graph, GraphNode } from "./types";

vi.mock("./stores", () => ({ liveAudioLevel: vi.fn(), midiStore: { values: new Map() } }));
vi.mock("./audioFiles", () => ({ fileAudioLevel: vi.fn() }));
const node = (id: string, type: string, props = {}): GraphNode => ({ id, type, x: 0, y: 0, shape: "circle", props: { ...defaultProps(type), ...props } });
const frame = { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true };
function radius(graph: Graph) {
  const figure = new GraphEvaluator().evaluate(graph, frame)[0];
  if (figure?.kind !== "shape") throw new Error("Circle missing");
  return figure.size;
}
const graph = (props = {}): Graph => ({ nodes: [node("audio", "Audio", props), node("circle", "Circle")], connections: [{ id: "c", from: "audio", to: "circle", property: "radius" }] });

beforeEach(() => { vi.resetAllMocks(); });
describe("Audio graph evaluation", () => {
  it("uses each node's frequency band and applies gain and gate to a connected property", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.4);
    expect(radius(graph({ minFrequency: 100, maxFrequency: 300, gain: 2, gate: 30 }))).toBe(80);
    expect(liveAudioLevel).toHaveBeenCalledWith(100, 300);
    expect(radius(graph({ gate: 50, floor: 5 }))).toBe(0);
  });
  it("honours connected frequency controls", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.25);
    const g = graph();
    g.nodes.push(node("number", "Number", { value: 420 }));
    g.connections.push({ id: "frequency", from: "number", to: "audio", property: "minFrequency" });
    expect(radius(g)).toBe(25);
    expect(liveAudioLevel).toHaveBeenCalledWith(420, 2000);
  });
  it("does not fall back to live input for an unavailable local file", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.8);
    vi.mocked(fileAudioLevel).mockReturnValue(0);
    expect(radius(graph({ _localAudio: true }))).toBe(0);
    expect(fileAudioLevel).toHaveBeenCalledWith("audio", 20, 2000);
    expect(liveAudioLevel).not.toHaveBeenCalled();
  });
});
