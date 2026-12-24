import { useCallback, useEffect, useRef, useState } from "react";
import type { DisplayMode } from "../lib/renderSettings";
import { isTauri, tauriInvoke } from "../lib/tauriBridge";
import { Icon } from "./Icons";

export const PREVIEW_CHANNEL_NAME = "nodatu-preview";

export type PreviewChannelMessage =
  | { type: "ready" }
  | { type: "ack" }
  | { type: "closing" }
  | {
      type: "frame";
      blob: Blob;
      width: number;
      height: number;
      displayMode: DisplayMode;
      transparent: boolean;
    };

const CHECKER =
  "linear-gradient(45deg, #1b1e1d 25%, transparent 25%), linear-gradient(-45deg, #1b1e1d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e1d 75%), linear-gradient(-45deg, transparent 75%, #1b1e1d 75%)";

function drawBitmap(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  viewW: number,
  viewH: number,
  displayMode: DisplayMode,
) {
  ctx.clearRect(0, 0, viewW, viewH);
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  if (!srcW || !srcH || !viewW || !viewH) return;

  if (displayMode === "fill") {
    const scale = Math.max(viewW / srcW, viewH / srcH);
    const dw = srcW * scale;
    const dh = srcH * scale;
    ctx.drawImage(bitmap, (viewW - dw) / 2, (viewH - dh) / 2, dw, dh);
    return;
  }

  if (displayMode === "center") {
    ctx.drawImage(bitmap, (viewW - srcW) / 2, (viewH - srcH) / 2, srcW, srcH);
    return;
  }

  // "fit"
  const scale = Math.min(viewW / srcW, viewH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  ctx.drawImage(bitmap, (viewW - dw) / 2, (viewH - dh) / 2, dw, dh);
}

export function DetachedPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [transparent, setTransparent] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const lastFrameRef = useRef<{ bitmap: ImageBitmap; displayMode: DisplayMode } | null>(null);

  const renderCurrent = useCallback(() => {
    const canvas = canvasRef.current;
    const current = lastFrameRef.current;
    if (!canvas || !current) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(window.innerWidth));
    const h = Math.max(1, Math.floor(window.innerHeight));
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBitmap(ctx, current.bitmap, w, h, current.displayMode);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (isTauri()) {
      try {
        const next = await tauriInvoke<boolean>("toggle_preview_fullscreen");
        setFullscreen(Boolean(next));
      } catch {
        // Ignore fullscreen errors
      }
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFullscreen(false);
      } else {
        await document.documentElement.requestFullscreen();
        setFullscreen(true);
      }
    } catch {
      // Ignore fullscreen errors
    }
  }, []);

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

  useEffect(() => {
    document.title = "NodaTU · Просмотр";
    document.documentElement.style.background = "#050607";
    document.body.style.background = "#050607";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";
    const channel = new BroadcastChannel(PREVIEW_CHANNEL_NAME);
    channelRef.current = channel;
    let disposed = false;

    channel.onmessage = async (event: MessageEvent<PreviewChannelMessage>) => {
      const msg = event.data;
      if (!msg || msg.type !== "frame") return;
      try {
        const bitmap = await createImageBitmap(msg.blob);
        if (disposed) {
          bitmap.close();
          return;
        }
        const prev = lastFrameRef.current?.bitmap;
        lastFrameRef.current = { bitmap, displayMode: msg.displayMode };
        if (prev) prev.close();
        setTransparent(msg.transparent);
        setHasFrame(true);
        renderCurrent();
      } finally {
        if (!disposed) {
          channel.postMessage({ type: "ack" } satisfies PreviewChannelMessage);
        }
      }
    };

    const notifyReady = () => {
      if (!disposed) channel.postMessage({ type: "ready" } satisfies PreviewChannelMessage);
    };
    const notifyClosing = () => {
      channel.postMessage({ type: "closing" } satisfies PreviewChannelMessage);
    };

    const onResize = () => renderCurrent();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F11") {
        event.preventDefault();
        void toggleFullscreen();
      } else if (event.key === "Escape" && fullscreen) {
        event.preventDefault();
        void toggleFullscreen();
      }
    };

    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pagehide", notifyClosing);
    window.addEventListener("beforeunload", notifyClosing);

    notifyReady();
    // Ask again briefly in case main window started channel just after load.
    const retry = window.setInterval(() => {
      if (!lastFrameRef.current) notifyReady();
    }, 500);

    return () => {
      disposed = true;
      window.clearInterval(retry);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pagehide", notifyClosing);
      window.removeEventListener("beforeunload", notifyClosing);
      notifyClosing();
      channel.close();
      channelRef.current = null;
      lastFrameRef.current?.bitmap.close();
      lastFrameRef.current = null;
    };
  }, [fullscreen, renderCurrent, toggleFullscreen]);

  return (
    <div
      className="group relative h-screen w-screen overflow-hidden bg-[#050607] select-none"
      style={
        transparent
          ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" }
          : undefined
      }
      onDoubleClick={() => void toggleFullscreen()}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />

      {!hasFrame && (
        <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center gap-2 text-white/45">
          <span className="font-mono text-xs uppercase tracking-[0.18em]">NodaTU · Просмотр</span>
          <span className="text-xs">Ожидание кадров из основного окна…</span>
        </div>
      )}

      <div className="pointer-events-none fixed right-3 top-3 flex items-center gap-1 rounded-lg border border-white/15 bg-black/60 p-1 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
        <button
          type="button"
          title={fullscreen ? "Выйти из полного экрана (F11)" : "На весь экран (F11)"}
          onClick={() => void toggleFullscreen()}
          className="pointer-events-auto grid h-8 w-8 place-items-center rounded-md text-white/80 hover:bg-white/15 hover:text-white"
        >
          <Icon name={fullscreen ? "close" : "fullscreen"} size={15} />
        </button>
        <button
          type="button"
          title="Вернуть в основное окно"
          onClick={() => void closeWindow()}
          className="pointer-events-auto flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-white/80 hover:bg-white/15 hover:text-white"
        >
          <Icon name="monitor" size={14} />
          Вернуть
        </button>
      </div>
    </div>
  );
}
