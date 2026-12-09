import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { Graph, RenderSettings } from "../lib/types";
import { GraphRenderer, type RenderHandle } from "./GraphRenderer";
import { BrandMark, Icon } from "./Icons";
import { CornerBracket } from "./PanelHandles";

interface RenderViewProps {
  graph: Graph;
  visible: boolean;
  inspectionActive: boolean;
  settings: RenderSettings;
  onSettingsChange: (settings: RenderSettings) => void;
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
  visible,
  inspectionActive,
  settings,
  onSettingsChange,
  playing,
  onTogglePlay,
  title,
  renderRef,
  onSnapshot,
  onToast,
  presenting,
  onTogglePresenting,
  recordSignal = 0,
  layerFeedback,
}: RenderViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const movedRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const [box, setBox] = useState<Box>({ x: 400, y: 80, w: 860, h: 480 });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordTime, setRecordTime] = useState(0);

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
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;
    if (typeof MediaRecorder === "undefined") {
      onToast("Браузер не поддерживает запись видео");
      return;
    }
    const canvas = renderRef.current?.getCanvas?.() ?? null;
    if (!canvas) {
      onToast("Окно вывода скрыто — добавьте узел-источник и запустите рендер");
      return;
    }
    try {
      const stream = canvas.captureStream(60);
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        videoBitsPerSecond: 12_000_000,
      });
      chunksRef.current = [];
      streamRef.current = stream;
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
      recordTimeRef.current = 0;
      setRecordTime(0);
      setRecording(true);
      onToast("Идёт запись окна вывода · 60 fps, высокий битрейт");
    } catch (error) {
      onToast(error instanceof Error ? `Не удалось начать запись: ${error.message}` : "Не удалось начать запись");
    }
  }, [onToast, renderRef, title]);

  // Keep a synchronous copy of the timer for filenames inside onstop.
  const recordTimeRef = useRef(0);
  useEffect(() => {
    recordTimeRef.current = recordTime;
  }, [recordTime]);

  useEffect(() => {
    const position = () => {
      if (movedRef.current) return;
      const host = hostRef.current;
      if (!host) return;
      const vw = host.clientWidth;
      const vh = host.clientHeight;
      // Leave room for the 700×400 node library in the bottom-right corner.
      const libraryHeight = Math.min(400, vh - 78);
      const free = clamp(vh - libraryHeight - 122, 220, 540);
      if (vw < 780) {
        const w = vw - 24;
        setBox({ x: 12, y: 74, w, h: Math.min(w * 0.64, free) });
      } else if (vw < 1000) {
        const h = Math.min(free, 460);
        const w = Math.min(vw - 340, Math.max(300, h / 0.5625));
        setBox({ x: vw - w - 24, y: 80, w, h });
      } else {
        const h = free;
        const w = clamp(h / 0.5625, 460, 860);
        setBox({ x: Math.round(vw * 0.35), y: 80, w, h });
      }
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
    if (window.innerWidth < 780) return;
    event.preventDefault();
    event.stopPropagation();
    const start = { x: event.clientX, y: event.clientY, box };
    movedRef.current = true;
    const host = hostRef.current;
    const hostW = host?.clientWidth ?? window.innerWidth;
    const hostH = host?.clientHeight ?? window.innerHeight;
    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - start.x;
      const dy = moveEvent.clientY - start.y;
      if (mode === "move") {
        setBox({
          ...start.box,
          x: clamp(start.box.x + dx, 8, Math.max(8, hostW - start.box.w - 8)),
          y: clamp(start.box.y + dy, 64, Math.max(64, hostH - start.box.h - 8)),
        });
        return;
      }
      let { x, y, w, h } = start.box;
      if (mode.includes("e")) w = clamp(start.box.w + dx, MIN_W, hostW - start.box.x - 8);
      if (mode.includes("w")) {
        const right = start.box.x + start.box.w;
        x = clamp(start.box.x + dx, 8, right - MIN_W);
        w = right - x;
      }
      if (mode.includes("s")) h = clamp(start.box.h + dy, MIN_H, hostH - start.box.y - 8);
      if (mode.includes("n")) {
        const bottom = start.box.y + start.box.h;
        y = clamp(start.box.y + dy, 64, bottom - MIN_H);
        h = bottom - y;
      }
      setBox({ x, y, w, h });
    };
    const onUp = () => {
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

  const renderer = (className: string) => (
    <GraphRenderer graph={graph} playing={playing} speed={settings.speed} transparent={settings.transparency} ref={renderRef} className={className} />
  );

  const controlButtons = (
    <>
      <button type="button" title="Сохранить кадр" onClick={onSnapshot} className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white">
        <Icon name="camera" size={15} />
      </button>
      <button
        type="button"
        title={recording ? "Остановить запись" : "Записать видео"}
        onClick={toggleRecording}
        className={`relative grid h-7 w-7 place-items-center rounded-md transition hover:bg-white/10 ${recording ? "text-red-400" : "text-white/65 hover:text-white"}`}
      >
        <Icon name="record" size={recording ? 11 : 14} />
        {recording && <span className="absolute inset-0 animate-ping rounded-md border border-red-500/40" />}
      </button>
      <button
        type="button"
        title="Открыть на внешнем экране"
        onClick={() => onTogglePresenting(true)}
        className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="monitor" size={15} />
      </button>
      <button
        type="button"
        title="На весь экран"
        onClick={() => onTogglePresenting(true)}
        className="grid h-7 w-7 place-items-center rounded-md text-white/65 transition hover:bg-white/10 hover:text-white"
      >
        <Icon name="fullscreen" size={15} />
      </button>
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
    <div className="glass-panel absolute right-3 top-11 z-20 w-[252px] rounded-xl p-3.5" data-render-settings>
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/60">Настройки рендера</span>
        <button
          type="button"
          className="text-white/40 hover:text-white"
          onClick={() => {
            onSettingsChange({ speed: 1, transparency: false });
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
      <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-white/45">
        <span>
          16:9 · {Math.round(box.w)}×{Math.round(box.h)}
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
    <div data-layer-feedback className="pointer-events-none absolute bottom-14 left-3 z-20 max-w-[calc(100%-24px)] rounded-md border border-white/10 bg-black/70 px-2.5 py-1.5 text-[12px] backdrop-blur">
      <p className="truncate text-white/85">{layerFeedback.label}</p>
      <p className="font-mono text-[11px] text-[var(--accent)]">{layerFeedback.detail}</p>
    </div>
  );

  if (presenting) {
    return (
      <div className="fixed inset-0 z-[90] flex flex-col bg-black">
        <div
          className="relative flex-1 overflow-hidden"
          style={settings.transparency ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" } : undefined}
        >
          {renderer("h-full w-full")}

          {feedback}
          <div className="pointer-events-none absolute left-5 top-5 flex items-center gap-2 font-mono text-[10px] tracking-[0.12em] text-white/40">
            <BrandMark size={16} />
            {title.toUpperCase()} · ПРЕЗЕНТАЦИЯ
          </div>
          <div className="absolute right-5 top-5 flex items-center gap-1 rounded-lg border border-white/10 bg-black/55 p-1.5 backdrop-blur">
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
          <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/10 bg-black/50 px-4 py-2 backdrop-blur">
            <button type="button" onClick={onTogglePlay} className="text-white/80 hover:text-white">
              <Icon name={playing ? "pause" : "play"} size={13} />
            </button>
            <span className="font-mono text-[12px] text-white/70">{playing ? "Воспроизведение" : "Пауза"}</span>
            <span className="font-mono text-[11px] text-white/45">{title}</span>
          </div>
        </div>
      </div>
    );
  }


  if (!visible && !inspectionActive) return null;
  if (!visible) return <div aria-hidden="true" style={{ position: "fixed", width: box.w, height: box.h, opacity: 0, pointerEvents: "none" }}><GraphRenderer graph={graph} playing={playing} speed={settings.speed} transparent={settings.transparency} className="h-full w-full" /></div>;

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
        className="group pointer-events-auto absolute"
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      >
        <div
          className="absolute inset-0 overflow-hidden rounded-[18px] border border-white/[0.16] bg-[#050607] shadow-[0_40px_100px_-24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(0,0,0,0.6)]"
          style={
            settings.transparency
              ? { backgroundImage: CHECKER, backgroundSize: "24px 24px", backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0" }
              : undefined
          }
        >
          {renderer("h-full w-full")}

          {feedback}

          <div
            onPointerDown={(event) => beginDrag(event, "move")}
            title="Перетащите окно рендера"
            className="absolute left-2.5 top-2.5 z-30 flex h-5 w-9 cursor-grab items-center justify-center rounded-full border border-white/25 bg-[#141716]/85 backdrop-blur transition hover:border-white/50 active:cursor-grabbing"
          >
            <span className="h-1 w-4 rounded-full bg-white/60" />
          </div>

          <div className="pointer-events-none invisible absolute inset-x-0 top-0 z-20 flex items-start justify-between bg-gradient-to-b from-black/60 to-transparent p-2.5 pt-9 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100">
            <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/10 bg-black/45 px-2 py-1 backdrop-blur">
              <Icon name="activity" size={11} className="text-white/40" />
              <span className="font-mono text-[10px] tracking-[0.14em] text-white/70">РЕНДЕР</span>
              <span className={`h-1.5 w-1.5 rounded-full ${playing ? "bg-[var(--accent)] soft-pulse" : "bg-white/30"}`} />
            </div>
            <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-white/10 bg-black/50 p-1 backdrop-blur">{controlButtons}</div>
          </div>

            {settingsOpen && settingsCard}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between p-3">
            <span className="rounded-lg border border-white/10 bg-black/55 px-3 py-1.5 font-mono text-[11px] text-white/70 backdrop-blur">
              {Math.round(box.w)}×{Math.round(box.h)}
            </span>
            <div className="pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-black/65 p-1 pl-3 shadow-[0_12px_30px_-10px_rgba(0,0,0,.9)] backdrop-blur">
              <button
                type="button"
                onClick={toggleRecording}
                data-render-record
                aria-label={recording ? "Остановить запись окна вывода" : "Записать окно вывода"}
                title={recording ? "Остановить и скачать видео" : "Записать окно вывода в видео"}
                className="flex items-center gap-2 rounded-full px-1 py-0.5 transition hover:bg-white/[0.06]"
              >
                <span className="relative grid h-4 w-4 place-items-center">
                  {recording ? (
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-red-500" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,.6)]" />
                  )}
                </span>
                <span className="font-mono text-[12px] font-medium text-white/90">{recording ? formatTime(recordTime) : "Запись"}</span>
              </button>
              <span className="h-5 w-px bg-white/15" />
              <button
                type="button"
                onClick={() => setSettingsOpen((value) => !value)}
                aria-label="Настройки записи и рендера"
                title="Настройки рендера"
                className={`grid h-7 w-7 place-items-center rounded-full transition hover:bg-white/10 ${settingsOpen ? "bg-white/10 text-white" : "text-white/65 hover:text-white"}`}
              >
                <Icon name="settings" size={13} />
              </button>
            </div>
            <button
              type="button"
              onClick={() => onTogglePresenting(true)}
              title="Открыть окно вывода на весь экран"
              className="pointer-events-auto grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-black/55 text-white/70 backdrop-blur transition hover:bg-black/75 hover:text-white"
            >
              <Icon name="monitor" size={14} />
            </button>
          </div>
        </div>

        {handles}
        {(Object.keys(HANDLE_STYLE) as Direction[])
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
    </div>
  );
}
