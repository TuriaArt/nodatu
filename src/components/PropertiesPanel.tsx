import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { usePanelPlacement, useViewportSize } from "../hooks/useFloatingPanel";
import { blendInputIndex, isBlendInputProperty } from "../lib/blendInputs";
import { NODE_MAP } from "../lib/nodes";
import { isAudioNodeType } from "../lib/audioSnapshot";
import { AUDIO_BANDS } from "../lib/audioAnalysis";
import { sliderBounds } from "../lib/paramRegistry";
import { numericResetValue, snapSliderZero } from "../lib/numericControls";
import { rotationLabel } from "../lib/propertyLabels";
import { fileAudioStatus, subscribeFileAudio, unlockFileAudio } from "../lib/audioFiles";
import {
  getOscEntries,
  getOscEntryLastChanged,
  getOscText,
  isLiveDeviceId,
  isNativeAudioActive,
  isOscEntryActive,
  listLiveAudioDevices,
  normalizeOscAddress,
  oscStore,
  readOscValue,
  startNativeAudio,
  startOsc,
  subscribeOsc,
  type AudioDeviceInfo,
} from "../lib/stores";
import { formatOscChannels, isNumericOscEntry, parseOscChannels, resolveOscChannelLabel } from "../lib/oscChannels";
import { isTauri } from "../lib/tauriBridge";
import { bindAudioAnalyzer, bindAudioMeter, bindLiveValue } from "../lib/liveInspection";
import { isLocalMedia } from "../lib/mediaAssets";
import type { MediaStatus } from "../hooks/useMediaAssets";
import type { GraphNode, PropDef, PropValue, Vec2 } from "../lib/types";
import { Icon } from "./Icons";

interface ConnectedInput {
  property: string;
  fromLabel: string;
  connectionId: string;
  previous: string | null;
  next: string | null;
  channelLabel?: string;
  previousChannel: string | null;
  nextChannel: string | null;
}

interface PropertiesPanelProps {
  node: GraphNode;
  audioSources: GraphNode[];
  position: Vec2;
  connectedInputs: ConnectedInput[];
  onClose: () => void;
  onUpdate: (nodeId: string, name: string, value: PropValue) => void;
  onUpdateMany?: (nodeId: string, patch: Record<string, PropValue>) => void;
  onDelete: (nodeId: string) => void;
  onDisconnect: (connectionId: string) => void;
  onAttachMedia: (nodeId: string, file: File) => void;
  onDetachMedia: (nodeId: string) => void;
  mediaStatus?: MediaStatus;
  pinned: boolean;
  onTogglePin: () => void;
  onSwitchConnection: (id: string, property: string) => void;
  onSwitchChannel: (id: string, channel: string) => void;
  onReorderBlendInputs?: (nodeId: string, orderedConnectionIds: string[]) => void;
  onPanelRect: (rect: { left: number; top: number; width: number; height: number } | null) => void;
}

const FAMILY_RU: Record<string, string> = {
  sources: "Источники", streams: "Потоки", effects: "Эффекты", tools: "Инструменты",
};
const OUTPUT_RU: Record<string, string> = {
  figure: "фигура", number: "число", color: "цвет", point: "точка", text: "текст", boolean: "логическое",
};
const PROP_LABEL_RU: Record<string, string> = {
  inputColor: "Входящий цвет", hueShift: "Сдвиг оттенка", saturationShift: "Сдвиг насыщенности", lightnessShift: "Сдвиг яркости",
  radius: "Радиус", side: "Сторона", x: "X", y: "Y", z: "Z", rot: "Поворот", rotX: "Поворот X", rotY: "Поворот Y", rotZ: "Поворот Z",
  color: "Цвет", fillOpacity: "Заливка, %", strokeColor: "Цвет обводки", strokeOpacity: "Обводка, %", hue: "Оттенок", saturation: "Насыщенность", luminosity: "Яркость", opacity: "Непрозрачность", strokeWidth: "Толщина обводки",
  zindex: "Порядок", frequency: "Частота", amplitude: "Амплитуда", offset: "Смещение", phase: "Фаза", increment: "Шаг", speed: "Скорость",
  value: "Значение", min: "Минимум", max: "Максимум", intensity: "Интенсивность", sensitivity: "Чувствительность", amount: "Величина", decay: "Затухание",
  blendMode: "Режим смешивания", scale: "Масштаб", gain: "Усиление", count: "Количество", columns: "Столбцы", rows: "Строки", spacing: "Интервал",
  input: "Вход", invert: "Инверсия", mask: "Маска", overlay: "Верхнее изображение", map: "Карта смещения", amountX: "Смещение X", amountY: "Смещение Y", fitMode: "Режим вписывания", fullFrame: "Во весь кадр", period: "Период", harmonics: "Гармоники", roughness: "Шероховатость", exponent: "Экспонента", noiseMode: "Режим цвета", seed: "Зерно",
  size: "Размер", detail: "Детализация", width: "Ширина", height: "Высота", length: "Длина", corner: "Скругление", sides: "Стороны", fov: "Обзор",
  play: "Воспроизведение", squash: "Сплющивание", loop: "Зацикливание", autoplay: "Автовоспроизведение", muted: "Без звука", front: "Спереди", useScene: "Вся сцена", backfaceCulling: "Скрытие граней",
  outline: "Контур", wrap: "Замыкание", segments: "Сегменты", rotation: "Поворот", zoom: "Зум", blur: "Размытие",
  falloff: "Спад", mode: "Режим", pixels: "Пиксели", colors: "Уровни на канал", scanlines: "Скан-линии", cc: "CC", channel: "Канал",
  rate: "Частиц в секунду", lifetime: "Время жизни", spread: "Разброс направлений", gravity: "Гравитация Y", drag: "Замедление", turbulence: "Турбулентность", fadeOut: "Затухание прозрачности",
  smooth: "Плавность", beatSensitivity: "Чувствительность ударов", beatDecay: "Затухание ударов",
  bandPreset: "Пресет полосы", attack: "Атака", release: "Затухание", outMin: "Выход мин.", outMax: "Выход макс.", inMin: "Вход мин.", inMax: "Вход макс.", curve: "Кривая", clamp: "Ограничить", multiplier: "Множитель",
  waveform: "Форма волны", minFrequency: "Мин. частота", maxFrequency: "Макс. частота", gate: "Порог, %", variance: "Разброс", angle: "Угол", smoothing: "Сглаживание", mix: "Смешение",
  address: "OSC-адрес", argIndex: "Индекс аргумента", fallback: "Значение без сигнала",
};


const DOC_PAGES: Record<string, string> = {
  "3D Rotate": "3d-rotate", "MIDI CC": "midi-cc", "ISF Parser": "isf-parser", "ISF Effect": "isf-effect-parser",
};
function docsUrl(type: string, family?: string): string {
  const documented = new Set(["Circle", "Square", "Triangle", "Polygon", "Line", "Grid", "Image", "Video", "Type", "Signal", "Noise", "Cube", "Pyramid", "Sphere", "Plane", "Bouncing", "ISF Parser", "Wave", "Counter", "Number", "Color", "Point", "Mouse", "Audio", "MIDI CC", "Text", "Blur", "Chromatic", "Bloom", "Trail", "Mask", "Blend", "Kaleido", "Retro", "Displace", "3D Rotate", "ISF Effect", "Post", "Field"]);
  const root = "https://codalin.gitbook.io/nodalin-docs";
  if (!family || !documented.has(type)) return root;
  return `${root}/nodes-reference/${family}/${DOC_PAGES[type] ?? type.toLowerCase().replace(/\s+/g, "-")}`;
}

