import { useEffect, useId, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { usePanelPlacement, useViewportSize } from "../hooks/useFloatingPanel";
import { NODE_MAP } from "../lib/nodes";
import { fileAudioLevel, fileAudioStatus, subscribeFileAudio, unlockFileAudio } from "../lib/audioFiles";
import { liveAudioLevel } from "../lib/stores";
import { isLocalMedia } from "../lib/mediaAssets";
import type { MediaStatus } from "../hooks/useMediaAssets";
import type { GraphNode, PropDef, PropValue, Vec2 } from "../lib/types";
import { Icon } from "./Icons";

interface ConnectedInput {
  property: string;
  fromLabel: string;
  connectionId: string;
}

interface PropertiesPanelProps {
  node: GraphNode;
  position: Vec2;
  connectedInputs: ConnectedInput[];
  onClose: () => void;
  onUpdate: (nodeId: string, name: string, value: PropValue) => void;
  onUpdateMany?: (nodeId: string, patch: Record<string, PropValue>) => void;
  onToggleBypass: (nodeId: string) => void;
  onDuplicate: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onDisconnect: (connectionId: string) => void;
  onAttachMedia: (nodeId: string, file: File) => void;
  onDetachMedia: (nodeId: string) => void;
  mediaStatus?: MediaStatus;
}

const FAMILY_RU: Record<string, string> = {
  sources: "Источники", streams: "Потоки", effects: "Эффекты", tools: "Инструменты",
};
const OUTPUT_RU: Record<string, string> = {
  figure: "фигура", number: "число", color: "цвет", point: "точка", text: "текст", boolean: "логическое",
};
const PROP_LABEL_RU: Record<string, string> = {
  radius: "Радиус", side: "Сторона", x: "X", y: "Y", z: "Z", rot: "Поворот", rotX: "Поворот X", rotY: "Поворот Y", rotZ: "Поворот Z",
  color: "Цвет", hue: "Оттенок", saturation: "Насыщенность", luminosity: "Яркость", opacity: "Прозрачность", strokeWidth: "Толщина обводки",
  zindex: "Порядок", frequency: "Частота", amplitude: "Амплитуда", offset: "Смещение", phase: "Фаза", increment: "Шаг", speed: "Скорость",
  value: "Значение", min: "Минимум", max: "Максимум", intensity: "Интенсивность", threshold: "Порог", amount: "Величина", decay: "Затухание",
  blendMode: "Режим смешивания", scale: "Масштаб", gain: "Усиление", count: "Количество", columns: "Столбцы", rows: "Строки", spacing: "Интервал",
  size: "Размер", detail: "Детализация", width: "Ширина", height: "Высота", length: "Длина", corner: "Скругление", sides: "Стороны", fov: "Обзор",
  loop: "Зацикливание", autoplay: "Автовоспроизведение", muted: "Без звука", front: "Спереди", useScene: "Вся сцена", backfaceCulling: "Скрытие граней",
  outline: "Контур", bounciness: "Упругость", wrap: "Замыкание", segments: "Сегменты", rotation: "Поворот", zoom: "Зум", blur: "Размытие",
  falloff: "Спад", mode: "Режим", pixels: "Пиксели", colors: "Цветов", scanlines: "Скан-линии", cc: "CC", channel: "Канал", floor: "Пол",
  minFrequency: "Мин. частота", maxFrequency: "Макс. частота", gate: "Порог, %", variance: "Разброс", angle: "Угол", smoothing: "Сглаживание", mix: "Смешение",
};

function labelFor(name: string) {
  return PROP_LABEL_RU[name] ?? name.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

function MediaRow({ node, onAttachMedia, onDetachMedia, mediaStatus }: Pick<PropertiesPanelProps, "node" | "onAttachMedia" | "onDetachMedia" | "mediaStatus">) {
  const isVideo = node.type === "Video";
  const isAudio = node.type === "Audio";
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
            accept={isAudio ? "audio/*" : isVideo ? "video/*" : "image/*"}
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
      <span>{src ? (audioStatus || "файл выбран") : "Подключите микрофон в настройках аудио"}</span>
      {src && <button type="button" className="compact-action" onClick={unlockFileAudio}>Включить звук</button>}
    </div>}
    {isAudio && <AudioBandMeter node={node} />}
    </>
  );
}

