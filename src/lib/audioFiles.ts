import { frequencyLevel } from "./audioAnalysis";
import type { Graph } from "./types";

type FilePlayer = { element: HTMLAudioElement; analyser: AnalyserNode; source: MediaElementAudioSourceNode; request: number; status: string };
// One player per asset URL: multiple Audio nodes can analyse different bands without doubling playback.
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
    for (const [src, player] of players) start(src, player);
  } catch {
    for (const player of players.values()) setStatus(player, "Воспроизведение аудио недоступно");
  }
}

function start(src: string, player: FilePlayer) {
  if (!playing) return;
  if (!player.element.paused) {
    setStatus(player, context?.state === "running" ? "звук воспроизводится" : "Нажмите «Включить звук»");
    return;
  }
  const request = ++player.request;
  void player.element.play().then(() => {
    if (players.get(src) === player && player.request === request) setStatus(player, context?.state === "running" ? "звук воспроизводится" : "Нажмите «Включить звук»");
  }).catch(() => {
    if (players.get(src) === player && player.request === request) setStatus(player, "Нажмите «Включить звук»");
  });
}

function remove(src: string) {
  const player = players.get(src);
  if (!player) return;
  players.delete(src);
  player.request++;
  player.element.pause();
  player.element.removeAttribute("src");
  player.element.load();
  player.source.disconnect();
  player.analyser.disconnect();
}

export function syncFileAudio(graph: Graph, isPlaying: boolean): void {
  playing = isPlaying;
  const nodes = graph.nodes.filter((n) => n.type === "Audio" && n.props._localAudio === true && typeof n.props.src === "string" && n.props.src && !n.bypassed);
  nodeSources = new Map(nodes.map((n) => [n.id, n.props.src as string]));
  const sources = new Set(nodeSources.values());
  for (const src of players.keys()) if (!sources.has(src)) remove(src);
  for (const src of failures.keys()) if (!sources.has(src)) failures.delete(src);
  for (const src of sources) {
    let player = players.get(src);
    if (!player) {
      try {
        const ctx = audioContext();
        const element = new Audio();
        element.loop = true;
        element.preload = "auto";
        const source = ctx.createMediaElementSource(element);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        player = { element, source, analyser, request: 0, status: "загрузка аудио…" };
        players.set(src, player);
        failures.delete(src);
        const current = player;
        element.onerror = () => { if (players.get(src) === current) setStatus(current, "Не удалось прочитать аудиофайл"); };
        element.src = src;
      } catch {
        failures.set(src, "Воспроизведение аудио недоступно");
        continue;
      }
    }
    if (isPlaying) {
      if (player.element.paused) start(src, player);
    } else {
      player.request++;
      player.element.pause();
      setStatus(player, "пауза");
    }
  }
  publish();
}

export function fileAudioLevel(id: string, minHz: number, maxHz: number): number {
  const src = nodeSources.get(id);
  const player = src ? players.get(src) : undefined;
  if (!player || player.element.paused || !context || context.state !== "running") return 0;
  const data = new Uint8Array(player.analyser.frequencyBinCount);
  player.analyser.getByteFrequencyData(data);
  return frequencyLevel(data, context.sampleRate, player.analyser.fftSize, minHz, maxHz);
}

export function disposeFileAudio(): void {
  for (const src of players.keys()) remove(src);
  nodeSources.clear();
  failures.clear();
  const old = context;
  context = null;
  if (old && old.state !== "closed") void old.close().catch(() => undefined);
}
