// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disposeFileAudio, fileAudioSnapshot, fileAudioLevel, fileAudioStatus, syncFileAudio } from "./audioFiles";
import type { Graph } from "./types";

const start = vi.fn(), stop = vi.fn(), disconnect = vi.fn(), decode = vi.fn();
let latestContext: FakeAudioContext;
class FakeAudioContext {
  state: AudioContextState = "running";
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  analysers: ReturnType<FakeAudioContext["makeAnalyser"]>[] = [];
  gains: ReturnType<FakeAudioContext["makeGain"]>[] = [];
  constructor() { latestContext = this; }
  makeAnalyser() { return { fftSize: 2048, frequencyBinCount: 1024, smoothingTimeConstant: 0, connect: vi.fn(), disconnect: vi.fn(), getByteFrequencyData: (values: Uint8Array) => values.fill(180), getByteTimeDomainData: (values: Uint8Array) => values.fill(192) }; }
  createAnalyser() { const analyser = this.makeAnalyser(); this.analysers.push(analyser); return analyser; }
  makeGain() { return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }; }
  createGain() { const gain = this.makeGain(); this.gains.push(gain); return gain; }
  createBufferSource() { return { buffer: null, loop: false, connect: vi.fn(), disconnect, start, stop }; }
  decodeAudioData(bytes: ArrayBuffer) { return decode(bytes); }
  close() { this.state = "closed"; return Promise.resolve(); }
  resume() { this.state = "running"; return Promise.resolve(); }
}
const graph = (src = "blob:music", extra = false): Graph => ({ nodes: [
  { id: "audio", type: "Audio", x: 0, y: 0, shape: "circle", props: { _localAudio: true, src } },
  ...(extra ? [{ id: "audio2", type: "Audio", x: 0, y: 0, shape: "circle" as const, props: { _localAudio: true, src } }] : []),
], connections: [] });

beforeEach(() => {
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })));
  decode.mockResolvedValue({ duration: 10 });
});
afterEach(() => { disposeFileAudio(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("decoded audio files", () => {
  it("decodes once per source, shares the player, and preserves position on pause/resume", async () => {
    syncFileAudio(graph("blob:music", true), true);
    await vi.waitFor(() => expect(fileAudioStatus("audio")).toBe("звук воспроизводится"));
    expect(decode).toHaveBeenCalledTimes(1);
    expect(latestContext.analysers.map((item) => item.smoothingTimeConstant)).toEqual([0.72, 0.35]);
    expect(start).toHaveBeenCalledTimes(1);
    expect(fileAudioStatus("audio2")).toBe("звук воспроизводится");
    expect(fileAudioLevel("audio", 100, 1000)).toBeGreaterThan(0);
    expect(fileAudioSnapshot("audio")?.rms).toBeCloseTo(0.5);
    expect(fileAudioSnapshot("audio")?.frequencyData).toBe(fileAudioSnapshot("audio")?.frequencyData);
    latestContext.currentTime = 3;
    syncFileAudio(graph("blob:music", true), false);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(fileAudioLevel("audio", 100, 1000)).toBe(0);
    syncFileAudio(graph("blob:music", true), true);
    expect(start).toHaveBeenLastCalledWith(0, 3);
  });
  it("mutes only the output gain while preserving analysis, including shared sources and bypass", async () => {
    const g = graph("blob:music", true);
    g.nodes[0].props._audioMuted = true; g.nodes[1].props._audioMuted = true;
    syncFileAudio(g, true);
    await vi.waitFor(() => expect(fileAudioStatus("audio")).toBe("анализ без звука"));
    const gain = latestContext.gains[0];
    expect(gain.gain.value).toBe(0);
    expect(latestContext.analysers[0].connect).toHaveBeenCalledWith(gain);
    expect(gain.connect).toHaveBeenCalledWith(latestContext.destination);
    expect(fileAudioLevel("audio", 100, 1000)).toBeGreaterThan(0);
    expect(fileAudioSnapshot("audio")?.rms).toBeCloseTo(0.5);
    g.nodes[1].props._audioMuted = false; syncFileAudio(g, true);
    expect(gain.gain.value).toBe(1); expect(fileAudioStatus("audio")).toBe("звук воспроизводится");
    g.nodes[1].bypassed = true; syncFileAudio(g, true);
    expect(gain.gain.value).toBe(0); expect(fileAudioStatus("audio")).toBe("анализ без звука");
    g.nodes[0].props._audioMuted = false; syncFileAudio(g, true);
    expect(gain.gain.value).toBe(1); expect(fileAudioStatus("audio")).toBe("звук воспроизводится");
    expect(start).toHaveBeenCalledTimes(1); expect(stop).not.toHaveBeenCalled();
    syncFileAudio({ nodes: [], connections: [] }, true);
    expect(gain.disconnect).toHaveBeenCalledTimes(1);
  });
  it("mutes separate tracks independently", async () => {
    const g = graph("blob:one", true); g.nodes[1].props.src = "blob:two";
    syncFileAudio(g, true);
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(2));
    g.nodes[0].props._audioMuted = true; syncFileAudio(g, true);
    expect(latestContext.gains.map((gain) => gain.gain.value)).toEqual([0, 1]);
    expect(fileAudioStatus("audio")).toBe("анализ без звука");
    expect(fileAudioStatus("audio2")).toBe("звук воспроизводится");
  });
  it("stops an old analyzer-owned file after selecting a different source", async () => {
    const g: Graph = { nodes: [{ id: "analyzer", type: "Audio Analysis", x: 0, y: 0, shape: "circle", props: { _localAudio: true, src: "blob:old" } }], connections: [] };
    syncFileAudio(g, true); await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    g.nodes[0].props._audioSource = "__live__"; syncFileAudio(g, true);
    expect(stop).toHaveBeenCalledTimes(1); expect(fileAudioStatus("analyzer")).toBe("");
  });
  it("reports a decode error and ignores a late response after removal", async () => {
    decode.mockRejectedValueOnce(new Error("unsupported"));
    syncFileAudio(graph(), true);
    await vi.waitFor(() => expect(fileAudioStatus("audio")).toContain("Не удалось декодировать"));
    let finish!: (value: { duration: number }) => void;
    decode.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    syncFileAudio(graph("blob:next"), true);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    syncFileAudio({ nodes: [], connections: [] }, true);
    finish({ duration: 10 });
    await Promise.resolve();
    expect(start).not.toHaveBeenCalled();
    expect(fileAudioStatus("audio")).toBe("");
  });
});