function AudioBandMeter({ node }: { node: GraphNode }) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    const refresh = () => {
      const min = Number(node.props.minFrequency ?? 20);
      const max = Number(node.props.maxFrequency ?? 2000);
      setLevel(node.props.src ? fileAudioLevel(node.id, min, max) : liveAudioLevel(min, max));
    };
    refresh();
    const timer = window.setInterval(refresh, 120);
    return () => window.clearInterval(timer);
  }, [node]);
  return <div className="flex items-center gap-2 border-t border-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/50" title="Средняя амплитуда до усиления и порога; при подключённых свойствах показаны значения, заданные вручную">
    <span>Уровень диапазона</span><span className="h-1 flex-1 bg-white/10"><span className="block h-full bg-[var(--accent)]" style={{ width: `${level * 100}%` }} /></span><span data-audio-band>{Math.round(level * 100)}%</span>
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

function PropertyRow({ prop, value, connected, onChange, onDisconnect }: {
  prop: PropDef;
  value: PropValue;
  connected?: ConnectedInput;
  onChange: (value: PropValue) => void;
  onDisconnect: (connectionId: string) => void;
}) {
  const id = useId();
  const label = labelFor(prop.name);
  const numberValue = typeof value === "number" ? value : Number(value) || 0;

  return (
    <div className={`compact-property-field${connected ? " is-connected" : ""}`} data-property={prop.name}>
      <div className="compact-field-main">
        <label htmlFor={id} className="compact-field-label" title={`${label} (${prop.name})`}>{label}</label>
        {connected ? (
          <div className="compact-connected-input" title={`Управляется узлом «${connected.fromLabel}»`}>
            <span className="h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
            <span className="min-w-0 truncate">{connected.fromLabel}</span>
            <button type="button" onClick={() => onDisconnect(connected.connectionId)} aria-label={`Отключить вход ${label}`} title="Отключить вход">
              <Icon name="close" size={11} />
            </button>
          </div>
        ) : prop.type === "number" ? (
          <div className="compact-number-control">
            <input id={id} type="number" value={numberValue} step={prop.step ?? 1} onChange={(event) => onChange(Number(event.target.value))} />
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
            {prop.options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        ) : (
          <input id={id} type="text" value={String(value)} onChange={(event) => onChange(event.target.value)} className={`compact-field-text${prop.type === "point" ? " font-mono" : ""}`} />
        )}
      </div>
      {!connected && prop.type === "number" && (
        <input
          type="range"
          aria-label={`${label}: ползунок`}
          min={prop.min ?? 0}
          max={prop.max ?? 100}
          step={prop.step ?? 1}
          value={Math.max(prop.min ?? 0, Math.min(prop.max ?? 100, numberValue))}
          onChange={(event) => onChange(Number(event.target.value))}
          className="compact-field-range"
        />
      )}
    </div>
  );
}

export function PropertiesPanel({ node, position, connectedInputs, onClose, onUpdate, onUpdateMany, onToggleBypass, onDuplicate, onDelete, onDisconnect, onAttachMedia, onDetachMedia, mediaStatus }: PropertiesPanelProps) {
  const def = NODE_MAP[node.type];
  const viewport = useViewportSize();
  const props = def?.props.filter((prop) => !prop.hidden) ?? [];
  const hiddenProps = def?.props.filter((prop) => prop.hidden) ?? [];
  const isMedia = node.type === "Image" || node.type === "Video" || node.type === "Audio";
  const isColor = node.type === "Color";
  const availableWidth = viewport.width - 24;
  const bodyBudget = Math.max(56, Math.min(264, viewport.height - Math.min(76, viewport.height * 0.2) - 88 - (isMedia ? 36 : 0)));
  const maxColumns = Math.max(1, Math.min(3, Math.floor(availableWidth / 172)));
  const columns = isColor ? 1 : Math.min(maxColumns, Math.max(props.length > 5 ? 2 : 1, Math.ceil(props.length / Math.max(1, Math.floor(bodyBudget / 44)))));
  const rows = Math.max(1, Math.ceil(props.length / columns));
  const rowHeight = Math.max(28, Math.min(44, Math.floor(bodyBudget / rows)));
  const width = Math.min(availableWidth, isColor ? 436 : columns === 1 ? 320 : columns * 258);
  const placement = usePanelPlacement(position, width, viewport);
  const [posOverride, setPosOverride] = useState<Vec2 | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ pointerId: number; clientX: number; clientY: number; origin: Vec2 } | null>(null);

  useEffect(() => {
    setPosOverride(null);
  }, [node.id]);

  const beginMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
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

  const style = posOverride ? { left: posOverride.x, top: posOverride.y, width } : placement.style;

  return (
    <div
      ref={placement.ref}
      data-properties
      data-property-columns={columns}
      data-density={rowHeight < 36 ? "dense" : "regular"}
      className="glass-panel modal-in compact-properties fixed z-[65] rounded-xl"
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
        title="Перетащите, чтобы переместить панель"
        className={`compact-properties-header touch-none select-none ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/20 bg-black/20">
          <Icon name={def?.icon ?? "circle"} size={14} className="text-white/80" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-medium text-white/90">{def?.label ?? node.type}</h3>
          <p className="truncate text-[10px] text-white/45">{FAMILY_RU[def?.family ?? "tools"]} · выход: {OUTPUT_RU[def?.outputs ?? "figure"]}</p>
        </div>
        {node.bypassed && <span className="font-mono text-[10px] text-[#ffce87]">БАЙПАС</span>}
        <button type="button" onClick={() => onToggleBypass(node.id)} className="compact-icon-button" title={node.bypassed ? "Включить узел" : "Отключить узел"} aria-pressed={Boolean(node.bypassed)}>
          <Icon name={node.bypassed ? "eyeOff" : "eye"} size={13} />
        </button>
        <button type="button" onClick={onClose} className="compact-icon-button" aria-label="Закрыть параметры" title="Закрыть (Esc)">
          <Icon name="close" size={13} />
        </button>
      </div>

      {isMedia && <MediaRow node={node} onAttachMedia={onAttachMedia} onDetachMedia={onDetachMedia} mediaStatus={mediaStatus} />}
      <div className={isColor ? "compact-color-layout" : undefined}>
        {isColor && (
          <ColorWheel node={node} onChange={(patch) => {
            if (onUpdateMany) onUpdateMany(node.id, patch);
            else Object.entries(patch).forEach(([name, value]) => onUpdate(node.id, name, value));
          }} />
        )}
        <div data-property-grid className="compact-property-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoRows: rowHeight }}>
          {props.map((prop) => (
            <PropertyRow key={prop.name} prop={prop} value={node.props[prop.name] ?? prop.default} connected={connectedInputs.find((input) => input.property === prop.name)} onChange={(value) => onUpdate(node.id, prop.name, value)} onDisconnect={onDisconnect} />
          ))}
        </div>
      </div>

      <div className="compact-properties-footer">
        <span className="flex min-w-0 items-center gap-1.5 text-[10px] text-white/40" title={hiddenProps.length ? `Системные свойства задаются связями: ${hiddenProps.map((prop) => prop.name).join(", ")}` : node.id}>
          {hiddenProps.length > 0 && <Icon name="info" size={12} className="shrink-0" />}
          <span className="truncate">{hiddenProps.length > 0 ? `Системных: ${hiddenProps.length}` : `Параметров: ${props.length}`}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => onDuplicate(node.id)} className="compact-action">
            <Icon name="copy" size={11} />Дублировать
          </button>
          <button type="button" onClick={() => onDelete(node.id)} className="compact-icon-button hover:text-[#ff9b9b]" title="Удалить узел">
            <Icon name="trash" size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}