import { AudioSnapshotReader, isAudioNodeType, type AudioSnapshot } from "./audioSnapshot";
import { frequencyLevel } from "./audioAnalysis";
import type { Graph } from "./types";

type FilePlayer = { reader: AudioSnapshotReader; analyser: AnalyserNode; analysisAnalyser: AnalyserNode; outputGain: GainNode; buffer: AudioBuffer | null; source: AudioBufferSourceNode | null; offset: number; startedAt: number; status: string; abort: AbortController };
// One player per asset URL: multiple Audio nodes analyse different bands without doubling playback.
const players = new Map<string, FilePlayer>();
const failures = new Map<string, string>();
let nodeSources = new Map<string, string>();
let context: AudioContext | null = null;
let playing = true;
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((fn) => fn());
function setStatus(player: FilePlayer, message: string) { if (player.status !== message) { player.status = message; publish(); } }
export function subscribeFileAudio(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function fileAudioStatus(id: string) { const src = nodeSources.get(id); return src ? players.get(src)?.status ?? failures.get(src) ?? "" : ""; }

function audioContext() {
  if (!context || context.state === "closed") context = new AudioContext();
  return context;
}

/** Must be invoked from a user gesture when the browser blocks autoplay. */
export function unlockFileAudio(): void {
  try {
    const ctx = audioContext();
    void ctx.resume().then(() => { for (const [src, player] of players) start(src, player); }).catch(() => {
      for (const player of players.values()) setStatus(player, "Не удалось включить звук");
    });
  } catch {
    for (const player of players.values()) setStatus(player, "Воспроизведение аудио недоступно");
  }
}

function start(src: string, player: FilePlayer) {
  if (!playing || players.get(src) !== player || !player.buffer || player.source) return;
  const ctx = context;
  if (!ctx || ctx.state !== "running") { setStatus(player, "Нажмите «Включить звук»"); return; }
  try {
    const source = ctx.createBufferSource();
    source.buffer = player.buffer;
    source.loop = true;
    source.connect(player.analyser);
    source.connect(player.analysisAnalyser);
    player.source = source;
    player.startedAt = ctx.currentTime;
    source.start(0, player.offset % player.buffer.duration);
    setStatus(player, player.outputGain.gain.value === 0 ? "анализ без звука" : "звук воспроизводится");
  } catch {
    player.source?.disconnect();
    player.source = null;
    setStatus(player, "Не удалось воспроизвести аудиофайл");
  }
}

function pause(player: FilePlayer) {
  if (!player.source) return;
  if (context && player.buffer) player.offset = (player.offset + Math.max(0, context.currentTime - player.startedAt)) % player.buffer.duration;
  const source = player.source;
  player.source = null;
  try { source.stop(); } catch { /* already stopped */ }
  source.disconnect();
}

function remove(src: string) {
  const player = players.get(src);
  if (!player) return;
  players.delete(src);
  player.abort.abort();
  pause(player);
  player.analyser.disconnect();
  player.analysisAnalyser.disconnect();
  player.outputGain.disconnect();
}

async function load(src: string, player: FilePlayer, ctx: AudioContext) {
  try {
    const response = await fetch(src, { signal: player.abort.signal });
    if (!response.ok) throw new Error("audio fetch failed");
    const bytes = await response.arrayBuffer();
    const buffer = await ctx.decodeAudioData(bytes);
    if (players.get(src) !== player) return;
    if (!buffer.duration) throw new Error("empty audio");
    player.buffer = buffer;
    if (playing) start(src, player); else setStatus(player, "пауза");
  } catch {
    if (players.get(src) === player && !player.abort.signal.aborted) setStatus(player, "Не удалось декодировать аудиофайл в этом браузере");
  }
}

export function syncFileAudio(graph: Graph, isPlaying: boolean): void {
  playing = isPlaying;
  const nodes = graph.nodes.filter((n) => isAudioNodeType(n.type) && (n.type === "Audio" || !n.props._audioSource || n.props._audioSource === "__legacy__") && n.props._localAudio === true && typeof n.props.src === "string" && n.props.src && !n.bypassed);
  nodeSources = new Map(nodes.map((n) => [n.id, n.props.src as string]));
  const sources = new Set(nodeSources.values());
  for (const src of players.keys()) if (!sources.has(src)) remove(src);
  for (const src of failures.keys()) if (!sources.has(src)) failures.delete(src);
  for (const src of sources) {
    let player = players.get(src);
    if (!player) {
      try {
        const ctx = audioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.72;
        const outputGain = ctx.createGain();
        analyser.connect(outputGain);
        outputGain.connect(ctx.destination);
        // Keep legacy Audio's FFT unchanged; the parallel analyser captures fast transients.
        const analysisAnalyser = ctx.createAnalyser();
        analysisAnalyser.fftSize = 2048;
        analysisAnalyser.smoothingTimeConstant = 0.35;
        player = { reader: new AudioSnapshotReader(), buffer: null, source: null, analyser, analysisAnalyser, outputGain, offset: 0, startedAt: 0, status: "загрузка аудио…", abort: new AbortController() };
        players.set(src, player);
        failures.delete(src);
        void load(src, player, ctx);
      } catch {
        failures.set(src, "Воспроизведение аудио недоступно");
        continue;
      }
    }
    player.outputGain.gain.value = nodes.some((node) => node.props.src === src && node.props._audioMuted !== true) ? 1 : 0;
    if (isPlaying) {
      start(src, player);
      if (player.source) setStatus(player, player.outputGain.gain.value === 0 ? "анализ без звука" : "звук воспроизводится");
    } else { pause(player); setStatus(player, "пауза"); }
  }
  publish();
}

export interface FileAudioMirrorEntry {
  nodeId: string;
  snapshot: AudioSnapshot | null;
  levelData: Uint8Array | null;
  sampleRate: number;
  fftSize: number;
}

const mirroredFiles = new Map<string, FileAudioMirrorEntry>();

export function fileAudioSnapshot(id: string): AudioSnapshot | null {
  const mirrored = mirroredFiles.get(id);
  if (mirrored) return mirrored.snapshot;
  const src = nodeSources.get(id);
  const player = src ? players.get(src) : undefined;
  return player?.source && context?.state === "running" ? player.reader.read(player.analysisAnalyser, context.sampleRate) : null;
}

export function fileAudioLevel(id: string, minHz: number, maxHz: number): number {
  const mirrored = mirroredFiles.get(id);
  if (mirrored) {
    return mirrored.levelData
      ? frequencyLevel(mirrored.levelData, mirrored.sampleRate, mirrored.fftSize, minHz, maxHz)
      : 0;
  }
  const src = nodeSources.get(id);
  const player = src ? players.get(src) : undefined;
  if (!player?.source || !context || context.state !== "running") return 0;
  const data = new Uint8Array(player.analyser.frequencyBinCount);
  player.analyser.getByteFrequencyData(data);
  return frequencyLevel(data, context.sampleRate, player.analyser.fftSize, minHz, maxHz);
}

/** Export active file-audio FFT snapshots so DetachedPreview never duplicates audio playback. */
export function exportFileAudioMirror(): FileAudioMirrorEntry[] {
  if (!context || context.state !== "running") return [];
  const out: FileAudioMirrorEntry[] = [];
  for (const [nodeId, src] of nodeSources) {
    const player = players.get(src);
    if (!player?.source) continue;
    const levelData = new Uint8Array(player.analyser.frequencyBinCount);
    player.analyser.getByteFrequencyData(levelData);
    const snapshot = player.reader.read(player.analysisAnalyser, context.sampleRate);
    out.push({
      nodeId,
      snapshot: {
        frequencyData: snapshot.frequencyData.slice(),
        sampleRate: snapshot.sampleRate,
        fftSize: snapshot.fftSize,
        rms: snapshot.rms,
      },
      levelData,
      sampleRate: context.sampleRate,
      fftSize: player.analyser.fftSize,
    });
  }
  return out;
}

export function applyFileAudioMirror(entries: FileAudioMirrorEntry[]): void {
  mirroredFiles.clear();
  for (const entry of entries) {
    mirroredFiles.set(entry.nodeId, {
      nodeId: entry.nodeId,
      snapshot: entry.snapshot
        ? {
            frequencyData: new Uint8Array(entry.snapshot.frequencyData),
            sampleRate: entry.snapshot.sampleRate,
            fftSize: entry.snapshot.fftSize,
            rms: entry.snapshot.rms,
          }
        : null,
      levelData: entry.levelData ? new Uint8Array(entry.levelData) : null,
      sampleRate: entry.sampleRate,
      fftSize: entry.fftSize,
    });
  }
}

export function disposeFileAudio(): void {
  for (const src of players.keys()) remove(src);
  nodeSources.clear();
  failures.clear();
  const old = context;
  context = null;
  if (old && old.state !== "closed") void old.close().catch(() => undefined);
}
