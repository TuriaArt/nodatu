import { previewFrame as fitPreviewFrame, type PreviewFrame } from "../lib/previewFrame";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { Graph, RenderSettings } from "../lib/types";
import { DEFAULT_RENDER_SETTINGS, DISPLAY_MODES, FRAME_RATIOS, FRAME_RESOLUTIONS, frameSize, normalizedPreviewSize, type DisplayMode, type FrameRatio, type FrameResolution } from "../lib/renderSettings";
import { GraphRenderer, type RenderHandle } from "./GraphRenderer";
import { Icon } from "./Icons";
import { CornerBracket } from "./PanelHandles";
import { PREVIEW_CHANNEL_NAME, type PreviewChannelMessage } from "./DetachedPreview";
import { isTauri, tauriInvoke } from "../lib/tauriBridge";

interface RenderViewProps {
  graph: Graph;
  previewFrame: PreviewFrame | null;
  onPreviewFrameChange: (frame: PreviewFrame) => void;
  visible: boolean;
  inspectionActive: boolean;
  settings: RenderSettings;
  onSettingsChange: (settings: RenderSettings) => void;
  targetFps?: number;
  playing: boolean;
  onTogglePlay: () => void;
  title: string;
  renderRef: RefObject<RenderHandle | null>;
  onSnapshot: () => void;
  onToast: (message: string) => void;
  presenting: boolean;
  onTogglePresenting: (value: boolean) => void;
  /** Increment to start recording the output window from another panel. */
  recordSignal?: number;
  onRecordingChange: (recording: boolean) => void;
  layerFeedback?: { label: string; detail: string } | null;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Direction = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const MIN_W = 320;
const MIN_H = 200;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const formatTime = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const CHECKER =
  "linear-gradient(45deg, #1b1e1d 25%, transparent 25%), linear-gradient(-45deg, #1b1e1d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1e1d 75%), linear-gradient(-45deg, transparent 75%, #1b1e1d 75%)";

const HANDLE_STYLE: Record<Direction, { className: string; cursor: string }> = {
  n: { className: "left-3 right-3 -top-1 h-2.5", cursor: "ns-resize" },
  s: { className: "left-3 right-3 -bottom-1 h-2.5", cursor: "ns-resize" },
  e: { className: "top-3 bottom-3 -right-1 w-2.5", cursor: "ew-resize" },
  w: { className: "top-3 bottom-3 -left-1 w-2.5", cursor: "ew-resize" },
  ne: { className: "-right-1.5 -top-1.5 h-3.5 w-3.5", cursor: "nesw-resize" },
  nw: { className: "-left-1.5 -top-1.5 h-3.5 w-3.5", cursor: "nwse-resize" },
  se: { className: "-right-1.5 -bottom-1.5 h-3.5 w-3.5", cursor: "nwse-resize" },
  sw: { className: "-left-1.5 -bottom-1.5 h-3.5 w-3.5", cursor: "nesw-resize" },
};

export function RenderView({
  graph,
  previewFrame,
  onPreviewFrameChange,
  visible,
  inspectionActive,
  settings,
  onSettingsChange,
  targetFps = 60,
  playing,
  onTogglePlay,
  title,
  renderRef,
  onSnapshot,
  onToast,
  presenting,
  onTogglePresenting,
  recordSignal = 0,
  onRecordingChange,
  layerFeedback,
}: RenderViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(Boolean(previewFrame));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [box, setBox] = useState<Box>(() => fitPreviewFrame(window.innerWidth, window.innerHeight, previewFrame));
  const boxRef = useRef(box);
  boxRef.current = box;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordTime, setRecordTime] = useState(0);
  const [recordingFrame, setRecordingFrame] = useState<{ width: number; height: number } | null>(null);
  const [pipOpen, setPipOpen] = useState(false);
  const pipRef = useRef<{ win: Window; stream: MediaStream; video: HTMLVideoElement } | null>(null);
  const tauriPreviewRef = useRef<{
    channel: BroadcastChannel;
    pc: RTCPeerConnection | null;
    stream: MediaStream | null;
    rafId: number;
    pollId: number;
    fallbackTimer: number;
    pendingIce: RTCIceCandidateInit[];
    active: boolean;
    rtcConnected: boolean;
    fallbackActive: boolean;
    inFlight: boolean;
    inFlightSince: number;
    scratchCanvas: HTMLCanvasElement | null;
  } | null>(null);
  const pipRequest = useRef(0);
  const pipPending = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const dimensions = recordingFrame ?? frameSize(settings.aspectRatio, settings.resolution);

