import { useCallback, useEffect, useRef, useState } from "react";
import type { DisplayMode } from "../lib/renderSettings";
import { isTauri, tauriInvoke } from "../lib/tauriBridge";
import { Icon } from "./Icons";

export const PREVIEW_CHANNEL_NAME = "nodatu-preview";

export type PreviewChannelMessage =
  | { type: "ready" }
  | { type: "ack" }
  | { type: "closing" }
  | { type: "settings"; displayMode: DisplayMode; transparent: boolean }
  | { type: "rtc-offer"; sdp: string; displayMode: DisplayMode; transparent: boolean }
  | { type: "rtc-answer"; sdp: string }
  | { type: "rtc-ice"; from: "sender" | "receiver"; candidate: RTCIceCandidateInit }
  | {
      type: "frame";
      buffer: ArrayBuffer;
      mime: string;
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

  const scale = Math.min(viewW / srcW, viewH / srcH);
  const dw = srcW * scale;
  const dh = srcH * scale;
  ctx.drawImage(bitmap, (viewW - dw) / 2, (viewH - dh) / 2, dw, dh);
}

function objectFitFor(displayMode: DisplayMode): "contain" | "cover" | "none" {
  return displayMode === "fit" ? "contain" : displayMode === "fill" ? "cover" : "none";
}

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

