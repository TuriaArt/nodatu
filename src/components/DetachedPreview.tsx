import { useCallback, useEffect, useRef, useState } from "react";
import { applyFileAudioMirror, type FileAudioMirrorEntry } from "../lib/audioFiles";
import { DEFAULT_RENDER_SETTINGS, frameSize } from "../lib/renderSettings";
import type { RenderStatsSnapshot } from "../lib/renderStats";
import { applyLiveMirrorState, type LiveMirrorPayload } from "../lib/stores";
import { isTauri, tauriInvoke } from "../lib/tauriBridge";
import type { Graph, RenderSettings } from "../lib/types";
import { GraphRenderer } from "./GraphRenderer";
import { Icon } from "./Icons";

export const PREVIEW_CHANNEL_NAME = "nodatu-preview";

export type PreviewChannelMessage =
  | { type: "ready" }
  | { type: "closing" }
  | { type: "state"; graph: Graph; settings: RenderSettings; playing: boolean; targetFps: number }
  | { type: "live"; stores: LiveMirrorPayload; fileAudio: FileAudioMirrorEntry[] }
  | { type: "stats"; stats: RenderStatsSnapshot };

const CHECKER =
  "linear-gradient(45deg, #1b1e1d 25%, transparent 25%), linear-gradient(-45deg, #1b1e1d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e1d 75%), linear-gradient(-45deg, transparent 75%, #1b1e1d 75%)";

interface PreviewState {
  graph: Graph;
  settings: RenderSettings;
  playing: boolean;
  targetFps: number;
}

export function DetachedPreview() {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [previewState, setPreviewState] = useState<PreviewState | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [stats, setStats] = useState<RenderStatsSnapshot>({ fps: 0, frameMs: 0, historyMs: [], playing: false });

  const hasStateRef = useRef(false);
  const fullscreenRef = useRef(false);

  const toggleFullscreen = useCallback(async () => {
    if (isTauri()) {
      try {
        const next = await tauriInvoke<boolean>("toggle_preview_fullscreen");
        fullscreenRef.current = Boolean(next);
        setFullscreen(fullscreenRef.current);
      } catch {
        // Ignore fullscreen errors
      }
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        fullscreenRef.current = false;
        setFullscreen(false);
      } else {
        await document.documentElement.requestFullscreen();
        fullscreenRef.current = true;
        setFullscreen(true);
      }
    } catch {
      // Ignore fullscreen errors
    }
  }, []);

  const toggleFullscreenRef = useRef(toggleFullscreen);
  toggleFullscreenRef.current = toggleFullscreen;

  const closeWindow = useCallback(async () => {
    channelRef.current?.postMessage({ type: "closing" } satisfies PreviewChannelMessage);
    if (isTauri()) {
      try {
        await tauriInvoke("close_preview_window");
        return;
      } catch {
        // Fallback below
      }
    }
    window.close();
  }, []);

  const handleStats = useCallback((next: RenderStatsSnapshot) => {
    setStats(next);
    try {
      channelRef.current?.postMessage({ type: "stats", stats: next } satisfies PreviewChannelMessage);
    } catch {
      // Ignore closed channel
    }
  }, []);

  useEffect(() => {
    document.title = "NodaTU · Просмотр";
    document.documentElement.style.background = "#050607";
    document.body.style.background = "#050607";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";

    const channel = new BroadcastChannel(PREVIEW_CHANNEL_NAME);
    channelRef.current = channel;
    let disposed = false;

    channel.onmessage = (event: MessageEvent<PreviewChannelMessage>) => {
      const msg = event.data;
      if (!msg || disposed) return;
      if (msg.type === "state") {
        hasStateRef.current = true;
        setPreviewState({
          graph: msg.graph,
          settings: msg.settings,
          playing: msg.playing,
          targetFps: msg.targetFps,
        });
        return;
      }
      if (msg.type === "live") {
        applyLiveMirrorState(msg.stores);
        applyFileAudioMirror(msg.fileAudio);
      }
    };

    const notifyReady = () => {
      if (!disposed) channel.postMessage({ type: "ready" } satisfies PreviewChannelMessage);
    };
    const notifyClosing = () => {
      try {
        channel.postMessage({ type: "closing" } satisfies PreviewChannelMessage);
      } catch {
        // Ignore closed channel
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F11") {
        event.preventDefault();
        void toggleFullscreenRef.current();
      } else if (event.key === "Escape" && fullscreenRef.current) {
        event.preventDefault();
        void toggleFullscreenRef.current();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pagehide", notifyClosing);
    window.addEventListener("beforeunload", notifyClosing);

    notifyReady();
    const retry = window.setInterval(() => {
      if (!hasStateRef.current) notifyReady();
    }, 400);

    return () => {
      disposed = true;
      window.clearInterval(retry);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pagehide", notifyClosing);
      window.removeEventListener("beforeunload", notifyClosing);
      notifyClosing();
      channel.close();
      channelRef.current = null;
    };
  }, []);

  const settings = previewState?.settings ?? DEFAULT_RENDER_SETTINGS;
  const dimensions = frameSize(settings.aspectRatio, settings.resolution);
  const playing = previewState?.playing ?? false;
  const targetFps = previewState?.targetFps ?? 60;
  const targetCap = Math.min(targetFps, 60);
  const fpsColor = !playing
    ? "text-white/65"
    : stats.fps >= targetCap * 0.85
      ? "text-[var(--accent)]"
      : stats.fps >= 24
        ? "text-[#e9c37a]"
        : "text-[#ff8f8f]";

  return (
    <div
      data-preview-root
      data-transparent={settings.transparency ? "true" : "false"}
      className="group relative h-screen w-screen overflow-hidden bg-[#050607] select-none"
      style={
        settings.transparency
          ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" }
          : undefined
      }
      onDoubleClick={() => void toggleFullscreen()}
    >
      {previewState ? (
        <GraphRenderer
          graph={previewState.graph}
          playing={playing}
          speed={settings.speed}
          transparent={settings.transparency}
          width={dimensions.width}
          height={dimensions.height}
          displayMode={settings.displayMode}
          targetFps={targetFps}
          active
          reportStats
          onStats={handleStats}
          className="block h-full w-full"
        />
      ) : (
        <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center gap-2 text-white/75">
          <span className="font-mono text-xs uppercase tracking-[0.18em]">NodaTU · Просмотр</span>
          <span className="text-xs">Ожидание сцены из основного окна…</span>
        </div>
      )}

      <div className="pointer-events-none fixed right-3 top-3 flex items-center gap-1 rounded-lg border border-white/15 bg-black/65 p-1 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
        <span data-preview-fps className={`px-2 font-mono text-[11px] tabular-nums ${fpsColor}`}>
          {dimensions.width}×{dimensions.height} · {playing ? `${stats.fps} fps` : "пауза"}
        </span>
        <button
          type="button"
          title={fullscreen ? "Выйти из полного экрана (F11)" : "На весь экран (F11)"}
          onClick={() => void toggleFullscreen()}
          className="pointer-events-auto grid h-8 w-8 place-items-center rounded-md text-white/85 hover:bg-white/15 hover:text-white"
        >
          <Icon name={fullscreen ? "close" : "fullscreen"} size={15} />
        </button>
        <button
          type="button"
          title="Вернуть в основное окно"
          onClick={() => void closeWindow()}
          className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-white/85 hover:bg-white/15 hover:text-white"
        >
          <Icon name="monitor" size={14} />
          Вернуть
        </button>
      </div>
    </div>
  );
}