  const closePip = useCallback(() => {
    pipRequest.current += 1;
    const tauriPreview = tauriPreviewRef.current;
    if (tauriPreview) {
      tauriPreview.active = false;
      tauriPreviewRef.current = null;
      if (tauriPreview.rafId) cancelAnimationFrame(tauriPreview.rafId);
      if (tauriPreview.pollId) window.clearInterval(tauriPreview.pollId);
      if (tauriPreview.fallbackTimer) window.clearTimeout(tauriPreview.fallbackTimer);
      if (tauriPreview.pc) {
        tauriPreview.pc.onicecandidate = null;
        tauriPreview.pc.onconnectionstatechange = null;
        tauriPreview.pc.close();
        tauriPreview.pc = null;
      }
      if (tauriPreview.stream) {
        tauriPreview.stream.getTracks().forEach((track) => track.stop());
        tauriPreview.stream = null;
      }
      tauriPreview.scratchCanvas = null;
      tauriPreview.channel.close();
      if (isTauri()) void tauriInvoke("close_preview_window").catch(() => undefined);
    }
    const pip = pipRef.current;
    if (pip) {
      pipRef.current = null;
      pip.stream.getTracks().forEach((track) => track.stop());
      pip.video.srcObject = null;
      if (!pip.win.closed) pip.win.close();
    }
    setPipOpen(false);
  }, []);

  useEffect(() => () => { closePip(); }, [closePip]);
  useEffect(() => {
    if (pipRef.current) pipRef.current.video.style.objectFit = settings.displayMode === "fit" ? "contain" : settings.displayMode === "fill" ? "cover" : "none";
    const tauriPreview = tauriPreviewRef.current;
    if (tauriPreview?.active) {
      try {
        tauriPreview.channel.postMessage({
          type: "settings",
          displayMode: settings.displayMode,
          transparent: settings.transparency,
        } satisfies PreviewChannelMessage);
      } catch {
        // Ignore closed channel
      }
    }
  }, [settings.displayMode, settings.transparency]);

