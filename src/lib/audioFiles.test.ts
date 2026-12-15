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
  constructor() { latestContext = this; }
  makeAnalyser() { return { fftSize: 2048, frequencyBinCount: 1024, smoothingTimeConstant: 0, connect: vi.fn(), disconnect: vi.fn(), getByteFrequencyData: (values: Uint8Array) => values.fill(180), getByteTimeDomainData: (values: Uint8Array) => values.fill(192) }; }
  createAnalyser() { const analyser = this.makeAnalyser(); this.analysers.push(analyser); return analyser; }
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