function labelFor(name: string) {
  return PROP_LABEL_RU[name] ?? name.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

function MediaRow({ node, onAttachMedia, onDetachMedia, onUpdate, mediaStatus }: Pick<PropertiesPanelProps, "node" | "onAttachMedia" | "onDetachMedia" | "onUpdate" | "mediaStatus">) {
  const isVideo = node.type === "Video";
  const isAudio = isAudioNodeType(node.type);
  const [audioStatus, setAudioStatus] = useState(() => fileAudioStatus(node.id));
  useEffect(() => {
    if (!isAudio) return;
    const refresh = () => setAudioStatus(fileAudioStatus(node.id));
    refresh();
    return subscribeFileAudio(refresh);
  }, [isAudio, node.id]);
  const src = typeof node.props.src === "string" ? node.props.src : "";
  const status = !src ? (isAudio ? "живой вход" : isVideo ? "mp4 / webm" : "png / jpg / webp")
    : isLocalMedia(src) && mediaStatus === "missing" ? "нет файла"
    : isLocalMedia(src) && mediaStatus !== "ready" ? "загрузка файла…" : "файл подключён";
  return (
    <>
    <div className="compact-media-row" title="Файлы хранятся в этом браузере и могут быть удалены при очистке его данных. Откреплённые файлы пока не очищаются автоматически.">
      <span className="min-w-0 truncate text-[12px] text-white/65">
        {isAudio ? "Аудио" : isVideo ? "Видео" : "Изображение"}
        <span className="ml-2 text-white/40" role={mediaStatus === "missing" ? "alert" : undefined} title={mediaStatus === "missing" ? "Файл недоступен — выберите его заново" : undefined}>{status}</span>
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <label className="compact-action cursor-pointer">
          <Icon name="upload" size={12} />
          {src ? "Заменить" : "Выбрать файл"}
          <input
            type="file"
            accept={isAudio ? "audio/*,.wav,.mp3,.flac,.ogg" : isVideo ? "video/*" : "image/*"}
            className="hidden"
            aria-label={isAudio ? "Выбрать аудиофайл" : isVideo ? "Выбрать видеофайл" : "Выбрать изображение"}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              onAttachMedia(node.id, file);
              event.target.value = "";
            }}
          />
        </label>
        {src && (
          <button type="button" onClick={() => onDetachMedia(node.id)} className="compact-icon-button hover:text-[#ff9b9b]" title="Открепить медиа">
            <Icon name="trash" size={12} />
          </button>
        )}
      </div>
    </div>
    {isAudio && <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/50">
      <span>{src ? (audioStatus || "файл выбран") : "Выберите системный звук или микрофон"}</span>
      {src && <button type="button" className="compact-action" onClick={() => {
        if (node.props._audioMuted === true) { onUpdate(node.id, "_audioMuted", false); unlockFileAudio(); }
        else if (audioStatus === "звук воспроизводится") onUpdate(node.id, "_audioMuted", true);
        else unlockFileAudio();
      }}>{node.props._audioMuted !== true && audioStatus === "звук воспроизводится" ? "Выключить звук" : "Включить звук"}</button>}
    </div>}
    {node.type === "Audio" && <AudioBandMeter node={node} />}
    </>
  );
}

function AudioAnalyzerMeter({ node }: { node: GraphNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), root = useRef<HTMLDivElement>(null);
  useEffect(() => canvas.current && root.current ? bindAudioAnalyzer(node.id, canvas.current, root.current) : undefined, [node.id]);
  return <div ref={root} data-audio-analyzer className="border-t border-white/[0.07] px-2.5 py-2 text-[11px] text-white/65">
    <canvas ref={canvas} data-audio-spectrum width={280} height={64} aria-label="Спектр частот: низкие, середина, верха" className="mb-2 w-full rounded bg-black/30" />
    {(NODE_MAP["Audio Analysis"].outputChannels ?? []).map((channel) => <div key={channel.id} data-analyzer-channel={channel.id} className="flex items-center gap-2 py-0.5">
      <span className="w-16 shrink-0">{channel.label}</span><span className="h-1.5 flex-1 bg-white/10"><span data-channel-bar className="block h-full bg-[var(--accent)]" style={{ width: 0 }} /></span><span data-channel-value className="w-9 text-right">0%</span>
    </div>)}
  </div>;
}

function useLiveAudioDevices(active: boolean) {
  const [devices, setDevices] = useState<AudioDeviceInfo[]>([]);
  const refresh = () => {
    if (!active || !isTauri()) return;
    void listLiveAudioDevices().then(setDevices);
  };
  useEffect(() => {
    if (!active || !isTauri()) return;
    let cancelled = false;
    void listLiveAudioDevices().then((list) => {
      if (!cancelled) setDevices(list);
    });
    return () => { cancelled = true; };
  }, [active]);
  return { devices, refresh };
}