  const startTauriPreview = useCallback(async () => {
    const request = ++pipRequest.current;
    const w = Math.max(640, Math.round(boxRef.current.w * 2));
    const h = Math.max(360, Math.round(boxRef.current.h * 2));
    const channel = new BroadcastChannel(PREVIEW_CHANNEL_NAME);
    const session: NonNullable<typeof tauriPreviewRef.current> = {
      channel,
      pc: null,
      stream: null,
      rafId: 0,
      pollId: 0,
      fallbackTimer: 0,
      pendingIce: [],
      active: true,
      rtcConnected: false,
      fallbackActive: false,
      inFlight: false,
      inFlightSince: 0,
      scratchCanvas: null,
    };
    tauriPreviewRef.current = session;

    let lastSent = 0;
    const stopFallback = () => {
      session.fallbackActive = false;
      if (session.rafId) {
        cancelAnimationFrame(session.rafId);
        session.rafId = 0;
      }
      session.inFlight = false;
    };

    const stopRtc = () => {
      session.rtcConnected = false;
      if (session.fallbackTimer) {
        window.clearTimeout(session.fallbackTimer);
        session.fallbackTimer = 0;
      }
      if (session.pc) {
        session.pc.onicecandidate = null;
        session.pc.onconnectionstatechange = null;
        session.pc.close();
        session.pc = null;
      }
      if (session.stream) {
        session.stream.getTracks().forEach((track) => track.stop());
        session.stream = null;
      }
      session.pendingIce = [];
    };

    const sendFallbackFrame = () => {
      if (!session.active || !session.fallbackActive || session.rtcConnected) return;
      const now = performance.now();
      // Watchdog prevents permanent stalls if an ack is dropped or delayed.
      if (session.inFlight && now - session.inFlightSince < 220) return;
      const canvas = renderRef.current?.getCanvas();
      if (!canvas || !canvas.width || !canvas.height) return;

      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
      const tw = Math.max(1, Math.round(canvas.width * scale));
      const th = Math.max(1, Math.round(canvas.height * scale));
      let scratch = session.scratchCanvas;
      if (!scratch) {
        scratch = document.createElement("canvas");
        session.scratchCanvas = scratch;
      }
      if (scratch.width !== tw || scratch.height !== th) {
        scratch.width = tw;
        scratch.height = th;
      }
      const sctx = scratch.getContext("2d");
      if (!sctx) return;
      sctx.clearRect(0, 0, tw, th);
      sctx.drawImage(canvas, 0, 0, tw, th);

      const currentSettings = settingsRef.current;
      const mime = currentSettings.transparency ? "image/webp" : "image/jpeg";
      const quality = currentSettings.transparency ? 0.78 : 0.72;
      session.inFlight = true;
      session.inFlightSince = now;

      scratch.toBlob(
        (blob) => {
          if (!session.active || !session.fallbackActive || session.rtcConnected || !blob) {
            session.inFlight = false;
            return;
          }
          void blob
            .arrayBuffer()
            .then((buffer) => {
              if (!session.active || !session.fallbackActive || session.rtcConnected) {
                session.inFlight = false;
                return;
              }
              const msg: PreviewChannelMessage = {
                type: "frame",
                buffer,
                mime,
                width: tw,
                height: th,
                displayMode: currentSettings.displayMode,
                transparent: currentSettings.transparency,
              };
              try {
                channel.postMessage(msg);
              } catch {
                session.inFlight = false;
              }
            })
            .catch(() => {
              session.inFlight = false;
            });
        },
        mime,
        quality,
      );
    };

    const fallbackLoop = (now: number) => {
      if (!session.active || !session.fallbackActive || session.rtcConnected) {
        session.rafId = 0;
        return;
      }
      if (now - lastSent >= 16) {
        lastSent = now;
        sendFallbackFrame();
      }
      session.rafId = requestAnimationFrame(fallbackLoop);
    };

    const startFallback = () => {
      if (!session.active || session.rtcConnected || session.fallbackActive) return;
      session.fallbackActive = true;
      lastSent = 0;
      sendFallbackFrame();
      if (!session.rafId) session.rafId = requestAnimationFrame(fallbackLoop);
    };

    const startRtcOffer = async () => {
      const canvas = renderRef.current?.getCanvas();
      if (
        !session.active ||
        !canvas ||
        typeof RTCPeerConnection === "undefined" ||
        typeof canvas.captureStream !== "function"
      ) {
        startFallback();
        return;
      }

      stopRtc();
      try {
        const stream = canvas.captureStream(60);
        const track = stream.getVideoTracks()[0];
        if (!track) {
          stream.getTracks().forEach((t) => t.stop());
          startFallback();
          return;
        }
        if ("contentHint" in track) {
          try {
            track.contentHint = "motion";
          } catch {
            // Optional hint
          }
        }
        const pc = new RTCPeerConnection({ iceServers: [] });
        session.stream = stream;
        session.pc = pc;
        const sender = pc.addTrack(track, stream);

        pc.onicecandidate = (event) => {
          if (!session.active || session.pc !== pc || !event.candidate) return;
          try {
            channel.postMessage({
              type: "rtc-ice",
              from: "sender",
              candidate: event.candidate.toJSON(),
            } satisfies PreviewChannelMessage);
          } catch {
            // Ignore closed channel
          }
        };

        pc.onconnectionstatechange = () => {
          if (!session.active || session.pc !== pc) return;
          if (pc.connectionState === "connected") {
            session.rtcConnected = true;
            if (session.fallbackTimer) {
              window.clearTimeout(session.fallbackTimer);
              session.fallbackTimer = 0;
            }
            stopFallback();
            try {
              const params = sender.getParameters();
              if (params.encodings && params.encodings.length > 0) {
                params.encodings[0].maxBitrate = 16_000_000;
                params.encodings[0].maxFramerate = 60;
                void sender.setParameters(params).catch(() => undefined);
              }
            } catch {
              // Optional bitrate tuning
            }
            renderRef.current?.refresh();
          } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
            session.rtcConnected = false;
            startFallback();
          }
        };

        const offer = await pc.createOffer();
        if (!session.active || session.pc !== pc || !offer.sdp) return;
        await pc.setLocalDescription(offer);
        if (!session.active || session.pc !== pc) return;
        const currentSettings = settingsRef.current;
        channel.postMessage({
          type: "rtc-offer",
          sdp: offer.sdp,
          displayMode: currentSettings.displayMode,
          transparent: currentSettings.transparency,
        } satisfies PreviewChannelMessage);
        renderRef.current?.refresh();

        session.fallbackTimer = window.setTimeout(() => {
          if (session.active && !session.rtcConnected) startFallback();
        }, 1200);
      } catch {
        stopRtc();
        startFallback();
      }
    };

    channel.onmessage = (event: MessageEvent<PreviewChannelMessage>) => {
      const msg = event.data;
      if (!msg || !session.active) return;
      if (msg.type === "ack") {
        session.inFlight = false;
      } else if (msg.type === "ready") {
        renderRef.current?.refresh();
        void startRtcOffer();
      } else if (msg.type === "rtc-answer") {
        const pc = session.pc;
        if (!pc) return;
        void pc
          .setRemoteDescription({ type: "answer", sdp: msg.sdp })
          .then(async () => {
            if (!session.active || session.pc !== pc) return;
            for (const candidate of session.pendingIce.splice(0)) {
              await pc.addIceCandidate(candidate).catch(() => undefined);
            }
          })
          .catch(() => {
            if (session.active && !session.rtcConnected) startFallback();
          });
      } else if (msg.type === "rtc-ice" && msg.from === "receiver") {
        const pc = session.pc;
        if (pc && pc.remoteDescription) {
          void pc.addIceCandidate(msg.candidate).catch(() => undefined);
        } else {
          session.pendingIce.push(msg.candidate);
        }
      } else if (msg.type === "closing") {
        closePip();
      }
    };

    try {
      await tauriInvoke("open_preview_window", { width: w, height: h });
      if (request !== pipRequest.current || !session.active) return;
      setPipOpen(true);
      renderRef.current?.refresh();
      session.pollId = window.setInterval(async () => {
        if (!session.active) return;
        try {
          const open = await tauriInvoke<boolean>("is_preview_window_open");
          if (!open && session.active) closePip();
        } catch {
          // Ignore transient poll errors
        }
      }, 1500);
      onToast("Окно просмотра вынесено — перетащите на другой монитор (F11 для полного экрана)");
    } catch (error) {
      if (tauriPreviewRef.current === session) closePip();
      onToast(error instanceof Error ? error.message : "Не удалось открыть отдельное окно просмотра");
    }
  }, [closePip, onToast, renderRef]);

  const openPip = async () => {
    if (pipRef.current || tauriPreviewRef.current) { closePip(); return; }
    if (pipPending.current) return;
    if (isTauri()) {
      pipPending.current = true;
      try {
        await startTauriPreview();
      } finally {
        pipPending.current = false;
      }
      return;
    }
    const canvas = renderRef.current?.getCanvas();
    if (!canvas || typeof canvas.captureStream !== "function") { onToast("Не удалось открыть отдельное окно: захват кадра недоступен"); return; }
    const api = (window as Window & { documentPictureInPicture?: { requestWindow: (options: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
    const request = ++pipRequest.current;
    pipPending.current = true;
    let pipWindow: Window | null = null;
    let stream: MediaStream | null = null;
    try {
      if (api && window.isSecureContext) {
        pipWindow = await api.requestWindow({ width: Math.round(box.w), height: Math.round(box.h) });
      } else {
        pipWindow = window.open("", "nodatu-preview", `popup=yes,width=${Math.round(box.w)},height=${Math.round(box.h)},menubar=no,toolbar=no,location=no,status=no,resizable=yes`);
        if (!pipWindow) throw new Error("Браузер заблокировал всплывающее окно");
      }
      if (request !== pipRequest.current) { pipWindow.close(); return; }
      stream = canvas.captureStream(30);
      const video = pipWindow.document.createElement("video");
      video.muted = true; video.autoplay = true; video.playsInline = true;
      video.style.cssText = `width:100%;height:100%;display:block;object-position:center;object-fit:${settings.displayMode === "fit" ? "contain" : settings.displayMode === "fill" ? "cover" : "none"}`;
      pipWindow.document.title = "NodaTU · Рендер";
      pipWindow.document.body.style.cssText = "margin:0;width:100vw;height:100vh;overflow:hidden;background:#050607";
      pipWindow.document.body.append(video);
      video.srcObject = stream;
      renderRef.current?.refresh();
      pipRef.current = { win: pipWindow, stream, video };
      pipWindow.addEventListener("pagehide", () => { if (pipRef.current?.win === pipWindow) closePip(); }, { once: true });
      setPipOpen(true);
      await video.play();
    } catch (error) {
      if (pipRef.current) closePip(); else { stream?.getTracks().forEach((track) => track.stop()); pipWindow?.close(); }
      onToast(error instanceof Error ? `Не удалось открыть отдельное окно: ${error.message}` : "Не удалось открыть отдельное окно");
    } finally { pipPending.current = false; }
  };

  const normalizeBox = () => {
    const host = hostRef.current;
    const maxWidth = Math.max(1, (host?.clientWidth ?? window.innerWidth) - box.x - 8);
    const maxHeight = Math.max(1, (host?.clientHeight ?? window.innerHeight) - box.y - 8);
    const next = { ...box, ...normalizedPreviewSize(box.w, box.h, settings.aspectRatio, maxWidth, maxHeight) };
    boxRef.current = next;
    setBox(next);
    movedRef.current = true;
    onPreviewFrameChange(next);
  };

  const pickMimeType = () => {
    if (typeof MediaRecorder === "undefined") return "";
    const types = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
    return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
  };

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const startRecording = useCallback(() => {
    // Wait for onstop cleanup before starting another recorder.
    if (recorderRef.current) return;
    if (typeof MediaRecorder === "undefined") {
      onToast("Браузер не поддерживает запись видео");
      return;
    }
    const canvas = renderRef.current?.getCanvas?.() ?? null;
    if (!canvas) {
      onToast("Окно вывода скрыто — добавьте узел-источник и запустите рендер");
      return;
    }
    let pendingStream: MediaStream | null = null;
    try {
      const stream = canvas.captureStream(60);
      pendingStream = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 12_000_000,
      });
      chunksRef.current = [];
      streamRef.current = stream;
      pendingStream = null;
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || "video/webm" });
        chunksRef.current = [];
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        onRecordingChange(false);
        setRecordingFrame(null);
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = `${title.toLowerCase().replace(/\s+/g, "-") || "nodatu"}-${Date.now()}.webm`;
          anchor.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          onToast(`Видео сохранено · ${(blob.size / 1024 / 1024).toFixed(1)} МБ, ${formatTime(recordTimeRef.current)}`);
        } else {
          onToast("Запись пустая — окно вывода не рисовало кадры");
        }
        recordTimeRef.current = 0;
        setRecordTime(0);
      };
      recorder.start(250);
      renderRef.current?.refresh();
      setRecordingFrame({ width: canvas.width, height: canvas.height });
      recordTimeRef.current = 0;
      setRecordTime(0);
      setRecording(true);
      onRecordingChange(true);
      onToast("Идёт запись окна вывода · 60 fps, высокий битрейт");
    } catch (error) {
      pendingStream?.getTracks().forEach((track) => track.stop());
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      onToast(error instanceof Error ? `Не удалось начать запись: ${error.message}` : "Не удалось начать запись");
    }
  }, [onRecordingChange, onToast, renderRef, title]);

  // Keep a synchronous copy of the timer for filenames inside onstop.
  const recordTimeRef = useRef(0);
  useEffect(() => {
    recordTimeRef.current = recordTime;
  }, [recordTime]);

  useEffect(() => {
    const position = () => {
      const host = hostRef.current;
      const width = host?.clientWidth || window.innerWidth;
      const height = host?.clientHeight || window.innerHeight;
      setBox((current) => fitPreviewFrame(width, height, movedRef.current ? current : null));
    };
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setRecordTime((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const beginDrag = (event: ReactPointerEvent, mode: "move" | Direction) => {
    event.preventDefault();
    event.stopPropagation();
    const start = { x: event.clientX, y: event.clientY, box };
    movedRef.current = true;
    const host = hostRef.current;
    const hostW = host?.clientWidth ?? window.innerWidth;
    const hostH = host?.clientHeight ?? window.innerHeight;
    const minW = Math.min(MIN_W, Math.max(1, hostW - 16));
    const minH = Math.min(MIN_H, Math.max(1, hostH - 72));
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (mode === "move") {
        const next = {
          ...start.box,
          x: clamp(start.box.x + dx, 8, Math.max(8, hostW - start.box.w - 8)),
          y: clamp(start.box.y + dy, 64, Math.max(64, hostH - start.box.h - 8)),
        };
        boxRef.current = next;
        setBox(next);
        return;
      }
      let { x, y, w, h } = start.box;
      if (mode.includes("e")) w = clamp(start.box.w + dx, Math.min(minW, hostW - start.box.x - 8), hostW - start.box.x - 8);
      if (mode.includes("w")) {
        const right = start.box.x + start.box.w;
        x = clamp(start.box.x + dx, 8, right - minW);
        w = right - x;
      }
      if (mode.includes("s")) h = clamp(start.box.h + dy, Math.min(minH, hostH - start.box.y - 8), hostH - start.box.y - 8);
      if (mode.includes("n")) {
        const bottom = start.box.y + start.box.h;
        y = clamp(start.box.y + dy, 64, bottom - minH);
        h = bottom - y;
      }
      boxRef.current = { x, y, w, h };
      setBox(boxRef.current);
    };
    const onUp = () => {
      onPreviewFrameChange(boxRef.current);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const toggleRecording = () => {
    if (recording) stopRecording();
    else startRecording();
  };

  useEffect(() => {
    if (!recordSignal) return;
    if (!visible) {
      onToast("Окно вывода скрыто — добавьте узел-источник");
      return;
    }
    startRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordSignal]);

  useEffect(() => () => stopRecording(), [stopRecording]);
  useEffect(() => {
    if (!visible || presenting) {
      closePip();
      stopRecording();
    }
  }, [visible, presenting, closePip, stopRecording]);

  const renderer = (className: string) => (
    <GraphRenderer graph={graph} playing={playing} speed={settings.speed} transparent={settings.transparency} width={dimensions.width} height={dimensions.height} displayMode={settings.displayMode} targetFps={targetFps} ref={renderRef} className={className} />
  );

  const controlButtons = (
    <>
      <button type="button" title="Сохранить кадр" onClick={onSnapshot} className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white">
        <Icon name="camera" size={15} />
      </button>
      <button
        type="button"
        title={recording ? "Остановить запись" : "Записать видео"}
        aria-label={recording ? "Остановить запись окна вывода" : "Записать окно вывода"}
        data-render-record
        onClick={toggleRecording}
        className={`relative grid h-7 w-7 place-items-center rounded-md transition hover:bg-white/10 ${recording ? "text-red-400" : "text-white/65 hover:text-white"}`}
      >
        <Icon name="record" size={recording ? 11 : 14} />
        {recording && <span className="absolute inset-0 animate-ping rounded-md border border-red-500/40" />}
      </button>
      <button
        type="button"
        title={pipOpen ? "Вернуть окно рендера" : "Вынести в отдельное окно"}
        aria-label={pipOpen ? "Вернуть окно рендера" : "Вынести в отдельное окно"}
        onClick={() => void openPip()}
        className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="monitor" size={15} />
      </button>
      <button
        type="button"
        title="На весь экран"
        onClick={() => { if (pipOpen) { onToast("Сначала верните отдельное окно рендера"); return; } if (recording) { onToast("Сначала остановите запись"); return; } onTogglePresenting(true); }}
        className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="fullscreen" size={15} />
      </button>
      <button type="button" title="Нормализовать размер окна" aria-label="Нормализовать размер окна" onClick={normalizeBox} className="grid h-7 w-7 place-items-center rounded-md text-white/65 hover:bg-white/10 hover:text-white"><Icon name="refresh" size={14} /></button>
      <span className="font-mono text-[10px] text-white/60" data-render-size>{Math.round(box.w)}×{Math.round(box.h)}</span>
      <span className="mx-0.5 h-4 w-px bg-white/15" />
      <button
        type="button"
        title="Настройки рендера"
        onClick={() => setSettingsOpen((value) => !value)}
        className={`grid h-7 w-7 place-items-center rounded-md transition hover:bg-white/10 ${settingsOpen ? "bg-white/10 text-white" : "text-white/65 hover:text-white"}`}
      >
        <Icon name="sliders" size={15} />
      </button>
    </>
  );

  const settingsCard = (
    <div className="glass-panel absolute right-3 top-11 z-20 w-[min(252px,calc(100%-24px))] overflow-y-auto rounded-xl p-3.5" style={{ maxHeight: "calc(100% - 52px)" }} data-render-settings>
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/60">Настройки рендера</span>
        <button type="button" aria-label="Закрыть настройки рендера" className="ml-auto mr-2 text-white/40 hover:text-white" onClick={() => setSettingsOpen(false)}><Icon name="close" size={13} /></button>
        <button
          type="button"
          className="text-white/40 hover:text-white"
          onClick={() => {
            onSettingsChange(recording ? { ...DEFAULT_RENDER_SETTINGS, aspectRatio: settings.aspectRatio, resolution: settings.resolution } : DEFAULT_RENDER_SETTINGS);
            onToast("Настройки рендера сброшены");
          }}
          title="Сбросить"
        >
          <Icon name="refresh" size={13} />
        </button>
      </div>
      <label className="block">
        <div className="mb-1.5 flex items-center justify-between text-[12px]">
          <span className="text-white/60">Скорость времени</span>
          <span className="font-mono text-white/80">{settings.speed.toFixed(2)}×</span>
        </div>
        <input
          type="range"
          min={0}
          max={3}
          step={0.01}
          value={settings.speed}
          onChange={(event) => onSettingsChange({ ...settings, speed: Number(event.target.value) })}
          className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-[#a3f0b0]"
        />
      </label>
      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[12px] text-white/75">Прозрачный фон</p>
          <p className="text-[11px] text-white/45">Экспорт сохраняет альфа-канал.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.transparency}
          onClick={() => onSettingsChange({ ...settings, transparency: !settings.transparency })}
          className={`relative h-[17px] w-[30px] shrink-0 rounded-full border transition ${settings.transparency ? "border-[var(--accent)]/40 bg-[var(--accent)]/60" : "border-white/15 bg-white/10"}`}
        >
          <span className={`absolute top-[2.5px] h-[10px] w-[10px] rounded-full transition-all ${settings.transparency ? "left-[16px] bg-[#0c1a10]" : "left-[3px] bg-white/55"}`} />
        </button>
      </div>
      <label className="mt-3 flex items-center justify-between gap-3 text-[12px] text-white/75">
        Соотношение кадра
        <select aria-label="Соотношение кадра" disabled={recording} value={settings.aspectRatio} onChange={(e) => onSettingsChange({ ...settings, aspectRatio: e.target.value as FrameRatio })} className="rounded border border-white/15 bg-[#151817] p-1 text-white">{FRAME_RATIOS.map((ratio) => <option key={ratio} value={ratio}>{ratio}</option>)}</select>
      </label>
      <label className="mt-2 flex items-center justify-between gap-3 text-[12px] text-white/75">
        Разрешение (короткая сторона)
        <select aria-label="Разрешение кадра" disabled={recording} value={settings.resolution} onChange={(e) => onSettingsChange({ ...settings, resolution: Number(e.target.value) as FrameResolution })} className="rounded border border-white/15 bg-[#151817] p-1 text-white">{FRAME_RESOLUTIONS.map((resolution) => <option key={resolution} value={resolution}>{resolution} px</option>)}</select>
      </label>
      <label className="mt-2 flex items-center justify-between gap-3 text-[12px] text-white/75">
        Показ сцены
        <select aria-label="Показ сцены" value={settings.displayMode} onChange={(e) => onSettingsChange({ ...settings, displayMode: e.target.value as DisplayMode })} className="rounded border border-white/15 bg-[#151817] p-1 text-white">{DISPLAY_MODES.map((mode) => <option key={mode} value={mode}>{mode === "fit" ? "Вписать" : mode === "fill" ? "Растянуть" : "По центру"}</option>)}</select>
      </label>
      {recording && <p className="mt-1 text-[10px] text-white/50">Размер кадра меняется после остановки записи.</p>}
      <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-white/45">
        <span>
          {settings.aspectRatio} · {dimensions.width}×{dimensions.height}
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-1.5 w-1.5 rounded-full ${playing ? "bg-[var(--accent)] soft-pulse" : "bg-white/30"}`} />
          {playing ? "РЕНДЕР" : "ПАУЗА"}
        </span>
      </div>
      <button
        type="button"
        onClick={onTogglePlay}
        className="mt-3 flex h-7 w-full items-center justify-center gap-1.5 rounded-md border border-white/10 bg-white/[0.04] text-[12px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
      >
        <Icon name={playing ? "pause" : "play"} size={11} />
        {playing ? "Приостановить рендер" : "Продолжить рендер"}
      </button>
    </div>
  );

  const feedback = layerFeedback && (
    <div data-layer-feedback className="render-hover-control pointer-events-none absolute bottom-3 left-3 z-20 max-w-[calc(100%-24px)] rounded-md border border-white/10 bg-black/70 px-2.5 py-1.5 text-[12px] backdrop-blur">
      <p className="truncate text-white/85">{layerFeedback.label}</p>
      <p className="font-mono text-[11px] text-[var(--accent)]">{layerFeedback.detail}</p>
    </div>
  );

  if (presenting) {
    return (
      <div className="render-window fixed inset-0 z-[90] flex flex-col bg-black">
        <div
          className="relative flex-1 overflow-hidden"
          style={settings.transparency ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" } : undefined}
        >
          {renderer("h-full w-full")}

          {feedback}
          <div className="render-hover-control absolute right-5 top-5 flex items-center gap-1 rounded-lg border border-white/10 bg-black/55 p-1.5 backdrop-blur">
            <button type="button" onClick={onTogglePlay} title={playing ? "Пауза" : "Воспроизвести"} className="grid h-8 w-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white">
              <Icon name={playing ? "pause" : "play"} size={15} />
            </button>
            <button type="button" onClick={onSnapshot} title="Сохранить кадр" className="grid h-8 w-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white">
              <Icon name="camera" size={15} />
            </button>
            <button type="button" onClick={() => onTogglePresenting(false)} title="Выйти из презентации" className="grid h-8 w-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white">
              <Icon name="close" size={15} />
            </button>
          </div>

        </div>
      </div>
    );
  }


  if (!visible && !inspectionActive) return null;
  if (!visible) return <div aria-hidden="true" style={{ position: "fixed", width: box.w, height: box.h, opacity: 0.01, pointerEvents: "none" }}>{renderer("h-full w-full")}</div>;

  const handles = (Object.keys(HANDLE_STYLE) as Direction[]).map((direction) => (
    <div
      key={direction}
      data-render-resize={direction}
      role="presentation"
      onPointerDown={(event) => beginDrag(event, direction)}
      className={`absolute z-40 ${HANDLE_STYLE[direction].className}`}
      style={{ cursor: HANDLE_STYLE[direction].cursor }}
      title="Изменить размер"
    />
  ));

  return (
    <div ref={hostRef} className="pointer-events-none absolute inset-0 z-20" data-render-view>
      <div
        className={pipOpen ? "" : "render-window group pointer-events-auto absolute"}
        onPointerLeave={pipOpen ? undefined : () => setSettingsOpen(false)}
        style={
          pipOpen
            ? {
                position: "fixed",
                left: 0,
                top: 0,
                width: 2,
                height: 2,
                opacity: 0.01,
                pointerEvents: "none",
                overflow: "hidden",
              }
            : { left: box.x, top: box.y, width: box.w, height: box.h }
        }
      >
        <div
          className={
            pipOpen
              ? "h-full w-full"
              : "absolute inset-0 overflow-hidden rounded-[18px] border border-white/[0.16] bg-[#050607] shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(0,0,0,0.6)]"
          }
          style={
            !pipOpen && settings.transparency
              ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" }
              : undefined
          }
        >
          {renderer("h-full w-full")}

          {!pipOpen && feedback}

          {!pipOpen && (
            <>
              <div
                onPointerDown={(event) => beginDrag(event, "move")}
                title="Перетащите окно рендера"
                className="render-hover-control absolute left-1/2 top-1 z-30 flex h-4 w-12 -translate-x-1/2 cursor-grab items-center justify-center transition active:cursor-grabbing"
              >
                <span className="h-0.5 w-8 rounded-full bg-white/55" />
              </div>

              <div className="render-hover-control pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-end bg-gradient-to-b from-black/60 to-transparent p-2.5 pt-9 transition-opacity">
                <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/50 p-1 backdrop-blur">{controlButtons}</div>
              </div>

              {settingsOpen && settingsCard}
            </>
          )}
        </div>

        {!pipOpen && handles}
        {!pipOpen && (Object.keys(HANDLE_STYLE) as Direction[])
          .filter((direction) => direction.length === 2)
          .map((direction) => (
            <span
              key={`grip-${direction}`}
              aria-hidden="true"
              className={`pointer-events-none absolute z-30 grid h-3.5 w-3.5 place-items-center ${
                direction.includes("n") ? "-top-[5px]" : "-bottom-[5px]"
              } ${direction.includes("w") ? "-left-[5px]" : "-right-[5px]"}`}
            >
              <CornerBracket dir={direction} />
            </span>
          ))}
      </div>

      {pipOpen && (
        <div className="pointer-events-auto fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-xl border border-white/15 bg-[#0e1110]/90 px-3 py-2 text-[12px] text-white/90 shadow-2xl backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-[var(--accent)] soft-pulse" />
          <span>Просмотр вынесен</span>
          <button
            type="button"
            onClick={() => closePip()}
            className="ml-1 flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-1 text-[11px] text-white transition hover:bg-white/20"
          >
            <Icon name="monitor" size={12} />
            Вернуть
          </button>
        </div>
      )}
    </div>
  );
}
