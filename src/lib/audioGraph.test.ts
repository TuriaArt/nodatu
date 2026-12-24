// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GraphEvaluator } from "./engine";
import { defaultProps } from "./nodes";
import { liveAudioLevel, liveAudioSnapshot } from "./stores";
import { fileAudioLevel, fileAudioSnapshot } from "./audioFiles";
import type { Graph, GraphNode } from "./types";

vi.mock("./stores", () => ({
  isLiveDeviceId: (v: unknown) => typeof v === "string" && (v.startsWith("system:") || v.startsWith("mic:") || v.startsWith("app:")),
  liveAudioLevel: vi.fn(),
  liveAudioSnapshot: vi.fn(),
  midiStore: { values: new Map() },
  readOscValue: vi.fn(() => null),
}));
vi.mock("./audioFiles", () => ({ fileAudioLevel: vi.fn(), fileAudioSnapshot: vi.fn() }));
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
    expect(radius(graph({ gate: 50, outMin: 0 }))).toBe(0);
  });
  it("honours connected frequency controls", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.25);
    const g = graph();
    g.nodes.push(node("number", "Number", { value: 420 }));
    g.connections.push({ id: "frequency", from: "number", to: "audio", property: "minFrequency" });
    expect(radius(g)).toBe(25);
    expect(liveAudioLevel).toHaveBeenCalledWith(420, 2000);
  });
  it("uses presets unless each corresponding frequency is connected", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.25);
    const g = graph({ bandPreset: "bass", minFrequency: 10, maxFrequency: 10 });
    radius(g); expect(liveAudioLevel).toHaveBeenLastCalledWith(60, 250);
    g.nodes.push(node("number", "Number", { value: 420 }));
    g.connections.push({ id: "frequency", from: "number", to: "audio", property: "minFrequency" });
    radius(g); expect(liveAudioLevel).toHaveBeenLastCalledWith(420, 250);
    g.nodes.push(node("max", "Number", { value: 800 }));
    g.connections.push({ id: "max-frequency", from: "max", to: "audio", property: "maxFrequency" });
    radius(g); expect(liveAudioLevel).toHaveBeenLastCalledWith(420, 800);
  });
  it("smooths successive frames, freezes at equal time and resets on time reversal", () => {
    const evaluator = new GraphEvaluator(), g = graph({ attack: 0.02, release: 0.35, outMin: 80, outMax: 260 });
    const at = (time: number, level: number) => { vi.mocked(liveAudioLevel).mockReturnValue(level); const f = evaluator.evaluate(g, { ...frame, time })[0]; if (f.kind !== "shape") throw Error("shape"); return f.size; };
    expect(at(0, 0)).toBe(80);
    const up = at(0.1, 1); expect(up).toBeCloseTo(80 + 180 * (1 - Math.exp(-5)));
    const down = at(0.2, 0); expect(down).toBeCloseTo(80 + (up - 80) * Math.exp(-0.1 / 0.35));
    expect(at(0.2, 1)).toBe(down);
    expect(at(0.05, 1)).toBe(260);
    g.nodes[0].props.attack = 0; g.nodes[0].props.release = 0;
    expect(at(0.1, 0)).toBe(80);
  });
  it("feeds Audio through Remap into a figure's rotation", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.5);
    const g: Graph = { nodes: [node("audio", "Audio", { outMin: 80, outMax: 260 }), node("remap", "Remap", { inMin: 80, inMax: 260, outMin: -30, outMax: 30, curve: 2 }), node("circle", "Circle")], connections: [
      { id: "one", from: "audio", to: "remap", property: "input" }, { id: "two", from: "remap", to: "circle", property: "rot" },
    ] };
    const evaluator = new GraphEvaluator();
    evaluator.evaluate(g, frame);
    expect(evaluator.inspectProps("circle").rot).toBeCloseTo(-15);
    g.nodes[1].props.invert = true;
    evaluator.evaluate(g, { ...frame, time: 0.1 });
    expect(evaluator.inspectProps("circle").rot).toBeCloseTo(15);
  });
  it("evaluates a multichannel analyzer once per frame for all connected properties", () => {
    const bins = new Uint8Array(1024); bins.fill(30);
    vi.mocked(liveAudioSnapshot).mockReturnValue({ frequencyData: bins, fftSize: 2048, sampleRate: 48000, rms: 0.2 });
    const g: Graph = { nodes: [node("analyzer", "Audio Analysis", { smooth: 0, beatSensitivity: 65 }), node("circle", "Circle")], connections: [
      { id: "kick", from: "analyzer", to: "circle", property: "radius", channel: "kick" },
      { id: "high", from: "analyzer", to: "circle", property: "x", channel: "high" },
      { id: "volume", from: "analyzer", to: "circle", property: "y", channel: "volume" },
      { id: "default", from: "analyzer", to: "circle", property: "rot" },
    ] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(g, frame);
    expect(liveAudioSnapshot).toHaveBeenCalledTimes(1);
    bins.fill(250);
    evaluator.evaluate(g, { ...frame, time: 0.1 });
    const values = evaluator.inspectProps("circle");
    expect(liveAudioSnapshot).toHaveBeenCalledTimes(2);
    expect(values.radius).toBeGreaterThan(50);
    expect(values.rot).toBe(values.radius);
    expect(values.x).toBeGreaterThan(90);
    expect(values.y).toBe(50);
    expect(evaluator.inspectAudioAnalysis("analyzer").values?.kick).toBe(values.radius);
    expect(liveAudioSnapshot).toHaveBeenCalledTimes(2);
    evaluator.evaluate(g, { ...frame, time: 0.1, playing: false });
    expect(evaluator.inspectProps("circle")).toEqual(values);
  });
  it("analyzes the selected Audio node's file and never substitutes another source", () => {
    const bins = new Uint8Array(1024); bins.fill(160);
    vi.mocked(fileAudioSnapshot).mockReturnValue({ frequencyData: bins, fftSize: 2048, sampleRate: 48000, rms: .4 });
    const g: Graph = { nodes: [node("audio1", "Audio", { _localAudio: true, src: "blob:one" }), node("audio2", "Audio", { _localAudio: true, src: "blob:two", _audioMuted: true }), node("analyzer", "Audio Analysis", { _audioSource: "audio2", smooth: 0 }), node("circle", "Circle")], connections: [{ id: "w", from: "analyzer", to: "circle", property: "radius", channel: "volume" }] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(g, frame);
    expect(fileAudioSnapshot).toHaveBeenCalledWith("audio2");
    expect(evaluator.inspectProps("circle").radius).toBe(100);
    expect(liveAudioSnapshot).not.toHaveBeenCalled();
    g.nodes[1].bypassed = true; vi.clearAllMocks(); evaluator.evaluate(g, { ...frame, time: 1 });
    expect(fileAudioSnapshot).not.toHaveBeenCalled(); expect(liveAudioSnapshot).not.toHaveBeenCalled();
    g.nodes.splice(1, 1); evaluator.evaluate(g, { ...frame, time: 2 });
    expect(fileAudioSnapshot).not.toHaveBeenCalled(); expect(liveAudioSnapshot).not.toHaveBeenCalled();
    g.nodes.find((item) => item.id === "analyzer")!.props._audioSource = "__live__";
    evaluator.evaluate(g, { ...frame, time: 3 }); expect(liveAudioSnapshot).toHaveBeenCalled();
  });
  it("does not fall back to live input for an unavailable local file", () => {
    vi.mocked(liveAudioLevel).mockReturnValue(0.8);
    vi.mocked(fileAudioLevel).mockReturnValue(0);
    expect(radius(graph({ _localAudio: true }))).toBe(0);
    expect(fileAudioLevel).toHaveBeenCalledWith("audio", 20, 2000);
    expect(liveAudioLevel).not.toHaveBeenCalled();
  });
  it("routes per-application live sources independently for Audio and Audio Analysis nodes", () => {
    const appSource = "app:4242:Bitwig Studio.exe";
    const bins = new Uint8Array(1024);
    bins.fill(180);
    vi.mocked(liveAudioLevel).mockReturnValue(0.6);
    vi.mocked(liveAudioSnapshot).mockReturnValue({ frequencyData: bins, fftSize: 2048, sampleRate: 48000, rms: 0.5 });

    const audioRes = radius(graph({ _audioSource: appSource }));
    expect(audioRes).toBe(60);
    expect(liveAudioLevel).toHaveBeenCalledWith(20, 2000, appSource);

    const g: Graph = {
      nodes: [
        node("analyzer", "Audio Analysis", { _audioSource: appSource, smooth: 0 }),
        node("circle", "Circle"),
      ],
      connections: [{ id: "w", from: "analyzer", to: "circle", property: "radius", channel: "volume" }],
    };
    const evaluator = new GraphEvaluator();
    evaluator.evaluate(g, frame);
    expect(liveAudioSnapshot).toHaveBeenCalledWith(appSource);
    expect(evaluator.inspectProps("circle").radius).toBe(100);
  });
});