function OscLiveInspector({
  address,
  argIndex,
  onSelectAddress,
}: {
  address: string;
  argIndex: number;
  onSelectAddress: (next: string) => void;
}) {
  const [tick, setTick] = useState(0);
  useEffect(() => subscribeOsc(() => setTick((v) => v + 1)), []);
  void tick;
  const entries = getOscEntries();
  const raw = readOscValue(address, argIndex);
  const presets = ["/tempo", "/play", "/beat", "/track/1/volume", "/master/volume"];

  return (
    <div className="space-y-2 border-t border-white/[0.07] px-2.5 py-2 text-[11px] text-white/65">
      <div className="flex items-center justify-between gap-2">
        <span className={oscStore.running ? "font-mono text-[10px] text-[var(--accent)]" : "font-mono text-[10px] text-white/45"}>
          {oscStore.running ? `${oscStore.host}:${oscStore.port}` : "OSC выключен"}
        </span>
        {oscStore.running ? (
          <span className="font-mono text-[11px] tabular-nums text-white/85">
            {raw === null ? "—" : Number(raw.toFixed(4))}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void startOsc().catch(() => undefined)}
            className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/85 hover:bg-white/[0.12]"
          >
            Включить :{oscStore.port}
          </button>
        )}
      </div>

      {entries.length > 0 && (
        <label className="block text-[10px] text-white/45">
          Принятые адреса
          <select
            aria-label="Выбрать принятый OSC-адрес"
            value={entries.some((e) => e.address === address) ? address : ""}
            onChange={(event) => {
              if (event.target.value) onSelectAddress(event.target.value);
            }}
            className="mt-1 w-full rounded border border-white/15 bg-[#171c19] px-1.5 py-1 font-mono text-[11px] text-white/85"
          >
            <option value="">Выбрать из принятых…</option>
            {entries.map((entry) => (
              <option key={entry.address} value={entry.address}>
                {entry.address} ({Number(entry.value.toFixed(3))})
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="flex flex-wrap gap-1">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onSelectAddress(preset)}
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition ${
              address === preset
                ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.12] text-[var(--accent)]"
                : "border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
    </div>
  );
}

function OscHubInspector({
  channelsRaw,
  onChangeChannels,
}: {
  channelsRaw: string;
  onChangeChannels: (nextRaw: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const [filterMode, setFilterMode] = useState<"auto" | "active" | "all">("auto");
  const [manualAddr, setManualAddr] = useState("");
  useEffect(() => subscribeOsc(() => setTick((v) => v + 1)), []);
  void tick;

  const nowMs = Date.now();
  const selected = parseOscChannels(channelsRaw);
  const selectedSet = new Set(selected);
  const deviceName = getOscText("/device/name");
  const numericEntries = getOscEntries().filter(isNumericOscEntry);
  const activeNumeric = numericEntries.filter((entry) => isOscEntryActive(entry.address, nowMs));
  const unselectedNumeric = numericEntries.filter((entry) => !selectedSet.has(entry.address));
  const unselectedActive = unselectedNumeric
    .filter((entry) => isOscEntryActive(entry.address, nowMs))
    .sort((a, b) => getOscEntryLastChanged(b.address) - getOscEntryLastChanged(a.address));

  const effectiveMode: "active" | "all" =
    filterMode === "auto" ? (activeNumeric.length > 0 ? "active" : "all") : filterMode;

  const visibleAvailable = (effectiveMode === "active" ? unselectedActive : unselectedNumeric).slice().sort((a, b) => {
    const aActive = isOscEntryActive(a.address, nowMs);
    const bActive = isOscEntryActive(b.address, nowMs);
    if (aActive !== bActive) return aActive ? -1 : 1;
    if (aActive && bActive) return getOscEntryLastChanged(b.address) - getOscEntryLastChanged(a.address);
    return a.address.localeCompare(b.address);
  });

  const addChannel = (address: string) => {
    const norm = normalizeOscAddress(address);
    if (!norm || selectedSet.has(norm)) return;
    onChangeChannels(formatOscChannels([...selected, norm]));
  };

  const removeChannel = (address: string) => {
    onChangeChannels(formatOscChannels(selected.filter((item) => item !== address)));
  };

  const addAllActive = () => {
    const additions = unselectedActive.slice(0, 8).map((entry) => entry.address);
    if (!additions.length) return;
    onChangeChannels(formatOscChannels([...selected, ...additions]));
  };

  const formatVal = (val: number | null) => {
    if (val === null) return "—";
    if (Math.abs(val) >= 100) return String(Math.round(val * 10) / 10);
    return String(Number(val.toFixed(3)));
  };

  return (
    <div className="space-y-2.5 border-t border-white/[0.08] px-3 py-2.5 text-[12px] text-white/85" data-osc-hub-inspector>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={oscStore.running ? "font-mono text-[11px] font-medium text-[var(--accent)]" : "font-mono text-[11px] text-white/75"}>
            {oscStore.running ? `${oscStore.host}:${oscStore.port}` : "OSC выключен"}
          </span>
          {deviceName && (
            <span className="truncate rounded border border-white/15 bg-white/[0.07] px-1.5 py-0.5 text-[11px] text-white/90" title={`Активное устройство Bitwig: ${deviceName}`}>
              {deviceName}
            </span>
          )}
        </span>
        {!oscStore.running && (
          <button
            type="button"
            onClick={() => void startOsc().catch(() => undefined)}
            className="shrink-0 rounded border border-white/20 bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/[0.16]"
          >
            Включить :{oscStore.port}
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-white/75">
          <span>Выходы карточки ({selected.length})</span>
        </div>
        {selected.length === 0 ? (
          <div className="rounded border border-dashed border-white/15 bg-white/[0.03] px-2.5 py-2.5 text-[12px] leading-snug text-white/75">
            Пока нет выходов. Нажмите <b>+</b> рядом с параметрами ниже — карточка расширится автоматически.
          </div>
        ) : (
          <div className="space-y-1.5">
            {selected.map((address) => {
              const label = resolveOscChannelLabel(address, oscStore.entries);
              const val = readOscValue(address, 0);
              const active = isOscEntryActive(address, nowMs);
              const barPct = val !== null && val >= 0 && val <= 1 ? val * 100 : null;
              return (
                <div key={address} data-osc-selected={address} className="rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-[var(--accent)]" : "bg-white/35"}`} />
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white" title={address}>{label}</span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-white/95">{formatVal(val)}</span>
                    <button
                      type="button"
                      onClick={() => removeChannel(address)}
                      aria-label={`Убрать выход ${label}`}
                      title={`Убрать ${address}`}
                      className="grid h-5 w-5 shrink-0 place-items-center rounded text-white/70 hover:bg-white/12 hover:text-[#ff9b9b]"
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="truncate font-mono text-[10px] text-white/65">{address}</span>
                    {barPct !== null && (
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                        <span className="block h-full bg-[var(--accent)]" style={{ width: `${barPct}%` }} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-1.5 border-t border-white/[0.08] pt-2.5">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setFilterMode("active")}
              className={`rounded border px-2 py-0.5 text-[11px] transition ${
                effectiveMode === "active"
                  ? "border-[var(--accent)]/50 bg-[var(--accent)]/[0.14] text-[var(--accent)]"
                  : "border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.1]"
              }`}
            >
              ● Активные ({activeNumeric.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded border px-2 py-0.5 text-[11px] transition ${
                effectiveMode === "all"
                  ? "border-white/35 bg-white/[0.14] text-white"
                  : "border-white/15 bg-white/[0.04] text-white/80 hover:bg-white/[0.1]"
              }`}
            >
              Все ({numericEntries.length})
            </button>
          </div>
          {unselectedActive.length > 0 && (
            <button
              type="button"
              onClick={addAllActive}
              className="rounded border border-[var(--accent)]/35 bg-[var(--accent)]/[0.1] px-2 py-0.5 text-[11px] text-[var(--accent)] hover:bg-[var(--accent)]/[0.18]"
              title="Добавить до 8 недавно изменившихся параметров"
            >
              + Все активные
            </button>
          )}
        </div>

        <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
          {visibleAvailable.length === 0 ? (
            <div className="rounded border border-white/[0.09] bg-white/[0.03] px-2.5 py-2.5 text-[11px] leading-snug text-white/75">
              {numericEntries.length === 0
                ? "Числовые OSC-параметры ещё не приходили. Запустите воспроизведение или нажмите Send Ping & Snapshot в Bitwig."
                : effectiveMode === "active"
                  ? "Покрутите параметр в Bitwig или переключитесь на «Все»."
                  : "Все доступные параметры уже добавлены на карточку."}
            </div>
          ) : (
            visibleAvailable.map((entry) => {
              const label = resolveOscChannelLabel(entry.address, oscStore.entries);
              const active = isOscEntryActive(entry.address, nowMs);
              return (
                <div key={entry.address} className="flex items-center gap-2 rounded-md border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 hover:bg-white/[0.07]">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-[var(--accent)]" : "bg-white/30"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-white/95">{label}</div>
                    <div className="truncate font-mono text-[10px] text-white/65">{entry.address}</div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-white/90">{formatVal(entry.value)}</span>
                  <button
                    type="button"
                    data-osc-add={entry.address}
                    onClick={() => addChannel(entry.address)}
                    aria-label={`Добавить выход ${label}`}
                    title={`Добавить ${entry.address}`}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded border border-white/20 bg-white/[0.08] text-white hover:border-[var(--accent)]/55 hover:bg-[var(--accent)]/[0.18] hover:text-[var(--accent)]"
                  >
                    <Icon name="plus" size={12} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form
          className="flex items-center gap-1 pt-0.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!manualAddr.trim()) return;
            addChannel(manualAddr);
            setManualAddr("");
          }}
        >
          <input
            type="text"
            value={manualAddr}
            onChange={(event) => setManualAddr(event.target.value)}
            placeholder="/адрес вручную..."
            aria-label="Добавить OSC-адрес вручную"
            className="min-w-0 flex-1 rounded border border-white/20 bg-[#171c19] px-2.5 py-1.5 font-mono text-[12px] text-white placeholder:text-white/55"
          />
          <button
            type="submit"
            className="grid h-8 w-8 shrink-0 place-items-center rounded border border-white/20 bg-white/[0.08] text-white hover:bg-white/[0.16]"
            aria-label="Добавить введённый OSC-адрес"
            title="Добавить адрес"
          >
            <Icon name="plus" size={13} />
          </button>
        </form>
      </div>
    </div>
  );
}

function BlendInputsInspector({
  nodeId,
  connectedInputs,
  onDisconnect,
  onReorder,
}: {
  nodeId: string;
  connectedInputs: ConnectedInput[];
  onDisconnect: (connectionId: string) => void;
  onReorder?: (nodeId: string, orderedConnectionIds: string[]) => void;
}) {
  const figureInputs = connectedInputs
    .filter((input) => isBlendInputProperty(input.property))
    .sort((a, b) => (blendInputIndex(a.property) ?? 0) - (blendInputIndex(b.property) ?? 0));
  const usedIndices = new Set(figureInputs.map((input) => blendInputIndex(input.property)).filter((index): index is number => index !== null));
  let nextIndex = 1;
  while (usedIndices.has(nextIndex)) nextIndex += 1;

  const move = (index: number, delta: -1 | 1) => {
    if (!onReorder) return;
    const target = index + delta;
    if (target < 0 || target >= figureInputs.length) return;
    const ordered = figureInputs.map((input) => input.connectionId);
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    onReorder(nodeId, ordered);
  };

  return (
    <div className="space-y-2 border-t border-white/[0.08] px-3 py-2.5 text-[12px] text-white/85" data-blend-inputs-inspector>
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-white/75">
        <span>Входы изображений ({figureInputs.length})</span>
        <span className="font-normal normal-case tracking-normal text-white/55">снизу вверх</span>
      </div>
      {figureInputs.length > 0 && (
        <div className="space-y-1.5">
          {figureInputs.map((input, index) => {
            const slot = blendInputIndex(input.property) ?? index + 1;
            return (
              <div key={input.connectionId} data-blend-input-row={input.property} className="flex items-center gap-2 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1.5">
                <span className="shrink-0 font-mono text-[11px] font-medium text-[var(--accent)]">Вход {slot}</span>
                {index === 0 && (
                  <span className="shrink-0 rounded border border-white/15 bg-white/[0.07] px-1.5 py-0.5 text-[10px] text-white/80">база</span>
                )}
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white" title={input.fromLabel}>{input.fromLabel}</span>
                {figureInputs.length > 1 && onReorder && (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={`Переместить Вход ${slot} ниже`}
                      title="Ниже (ближе к базе)"
                      className="grid h-5 w-5 place-items-center rounded text-[11px] text-white/80 hover:bg-white/12 disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={index === figureInputs.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={`Переместить Вход ${slot} выше`}
                      title="Выше (поверх других)"
                      className="grid h-5 w-5 place-items-center rounded text-[11px] text-white/80 hover:bg-white/12 disabled:opacity-25 disabled:hover:bg-transparent"
                    >
                      ↓
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onDisconnect(input.connectionId)}
                  aria-label={`Отключить Вход ${slot}`}
                  title={`Отключить Вход ${slot}`}
                  className="grid h-5 w-5 shrink-0 place-items-center rounded text-white/70 hover:bg-white/12 hover:text-[#ff9b9b]"
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex items-center gap-2 rounded-md border border-dashed border-white/20 bg-white/[0.03] px-2.5 py-2 text-[11px] text-white/75" data-blend-next-slot={nextIndex}>
        <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full border border-white/40 text-[11px] font-semibold leading-none text-white/85">+</span>
        <span className="min-w-0 flex-1">Вход {nextIndex} · перетяните шнур фигуры на узел</span>
      </div>
    </div>
  );
}

const MULTIPLY_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0.01, label: "×0.01" },
  { value: 0.1, label: "×0.1" },
  { value: 1, label: "×1" },
  { value: 10, label: "×10" },
  { value: 100, label: "×100" },
  { value: 360, label: "×360" },
  { value: 1000, label: "×1K" },
  { value: 10000, label: "×10K" },
  { value: 100000, label: "×100K" },
  { value: 1000000, label: "×1M" },
];

function formatMultiplyNumber(v: number): string {
  if (v !== 0 && Math.abs(v) < 0.001) return String(Number(v.toPrecision(3)));
  return String(Math.round(v * 1000) / 1000);
}

function MultiplyQuickPresets({
  node,
  onSelectMultiplier,
}: {
  node: GraphNode;
  onSelectMultiplier: (value: number) => void;
}) {
  const inputRef = useRef<HTMLSpanElement>(null);
  const multRef = useRef<HTMLSpanElement>(null);
  const offsetRef = useRef<HTMLSpanElement>(null);
  const outRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const cleanups: Array<() => void> = [];
    if (inputRef.current) cleanups.push(bindLiveValue({ nodeId: node.id, property: "input", text: inputRef.current }));
    if (multRef.current) cleanups.push(bindLiveValue({ nodeId: node.id, property: "multiplier", text: multRef.current }));
    if (offsetRef.current) cleanups.push(bindLiveValue({ nodeId: node.id, property: "offset", text: offsetRef.current }));
    const timer = window.setInterval(() => {
      if (!outRef.current) return;
      const a = Number(inputRef.current?.textContent ?? node.props.input ?? 0);
      const b = Number(multRef.current?.textContent ?? node.props.multiplier ?? 1);
      const c = Number(offsetRef.current?.textContent ?? node.props.offset ?? 0);
      if (Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c)) {
        outRef.current.textContent = formatMultiplyNumber(a * b + c);
      }
    }, 80);
    return () => {
      cleanups.forEach((fn) => fn());
      window.clearInterval(timer);
    };
  }, [node.id, node.props.input, node.props.multiplier, node.props.offset]);

  const currentMult = Number(node.props.multiplier ?? 1);
  const staticIn = Number(node.props.input ?? 0);
  const staticOff = Number(node.props.offset ?? 0);
  const staticOut = formatMultiplyNumber(staticIn * currentMult + staticOff);

  return (
    <div className="space-y-2 border-t border-white/[0.08] px-3 py-2.5 text-[12px] text-white/85" data-multiply-presets>
      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[12px] tabular-nums text-white/80">
        <span ref={inputRef} className="text-white">{formatMultiplyNumber(staticIn)}</span>
        <span>×</span>
        <span ref={multRef} className="font-semibold text-[var(--accent)]">{formatMultiplyNumber(currentMult)}</span>
        <span>+</span>
        <span ref={offsetRef} className="text-white">{formatMultiplyNumber(staticOff)}</span>
        <span>=</span>
        <span ref={outRef} className="font-semibold text-white">{staticOut}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MULTIPLY_PRESETS.map((preset) => (
          <button
            key={preset.value}
            type="button"
            data-multiply-preset={preset.value}
            title={`Умножить на ${preset.value.toLocaleString("ru-RU")}`}
            onClick={() => onSelectMultiplier(preset.value)}
            className={`rounded border px-2 py-1 font-mono text-[11px] transition ${
              Math.abs(currentMult - preset.value) < 1e-6
                ? "border-[var(--accent)]/50 bg-[var(--accent)]/[0.14] text-[var(--accent)]"
                : "border-white/15 bg-white/[0.05] text-white/85 hover:bg-white/[0.12] hover:text-white"
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function AudioBandMeter({ node }: { node: GraphNode }) {
  const label = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => label.current && bar.current ? bindAudioMeter(node.id, label.current, bar.current) : undefined, [node.id]);
  return <div className="flex items-center gap-2 border-t border-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/50" title="Средняя амплитуда до усиления и порога">
    <span>Уровень диапазона</span><span className="h-1 flex-1 bg-white/10"><span ref={bar} className="block h-full bg-[var(--accent)]" /></span><span ref={label} data-audio-band>0%</span>
  </div>;
}

function ColorWheel({ node, onChange }: { node: GraphNode; onChange: (patch: Record<string, PropValue>) => void }) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const hue = Math.round(Number(node.props.hue) || 0);
  const saturation = Math.max(0, Math.min(100, Number(node.props.saturation ?? 80)));
  const luminosity = Math.max(0, Math.min(100, Number(node.props.luminosity ?? 60)));
  const color = `hsl(${hue} ${saturation}% ${luminosity}%)`;
  const angle = (hue * Math.PI) / 180;

  const pick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const radius = rect.width / 2;
    const dx = event.clientX - rect.left - radius;
    const dy = event.clientY - rect.top - radius;
    onChange({
      hue: Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360),
      saturation: Math.round((Math.min(radius, Math.hypot(dx, dy)) / radius) * 100),
    });
  };

  return (
    <div className="compact-palette" data-color-wheel>
      <div className="flex w-full items-center justify-between text-[11px] text-white/55">
        <span>Палитра</span>
        <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: color }} title={color} />
      </div>
      <div
        ref={wheelRef}
        data-color-wheel-surface
        role="slider"
        aria-label="Выбор оттенка и насыщенности на цветовом круге"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={hue}
        aria-valuetext={`Оттенок ${hue}°, насыщенность ${Math.round(saturation)}%`}
        tabIndex={0}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          pick(event);
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) pick(event);
        }}
        onPointerUp={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            onChange({ hue: (hue + (event.key === "ArrowRight" ? step : -step) + 360) % 360 });
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            onChange({ saturation: Math.max(0, Math.min(100, saturation + (event.key === "ArrowUp" ? step : -step))) });
          }
        }}
        className="compact-palette-wheel"
        style={{
          background: `radial-gradient(closest-side, hsl(0 0% ${luminosity}%), transparent), conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)`,
        }}
      >
        <span
          className="compact-palette-marker"
          style={{ left: `${50 + Math.cos(angle) * saturation * 0.44}%`, top: `${50 + Math.sin(angle) * saturation * 0.44}%`, background: color }}
        />
      </div>
      <div className="flex w-full gap-1">
        {[0, 45, 130, 200, 275, 340].map((preset) => (
          <button
            key={preset}
            type="button"
            aria-label={`Оттенок ${preset}`}
            title={`Оттенок ${preset}°`}
            onClick={() => onChange({ hue: preset, saturation: Math.round(saturation) || 80 })}
            className="h-3.5 min-w-0 flex-1 rounded-[3px] border border-white/15 transition hover:border-white/70"
            style={{ background: `hsl(${preset} 85% 55%)` }}
          />
        ))}
      </div>
    </div>
  );
}

function PropertyRow({ nodeId, nodeType, prop, value, connected, onChange, onDisconnect, onSwitchConnection, onSwitchChannel }: {
  nodeId: string;
  nodeType: string;
  prop: PropDef;
  value: PropValue;
  connected?: ConnectedInput;
  onChange: (value: PropValue) => void;
  onDisconnect: (connectionId: string) => void;
  onSwitchConnection: (id: string, property: string) => void;
  onSwitchChannel: (id: string, channel: string) => void;
}) {
  const id = useId();
  const liveText = useRef<HTMLSpanElement>(null);
  const liveSlider = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!connected || !liveText.current) return;
    return bindLiveValue({ nodeId, property: prop.name, text: liveText.current, slider: liveSlider.current, figure: prop.type === "figure" });
  }, [nodeId, prop.name, connected?.connectionId]);
  const particleLabels: Record<string, string> = { radius: "Радиус частицы", speed: "Начальная скорость", angle: "Направление", imageWidth: "Ширина изображения", imageDepth: "Глубина по яркости", imageThickness: "Толщина облака", cloudRotX: "Поворот облака X", cloudRotY: "Поворот облака Y" };
  const label = (nodeType === "Particles" ? particleLabels[prop.name] : undefined) ?? rotationLabel(prop.name, nodeType) ?? labelFor(prop.name);
  const labelTitle = nodeType === "Particles" && prop.name === "fadeOut" ? "На протяжении какой части жизни частица исчезает: 0% — без затухания, 100% — всю жизнь"
    : nodeType === "Particles" && prop.name === "drag" ? "0% — без сопротивления, 100% — сильное замедление"
    : nodeType === "Particles" && prop.name === "imageDepth" ? "Глубина по яркости: знак меняет направление, чтобы увидеть глубину, поверните облако по X или Y"
    : nodeType === "Particles" && prop.name === "imageThickness" ? "Случайная толщина по глубине; чтобы увидеть её, поверните облако по X или Y"
    : nodeType === "Particles" && prop.name === "imageWidth" ? "Ширина области рождения частиц из изображения; высота сохраняет пропорции"
    : `${label} (${prop.name})`;
  const bounds = sliderBounds(nodeType, prop);
  const numberValue = typeof value === "number" ? value : Number(value) || 0;
  const [numberDraft, setNumberDraft] = useState(String(numberValue));
  const editingNumber = useRef(false);
  const clampNumber = (number: number) => Math.min(prop.max ?? Infinity, Math.max(prop.min ?? -Infinity, number));
  useEffect(() => {
    if (!editingNumber.current) setNumberDraft(String(numberValue));
  }, [numberValue]);
  useEffect(() => {
    if (prop.type !== "number") return;
    const field = connected ? liveText.current : numberInput.current;
    if (!field) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      const step = typeof prop.step === "number" && prop.step > 0 ? prop.step : 1;
      const next = Number((numberValue + (event.deltaY < 0 ? step : -step)).toPrecision(15));
      const clamped = Math.min(prop.max ?? Infinity, Math.max(prop.min ?? -Infinity, next));
      if (clamped !== numberValue) { onChange(clamped); setNumberDraft(String(clamped)); }
    };
    field.addEventListener("wheel", onWheel, { passive: false });
    return () => field.removeEventListener("wheel", onWheel);
  }, [connected, numberValue, onChange, prop.type, prop.step, prop.min, prop.max]);
  const resetNumber = (event: React.MouseEvent) => {
    if (prop.type !== "number") return;
    event.preventDefault();
    event.stopPropagation();
    const resetValue = numericResetValue(prop);
    onChange(resetValue);
    setNumberDraft(String(resetValue));
  };

  return (
    <div className={`compact-property-field${connected ? " is-connected" : ""}${connected?.channelLabel ? " is-multichannel" : ""}`} data-property={prop.name}>
      <div className="compact-field-main">
        <label htmlFor={id} className="compact-field-label" title={labelTitle}>{label}</label>
        {connected ? (
          <div className="compact-connected-input" title={`Управляется узлом «${connected.fromLabel}»`}>
            <span className="min-w-0 truncate">{connected.fromLabel}</span>
            {connected.channelLabel && <span className="flex shrink-0 items-center gap-0.5" data-input-channel>
              <button type="button" aria-label={`Предыдущий канал ${label}`} onClick={() => connected.previousChannel && onSwitchChannel(connected.connectionId, connected.previousChannel)}>‹</button>
              <span>{connected.channelLabel}</span>
              <button type="button" aria-label={`Следующий канал ${label}`} onClick={() => connected.nextChannel && onSwitchChannel(connected.connectionId, connected.nextChannel)}>›</button>
            </span>}
            <span ref={liveText} data-live-value={prop.name} onDoubleClick={resetNumber} title={prop.type === "number" ? "Двойной клик — сбросить базовое значение" : undefined} className="font-mono text-white/90">—</span>
            {connected.previous && <button type="button" aria-label={`Предыдущее свойство связи ${label}`} title="Предыдущее свойство" onClick={() => onSwitchConnection(connected.connectionId, connected.previous!)}>‹</button>}
            {connected.next && <button type="button" aria-label={`Следующее свойство связи ${label}`} title="Следующее свойство" onClick={() => onSwitchConnection(connected.connectionId, connected.next!)}>›</button>}
            <button type="button" onClick={() => onDisconnect(connected.connectionId)} aria-label={`Отключить вход ${label}`} title="Отключить вход"><Icon name="close" size={11} /></button>
          </div>
        ) : prop.type === "number" ? (
          <div className="compact-number-control">
            <input ref={numberInput} id={id} type="number" value={numberDraft} min={prop.min} max={prop.max} step={prop.step ?? 1} title={`Двойной клик — сбросить до ${numericResetValue(prop)}`} onFocus={() => { editingNumber.current = true; }} onDoubleClick={resetNumber} onChange={(event) => { const draft = event.target.value; setNumberDraft(draft); if (draft !== "" && Number.isFinite(Number(draft))) onChange(clampNumber(Number(draft))); }} onBlur={() => { editingNumber.current = false; const next = numberDraft === "" ? numberValue : clampNumber(Number(numberDraft)); setNumberDraft(String(next)); if (next !== numberValue) onChange(next); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            {prop.unit && <span className="compact-field-unit">{prop.unit}</span>}
          </div>
        ) : prop.type === "color" ? (
          <div className="compact-color-control">
            <span className="font-mono text-[11px] text-white/55">{String(value)}</span>
            <label className="compact-color-swatch" style={{ background: String(value) }} title={`Изменить ${label.toLowerCase()}`}>
              <input id={id} type="color" aria-label={label} value={String(value)} onChange={(event) => onChange(event.target.value)} />
            </label>
          </div>
        ) : prop.type === "boolean" ? (
          <button id={id} type="button" role="switch" aria-label={label} aria-checked={Boolean(value)} onClick={() => onChange(!value)} className={`compact-field-switch${value ? " is-on" : ""}`}>
            <span />
          </button>
        ) : prop.type === "text" && prop.options ? (
          <select id={id} value={String(value)} onChange={(event) => onChange(event.target.value)} className="compact-field-select">
            {prop.options.map((option) => <option key={option} value={option}>{prop.name === "bandPreset" ? ({ custom: "Свой", subbass: "Саб-бас (20–60 Гц)", bass: "Бас (60–250 Гц)", mid: "Середина (250–2000 Гц)", high: "Верха (2–12 кГц)", full: "Весь спектр" } as Record<string, string>)[option] ?? option : prop.name === "waveform" ? ({ sine: "Синус", triangle: "Треугольник", square: "Квадрат", sawtooth: "Пила" } as Record<string, string>)[option] ?? option : prop.name === "noiseMode" ? ({ monochrome: "Монохром", color: "Цвет", tint: "Тонировка" } as Record<string, string>)[option] ?? option : prop.name === "fitMode" ? ({ fit: "Вписать", stretch: "Растянуть", cover: "Заполнить с обрезкой", custom: "Свой размер" } as Record<string, string>)[option] ?? option : prop.name === "mode" && nodeType === "Mask" ? ({ alpha: "Альфа", luminance: "Яркость" } as Record<string, string>)[option] ?? option : option}</option>)}
          </select>
        ) : (
          <input id={id} type="text" value={String(value)} onChange={(event) => onChange(event.target.value)} className={`compact-field-text${prop.type === "point" ? " font-mono" : ""}`} />
        )}
      </div>
      {prop.type === "number" && (
        <input
          key={connected ? "live" : "manual"}
          ref={connected ? liveSlider : undefined}
          type="range"
          disabled={Boolean(connected)}
          aria-label={`${label}: ползунок`}
          min={bounds.min}
          max={bounds.max}
          step={bounds.step}
          {...(connected ? { defaultValue: Math.max(bounds.min, Math.min(bounds.max, numberValue)) } : { value: Math.max(bounds.min, Math.min(bounds.max, numberValue)) })}
          onChange={(event) => onChange(snapSliderZero(Number(event.target.value), prop, bounds))}
          className="compact-field-range"
        />
      )}
    </div>
  );
}

const INSPECTOR_W_KEY = "nodatu-inspector-dock-w-v2";
const INSPECTOR_MIN_W = 220;
const INSPECTOR_MAX_W = 480;
const INSPECTOR_DEFAULT_W = 280;

function readInspectorWidth(): number {
  try {
    const raw = Number(window.localStorage.getItem(INSPECTOR_W_KEY));
    if (Number.isFinite(raw) && raw >= INSPECTOR_MIN_W && raw <= INSPECTOR_MAX_W) return Math.round(raw);
  } catch {
    /* ignore */
  }
  return INSPECTOR_DEFAULT_W;
}

export function PropertiesPanel({ node, audioSources, position, connectedInputs, onClose, onUpdate, onUpdateMany, onDelete, onDisconnect, onAttachMedia, onDetachMedia, mediaStatus, pinned, onTogglePin, onSwitchConnection, onSwitchChannel, onReorderBlendInputs, onPanelRect }: PropertiesPanelProps) {
  const def = NODE_MAP[node.type];
  const viewport = useViewportSize();
  const [panelWidth, setPanelWidth] = useState(readInspectorWidth);
  const [helpOpen, setHelpOpen] = useState(false);
  const resizeRef = useRef<{ pointerId: number; dir: "w" | "e"; startX: number; startW: number; startLeft: number } | null>(null);
  useEffect(() => {
    try {
      window.localStorage.setItem(INSPECTOR_W_KEY, String(panelWidth));
    } catch {
      /* ignore */
    }
  }, [panelWidth]);
  const isBlend = node.type === "Blend";
  const blendFigureCount = isBlend ? connectedInputs.filter((input) => isBlendInputProperty(input.property)).length : 0;
  const props = def?.props.filter((prop) => {
    if (isBlend && isBlendInputProperty(prop.name)) return false;
    const isConnected = connectedInputs.some((input) => input.property === prop.name);
    if (prop.hidden && !isConnected) return false;
    if (node.type === "Image" && node.props.fitMode !== "custom" && (prop.name === "width" || prop.name === "height")) return false;
    if (node.type === "Noise" && Boolean(node.props.fullFrame) && !isConnected && (prop.name === "width" || prop.name === "height")) return false;
    return true;
  }) ?? [];
  const hiddenProps = def?.props.filter((prop) => prop.hidden) ?? [];
  const isMedia = node.type === "Image" || node.type === "Video" || node.type === "Audio";
  const isColor = node.type === "Color";
  const availableWidth = viewport.width - 24;
  const columns = 1;
  const rowHeight = 56;
  const width = Math.max(Math.min(availableWidth, INSPECTOR_MIN_W), Math.min(availableWidth, panelWidth));
  const placement = usePanelPlacement(position, width, viewport);
  const [posOverride, setPosOverride] = useState<Vec2 | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ pointerId: number; clientX: number; clientY: number; origin: Vec2 } | null>(null);

  useEffect(() => {
    setPosOverride(null);
    setHelpOpen(false);
  }, [node.id]);

  const beginMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pinned || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("input, button, select, textarea, a, label")) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = placement.ref.current?.getBoundingClientRect();
    const origin = posOverride ?? { x: placement.style.left, y: rect?.top ?? placement.style.top };
    dragRef.current = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, origin };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const movePanel = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const height = placement.ref.current?.offsetHeight ?? 200;
    setPosOverride({
      x: Math.max(12, Math.min(viewport.width - width - 12, start.origin.x + event.clientX - start.clientX)),
      y: Math.max(64, Math.min(viewport.height - height - 12, start.origin.y + event.clientY - start.clientY)),
    });
  };

  const endMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const style = pinned ? undefined : { ...(posOverride ? { left: posOverride.x, top: posOverride.y, width } : placement.style), maxHeight: "calc(100vh - 88px)", overflowY: "auto" as const };

  const beginResize = (event: ReactPointerEvent<HTMLDivElement>, dir: "w" | "e") => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = placement.ref.current?.getBoundingClientRect();
    resizeRef.current = {
      pointerId: event.pointerId,
      dir,
      startX: event.clientX,
      startW: pinned ? panelWidth : width,
      startLeft: posOverride?.x ?? rect?.left ?? placement.style.left,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = resizeRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.startX;
    if (pinned) {
      const maxAllowed = Math.min(INSPECTOR_MAX_W, Math.max(INSPECTOR_MIN_W, viewport.width - 320));
      setPanelWidth(Math.max(INSPECTOR_MIN_W, Math.min(maxAllowed, Math.round(start.startW - dx))));
      return;
    }
    const maxAllowed = Math.min(INSPECTOR_MAX_W, Math.max(INSPECTOR_MIN_W, viewport.width - 24));
    const nextW = Math.max(INSPECTOR_MIN_W, Math.min(maxAllowed, Math.round(start.dir === "w" ? start.startW - dx : start.startW + dx)));
    setPanelWidth(nextW);
    if (start.dir === "w") {
      const rect = placement.ref.current?.getBoundingClientRect();
      const top = posOverride?.y ?? rect?.top ?? placement.style.top;
      const right = start.startLeft + start.startW;
      setPosOverride({ x: Math.max(12, Math.min(viewport.width - nextW - 12, right - nextW)), y: top });
    }
  };
  const endResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    resizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const measurePanel = () => {
    if (pinned) {
      onPanelRect(null);
      return;
    }
    const rect = placement.ref.current?.getBoundingClientRect();
    if (rect) onPanelRect({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  };
  useLayoutEffect(measurePanel);
  useLayoutEffect(() => {
    if (pinned) {
      onPanelRect(null);
      return;
    }
    const el = placement.ref.current;
    if (!el) return;
    const observer = new ResizeObserver(measurePanel);
    observer.observe(el);
    window.addEventListener("resize", measurePanel);
    el.addEventListener("animationend", measurePanel);
    return () => { observer.disconnect(); window.removeEventListener("resize", measurePanel); el.removeEventListener("animationend", measurePanel); onPanelRect(null); };
  }, [onPanelRect, pinned, placement.ref]);

  const isAudio = isAudioNodeType(node.type);
  const { devices: liveDevices, refresh: refreshLiveDevices } = useLiveAudioDevices(isAudio);
  const appDevices = liveDevices.filter((d) => d.kind === "application");
  const systemDevices = liveDevices.filter((d) => d.kind === "system");
  const micDevices = liveDevices.filter((d) => d.kind === "microphone");
  const selectedSource = typeof node.props._audioSource === "string" ? node.props._audioSource : "";
  const missingAppSource =
    selectedSource.startsWith("app:") && !appDevices.some((d) => d.id === selectedSource);
  const selectLiveSource = (value: string) => {
    onUpdate(node.id, "_audioSource", value);
    if (isLiveDeviceId(value) && isTauri() && !isNativeAudioActive(value)) {
      void startNativeAudio(value).catch(() => undefined);
    }
  };

  const panelCard = (
    <div
      ref={placement.ref}
      data-properties
      data-docked={pinned ? "true" : "false"}
      data-property-columns={columns}
      data-density={rowHeight < 36 ? "dense" : "regular"}
      className={pinned
        ? "glass-panel compact-properties relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl"
        : "glass-panel modal-in compact-properties fixed z-[65] rounded-xl"}
      style={style}
      role="dialog"
      aria-label={`Параметры узла «${def?.label ?? node.type}»`}
      onKeyDown={(event) => {
        if (event.key === "Tab") event.stopPropagation();
      }}
    >
      <div
        data-properties-drag
        onPointerDown={beginMove}
        onPointerMove={movePanel}
        onPointerUp={endMove}
        onPointerCancel={endMove}
        title={pinned ? "Инспектор закреплён справа" : "Перетащите, чтобы переместить панель"}
        className={`compact-properties-header shrink-0 touch-none select-none ${pinned ? "" : dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/20 bg-black/20">
          <Icon name={def?.icon ?? "circle"} size={14} className="text-white/80" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[14px] font-semibold text-white">{def?.label ?? node.type}</h3>
          <p className="truncate text-[11px] text-white/75">{FAMILY_RU[def?.family ?? "tools"]} · выход: {OUTPUT_RU[def?.outputs ?? "figure"]}</p>
        </div>
        {def?.description && (
          <button
            type="button"
            onClick={() => setHelpOpen((open) => !open)}
            className={`compact-icon-button ${helpOpen ? "!text-[var(--accent)]" : "text-white/65"}`}
            aria-label="Справка по узлу"
            aria-expanded={helpOpen}
            title={helpOpen ? "Скрыть справку по узлу" : "Справка по узлу"}
          >
            <Icon name="help" size={14} />
          </button>
        )}
        <button type="button" onClick={onTogglePin} className={`compact-icon-button ${pinned ? "!text-[var(--accent)]" : ""}`} title={pinned ? "Открепить инспектор (плавающее окно)" : "Закрепить инспектор справа"} aria-label={pinned ? "Открепить инспектор" : "Закрепить инспектор"} aria-pressed={pinned}><Icon name="panel" size={14} /></button>
        {node.bypassed && <span className="font-mono text-[11px] font-medium text-[#ffce87]">БАЙПАС</span>}
        <button type="button" onClick={onClose} className="compact-icon-button" aria-label="Закрыть параметры" title="Закрыть (Esc)">
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className={pinned ? "min-h-0 flex-1 overflow-y-auto" : undefined}>

      {helpOpen && def?.description && (
        <div data-node-help className="border-b border-white/[0.08] bg-white/[0.03] px-2.5 py-2 text-[12px] leading-snug text-white/80">
          <p>{def.description}</p>
          {node.type === "Particles" && (
            <p className="mt-1.5 text-[11px] leading-snug text-white/55">
              Для облака подключите узел «Изображение». Для узнаваемой картинки попробуйте 1000 частиц/с, скорость и гравитацию 0; поверните облако по X или Y, чтобы увидеть глубину.
            </p>
          )}
        </div>
      )}
      {node.type === "OSC" && (
        <OscLiveInspector
          address={typeof node.props.address === "string" ? node.props.address : "/tempo"}
          argIndex={typeof node.props.argIndex === "number" ? node.props.argIndex : 0}
          onSelectAddress={(next) => onUpdate(node.id, "address", next)}
        />
      )}
      {node.type === "OSC Hub" && (
        <OscHubInspector
          channelsRaw={typeof node.props.channels === "string" ? node.props.channels : ""}
          onChangeChannels={(nextRaw) => onUpdate(node.id, "channels", nextRaw)}
        />
      )}
      {node.type === "Multiply" && (
        <MultiplyQuickPresets
          node={node}
          onSelectMultiplier={(value) => onUpdate(node.id, "multiplier", value)}
        />
      )}
      {isBlend && (
        <BlendInputsInspector
          nodeId={node.id}
          connectedInputs={connectedInputs}
          onDisconnect={onDisconnect}
          onReorder={onReorderBlendInputs}
        />
      )}
      {node.type === "Audio Analysis" && <>
        <label className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-2.5 py-2 text-[11px] text-white/65">Источник звука
          <span className="flex min-w-0 items-center gap-1">
            <select aria-label="Источник звука анализатора" value={typeof node.props._audioSource === "string" ? node.props._audioSource : (node.props.src ? "__legacy__" : "__live__")} onFocus={refreshLiveDevices} onChange={(event) => selectLiveSource(event.target.value)} className="max-w-[148px] rounded border border-white/15 bg-[#171c19] px-1 py-1 text-white/85">
              <option value="__live__">Живой вход</option>
              {missingAppSource && <option value={selectedSource}>Приложение не найдено (обновите)</option>}
              {appDevices.length > 0 && (
                <optgroup label="Приложения (изолированный звук)">
                  {appDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
              {systemDevices.length > 0 && (
                <optgroup label="Системный звук (WASAPI)">
                  {systemDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
              {micDevices.length > 0 && (
                <optgroup label="Микрофоны и входы">
                  {micDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
              {node.props.src && (node.props._audioSource === undefined || node.props._audioSource === "__legacy__") && <option value="__legacy__">Ранее выбранный файл</option>}
              {typeof node.props._audioSource === "string" && !["__live__", "__legacy__"].includes(node.props._audioSource) && !isLiveDeviceId(node.props._audioSource) && !audioSources.some((item) => item.id === node.props._audioSource) && <option value={node.props._audioSource}>Источник удалён</option>}
              {audioSources.map((source, index) => <option key={source.id} value={source.id}>{source.label || `Аудио ${index + 1}`}{source.bypassed ? " · выключен" : ""}</option>)}
            </select>
            {isTauri() && (
              <button type="button" onClick={refreshLiveDevices} title="Обновить список устройств и приложений" aria-label="Обновить список источников звука" className="compact-icon-button shrink-0">
                <Icon name="refresh" size={12} />
              </button>
            )}
          </span>
        </label>
        <AudioAnalyzerMeter node={node} />
      </>}
      {node.type === "Audio" && !node.props._localAudio && isTauri() && (
        <label className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-2.5 py-2 text-[11px] text-white/65">Живой вход
          <span className="flex min-w-0 items-center gap-1">
            <select aria-label="Живой источник звука" value={isLiveDeviceId(node.props._audioSource) ? node.props._audioSource : "__live__"} onFocus={refreshLiveDevices} onChange={(event) => selectLiveSource(event.target.value)} className="max-w-[148px] rounded border border-white/15 bg-[#171c19] px-1 py-1 text-white/85">
              <option value="__live__">По умолчанию</option>
              {missingAppSource && <option value={selectedSource}>Приложение не найдено (обновите)</option>}
              {appDevices.length > 0 && (
                <optgroup label="Приложения (изолированный звук)">
                  {appDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
              {systemDevices.length > 0 && (
                <optgroup label="Системный звук (WASAPI)">
                  {systemDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
              {micDevices.length > 0 && (
                <optgroup label="Микрофоны и входы">
                  {micDevices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </optgroup>
              )}
            </select>
            <button type="button" onClick={refreshLiveDevices} title="Обновить список устройств и приложений" aria-label="Обновить список источников звука" className="compact-icon-button shrink-0">
              <Icon name="refresh" size={12} />
            </button>
          </span>
        </label>
      )}
      {isMedia && <MediaRow node={node} onAttachMedia={onAttachMedia} onDetachMedia={onDetachMedia} onUpdate={onUpdate} mediaStatus={mediaStatus} />}
      <div className={isColor ? (width < 260 ? "flex flex-col" : "compact-color-layout") : undefined}>
        {isColor && (
          <ColorWheel node={node} onChange={(patch) => {
            if (onUpdateMany) onUpdateMany(node.id, patch);
            else Object.entries(patch).forEach(([name, value]) => onUpdate(node.id, name, value));
          }} />
        )}
        <div data-property-grid className="compact-property-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoRows: connectedInputs.some((input) => input.channelLabel) ? 80 : rowHeight }}>
          {props.map((prop) => (
            <PropertyRow key={prop.name} nodeId={node.id} nodeType={node.type} prop={prop} value={node.props[prop.name] ?? prop.default} connected={connectedInputs.find((input) => input.property === prop.name)} onChange={(value) => {
              if (node.type === "Audio" && prop.name === "bandPreset" && typeof value === "string" && Object.prototype.hasOwnProperty.call(AUDIO_BANDS, value)) {
                const band = AUDIO_BANDS[value as keyof typeof AUDIO_BANDS];
                const patch = { bandPreset: value, minFrequency: band.minHz, maxFrequency: band.maxHz };
                if (onUpdateMany) onUpdateMany(node.id, patch); else Object.entries(patch).forEach(([name, item]) => onUpdate(node.id, name, item));
              } else if (node.type === "Audio" && (prop.name === "minFrequency" || prop.name === "maxFrequency")) {
                const patch = { [prop.name]: value, bandPreset: "custom" };
                if (onUpdateMany) onUpdateMany(node.id, patch); else Object.entries(patch).forEach(([name, item]) => onUpdate(node.id, name, item));
              } else onUpdate(node.id, prop.name, value);
            }} onDisconnect={onDisconnect} onSwitchConnection={onSwitchConnection} onSwitchChannel={onSwitchChannel} />
          ))}
        </div>
      </div>

      </div>

      <div className="compact-properties-footer shrink-0">
        <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-white/40" title={hiddenProps.length ? `Системные свойства задаются связями: ${hiddenProps.map((prop) => prop.name).join(", ")}` : node.id}>
          {hiddenProps.length > 0 && <Icon name="info" size={12} className="shrink-0" />}
          <span className="truncate">{isBlend ? `Входов: ${blendFigureCount}` : hiddenProps.length > 0 ? `Системных: ${hiddenProps.length}` : `Параметров: ${props.length}`}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <a className="compact-action" href={docsUrl(node.type, def?.family)} target="_blank" rel="noreferrer" title="Читать в документации">Документация</a>
          <button type="button" onClick={() => onDelete(node.id)} className="compact-icon-button hover:text-[#ff9b9b]" title="Удалить узел">
            <Icon name="trash" size={12} />
          </button>
        </div>
      </div>
      {!pinned && (
        <>
          <div
            data-inspector-float-resize="w"
            role="presentation"
            onPointerDown={(event) => beginResize(event, "w")}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            title="Потяните, чтобы изменить ширину инспектора"
            className="absolute bottom-2 left-0 top-2 z-20 w-2.5 cursor-ew-resize"
          />
          <div
            data-inspector-float-resize="e"
            role="presentation"
            onPointerDown={(event) => beginResize(event, "e")}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            title="Потяните, чтобы изменить ширину инспектора"
            className="absolute bottom-2 right-0 top-2 z-20 w-2.5 cursor-ew-resize"
          />
        </>
      )}
    </div>
  );

  if (!pinned) return panelCard;
  return (
    <div className="relative z-30 flex h-full shrink-0 flex-col pb-2 pr-2 pt-[70px]" style={{ width: panelWidth }}>
      {panelCard}
      <div
        data-inspector-dock-resize
        role="presentation"
        onPointerDown={(event) => beginResize(event, "w")}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        title="Потяните, чтобы изменить ширину инспектора"
        className="group absolute -left-1.5 bottom-2 top-[70px] z-20 flex w-3 cursor-ew-resize items-center justify-center"
      >
        <span className="h-10 w-[3px] rounded-full bg-white/15 transition group-hover:bg-[var(--accent)]" />
      </div>
    </div>
  );
}