export function DetachedPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [hasFrame, setHasFrame] = useState(false);
  const [mode, setMode] = useState<"idle" | "video" | "canvas">("idle");
  const [transparent, setTransparent] = useState(false);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("fit");
  const [fullscreen, setFullscreen] = useState(false);
  const [fps, setFps] = useState(0);

  const hasFrameRef = useRef(false);
  const transparentRef = useRef(false);
  const displayModeRef = useRef<DisplayMode>("fit");
  const fullscreenRef = useRef(false);
  const modeRef = useRef<"idle" | "video" | "canvas">("idle");
  const lastFrameRef = useRef<{ bitmap: ImageBitmap; displayMode: DisplayMode } | null>(null);
  const frameCounterRef = useRef(0);

  const setHasFrameSafe = useCallback((next: boolean) => {
    if (hasFrameRef.current === next) return;
    hasFrameRef.current = next;
    setHasFrame(next);
  }, []);

  const setTransparentSafe = useCallback((next: boolean) => {
    if (transparentRef.current === next) return;
    transparentRef.current = next;
    setTransparent(next);
  }, []);

  const setDisplayModeSafe = useCallback((next: DisplayMode) => {
    if (displayModeRef.current === next) return;
    displayModeRef.current = next;
    setDisplayMode(next);
  }, []);

  const setModeSafe = useCallback((next: "idle" | "video" | "canvas") => {
    if (modeRef.current === next) return;
    modeRef.current = next;
    setMode(next);
  }, []);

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

  useEffect(() => {
    document.title = "NodaTU · Просмотр";
    document.documentElement.style.background = "#050607";
    document.body.style.background = "#050607";
    document.body.style.margin = "0";
    document.body.style.overflow = "hidden";

    const channel = new BroadcastChannel(PREVIEW_CHANNEL_NAME);
    channelRef.current = channel;

    let disposed = false;
    let pc: RTCPeerConnection | null = null;
    let pendingIce: RTCIceCandidateInit[] = [];
    let rvfcHandle: number | null = null;
    let activeVideo: VideoWithRvfc | null = null;

    const stopVideoFpsCounter = () => {
      if (activeVideo && rvfcHandle !== null && typeof activeVideo.cancelVideoFrameCallback === "function") {
        activeVideo.cancelVideoFrameCallback(rvfcHandle);
      }
      rvfcHandle = null;
      activeVideo = null;
    };

    const startVideoFpsCounter = (video: VideoWithRvfc) => {
      stopVideoFpsCounter();
      if (typeof video.requestVideoFrameCallback !== "function") return;
      activeVideo = video;
      const tick = () => {
        if (disposed || activeVideo !== video) return;
        frameCounterRef.current += 1;
        rvfcHandle = video.requestVideoFrameCallback!(tick);
      };
      rvfcHandle = video.requestVideoFrameCallback(tick);
    };

    const closePc = () => {
      stopVideoFpsCounter();
      if (pc) {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.close();
        pc = null;
      }
      pendingIce = [];
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const handleRtcOffer = async (offer: Extract<PreviewChannelMessage, { type: "rtc-offer" }>) => {
      if (typeof RTCPeerConnection === "undefined") return;
      closePc();
      setDisplayModeSafe(offer.displayMode);
      setTransparentSafe(offer.transparent);

      const peer = new RTCPeerConnection({ iceServers: [] });
      pc = peer;

      peer.onicecandidate = (event) => {
        if (disposed || pc !== peer || !event.candidate) return;
        const msg: PreviewChannelMessage = {
          type: "rtc-ice",
          from: "receiver",
          candidate: event.candidate.toJSON(),
        };
        try {
          channel.postMessage(msg);
        } catch {
          // Ignore closed channel
        }
      };

      peer.ontrack = (event) => {
        if (disposed || pc !== peer) return;
        const stream = event.streams[0] ?? new MediaStream([event.track]);
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => undefined);
        startVideoFpsCounter(video as VideoWithRvfc);
        setModeSafe("video");
        setHasFrameSafe(true);
      };

      peer.onconnectionstatechange = () => {
        if (disposed || pc !== peer) return;
        if (peer.connectionState === "failed" || peer.connectionState === "closed") {
          setModeSafe(lastFrameRef.current ? "canvas" : "idle");
          stopVideoFpsCounter();
        }
      };

      try {
        await peer.setRemoteDescription({ type: "offer", sdp: offer.sdp });
        if (disposed || pc !== peer) return;
        for (const candidate of pendingIce.splice(0)) {
          await peer.addIceCandidate(candidate).catch(() => undefined);
        }
        const answer = await peer.createAnswer();
        if (disposed || pc !== peer) return;
        await peer.setLocalDescription(answer);
        if (disposed || pc !== peer || !answer.sdp) return;
        channel.postMessage({ type: "rtc-answer", sdp: answer.sdp } satisfies PreviewChannelMessage);
      } catch {
        if (pc === peer) closePc();
      }
    };

    const isVideoActive = () => modeRef.current === "video";

    const handleFrame = async (msg: Extract<PreviewChannelMessage, { type: "frame" }>) => {
      if (isVideoActive()) {
        channel.postMessage({ type: "ack" } satisfies PreviewChannelMessage);
        return;
      }
      try {
        if (typeof createImageBitmap !== "function") return;
        const blob = new Blob([msg.buffer], { type: msg.mime || "image/jpeg" });
        const bitmap = await createImageBitmap(blob);
        if (disposed || isVideoActive()) {
          bitmap.close();
          return;
        }
        const prev = lastFrameRef.current?.bitmap;
        lastFrameRef.current = { bitmap, displayMode: msg.displayMode };
        if (prev) prev.close();
        setDisplayModeSafe(msg.displayMode);
        setTransparentSafe(msg.transparent);
        setModeSafe("canvas");
        setHasFrameSafe(true);
        frameCounterRef.current += 1;
        renderCurrent();
      } finally {
        if (!disposed) {
          channel.postMessage({ type: "ack" } satisfies PreviewChannelMessage);
        }
      }
    };

    channel.onmessage = (event: MessageEvent<PreviewChannelMessage>) => {
      const msg = event.data;
      if (!msg || disposed) return;
      if (msg.type === "settings") {
        setDisplayModeSafe(msg.displayMode);
        setTransparentSafe(msg.transparent);
        if (lastFrameRef.current) {
          lastFrameRef.current = { ...lastFrameRef.current, displayMode: msg.displayMode };
          if (modeRef.current === "canvas") renderCurrent();
        }
        return;
      }
      if (msg.type === "rtc-offer") {
        void handleRtcOffer(msg);
        return;
      }
      if (msg.type === "rtc-ice" && msg.from === "sender") {
        if (pc && pc.remoteDescription) {
          void pc.addIceCandidate(msg.candidate).catch(() => undefined);
        } else {
          pendingIce.push(msg.candidate);
        }
        return;
      }
      if (msg.type === "frame") {
        void handleFrame(msg);
      }
    };

    const notifyReady = () => {
      if (!disposed) channel.postMessage({ type: "ready" } satisfies PreviewChannelMessage);
    };
    const notifyClosing = () => {
      channel.postMessage({ type: "closing" } satisfies PreviewChannelMessage);
    };

    const onResize = () => {
      if (modeRef.current === "canvas") renderCurrent();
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

    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pagehide", notifyClosing);
    window.addEventListener("beforeunload", notifyClosing);

    let lastFpsSample = performance.now();
    const fpsTimer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.max(1, now - lastFpsSample);
      const measured = Math.round((frameCounterRef.current * 1000) / elapsed);
      frameCounterRef.current = 0;
      lastFpsSample = now;
      setFps(measured);
    }, 500);

    notifyReady();
    const retry = window.setInterval(() => {
      if (!hasFrameRef.current) notifyReady();
    }, 500);

    return () => {
      disposed = true;
      window.clearInterval(fpsTimer);
      window.clearInterval(retry);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pagehide", notifyClosing);
      window.removeEventListener("beforeunload", notifyClosing);
      notifyClosing();
      closePc();
      channel.close();
      channelRef.current = null;
      lastFrameRef.current?.bitmap.close();
      lastFrameRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        data-preview-video
        className={`block h-full w-full ${mode === "video" ? "opacity-100" : "pointer-events-none absolute inset-0 opacity-0"}`}
        style={{ objectFit: objectFitFor(displayMode), objectPosition: "center" }}
      />
      <canvas
        ref={canvasRef}
        data-preview-canvas
        className={`block h-full w-full ${mode === "canvas" ? "opacity-100" : "pointer-events-none absolute inset-0 opacity-0"}`}
      />

      {!hasFrame && (
        <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center gap-2 text-white/75">
          <span className="font-mono text-xs uppercase tracking-[0.18em]">NodaTU · Просмотр</span>
          <span className="text-xs">Ожидание кадров из основного окна…</span>
        </div>
      )}

      <div className="pointer-events-none fixed right-3 top-3 flex items-center gap-1 rounded-lg border border-white/15 bg-black/65 p-1 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100">
        <span data-preview-fps className="px-2 font-mono text-[11px] tabular-nums text-[var(--accent)]">
          {fps} fps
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
