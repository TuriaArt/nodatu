import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { clampFrame, resizeFrame, useViewportSize, type ResizeDirection } from "../hooks/useFloatingPanel";
import { NODE_MAP } from "../lib/nodes";
import { nodeSuggestions } from "../lib/nodeSuggestions";
import type { SuggestionDirection } from "../lib/nodeSuggestions";
import type { DataType, Graph, GraphNode } from "../lib/types";
import { Icon } from "./Icons";
import { ResizeHandles } from "./PanelHandles";

interface AvailableNodesProps {
  fromNode: GraphNode;
  anchor: { x: number; y: number } | null;
  onClose: () => void;
  onAdd: (type: string) => void;
  graph: Graph;
  direction: SuggestionDirection;
}

const FAMILY_RU: Record<string, string> = {
  sources: "Источники",
  streams: "Потоки",
  effects: "Эффекты",
  tools: "Инструменты",
};

const TYPE_RU: Record<DataType, string> = {
  number: "число",
  color: "цвет",
  point: "точка",
  text: "текст",
  figure: "фигура",
  boolean: "логическое",
};

const MIN_W = 380;
const MIN_H = 300;
const ROW_H = 41;
const CHROME_H = 44 + 52 + 48 + 16;

type Gesture =
  | { kind: "move"; pointerId: number; clientX: number; clientY: number; frame: Frame }
  | { kind: ResizeDirection; pointerId: number; clientX: number; clientY: number; frame: Frame };

interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
}

function autoHeight(count: number, viewportH: number, top: number) {
  const maxH = Math.max(MIN_H, viewportH - top - 12);
  return Math.max(MIN_H, Math.min(maxH, CHROME_H + Math.max(count, 1) * ROW_H));
}

export function AvailableNodes({ fromNode, anchor, onClose, onAdd, graph, direction }: AvailableNodesProps) {
  const source = NODE_MAP[fromNode.type];
  const suggestions = useMemo(() => nodeSuggestions(fromNode, graph, direction), [fromNode, graph, direction]);
  const tabs = useMemo(() => {
    const families = new Set<string>();
    suggestions.forEach(({ def }) => families.add(def.family));
    return [{ id: "all", label: "ВСЕ" }, ...[...families].map((family) => ({ id: family, label: FAMILY_RU[family] ?? family }))];
  }, [suggestions]);

  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const viewport = useViewportSize();
  const gesture = useRef<Gesture | null>(null);
  const heightManual = useRef(false);
  const [dragging, setDragging] = useState(false);

  const [frame, setFrame] = useState<Frame>(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(520, vw - 24);
    const x = Math.max(12, Math.min(vw - w - 12, anchor?.x ?? vw * 0.3));
    const top = Math.max(72, Math.min(vh - MIN_H - 12, anchor?.y ?? 160));
    const initial = nodeSuggestions(fromNode, graph, direction).length;
    return { x, y: top, w, h: autoHeight(initial, vh, top) };
  });

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return suggestions.filter(({ def }) => {
      if (tab !== "all" && def.family !== tab) return false;
      if (!q) return true;
      return `${def.label} ${def.description} ${def.type} ${FAMILY_RU[def.family] ?? def.family}`.toLowerCase().includes(q);
    });
  }, [query, tab, suggestions]);

  useEffect(() => {
    setActive(0);
  }, [tab, query]);

  // Auto-fit height to the whole list so no scrollbar appears by default.
  // Manual vertical resize opts out until the header is double-clicked.
  useEffect(() => {
    if (heightManual.current) return;
    setFrame((current) => {
      const h = autoHeight(matches.length, viewport.height, current.y);
      if (Math.abs(h - current.h) < 2) return current;
      return { ...current, h };
    });
  }, [matches.length, viewport.height]);

  // Keep the panel inside the viewport on window resize.
  useEffect(() => {
    setFrame((current) => clampFrame(current, viewport, { minW: MIN_W, minH: MIN_H }));
  }, [viewport.width, viewport.height]);

  useEffect(() => {
    listRef.current?.querySelectorAll("[data-available-node]")[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const selected = matches[active];

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      const index = tabs.findIndex((item) => item.id === tab);
      setTab(tabs[(index + 1) % tabs.length].id);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((value) => Math.min(matches.length - 1, value + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((value) => Math.max(0, value - 1));
      return;
    }
    if (event.key === "Enter" && selected) {
      event.preventDefault();
      onAdd(selected.def.type);
    }
  };

  const beginGesture = (event: ReactPointerEvent<HTMLDivElement>, kind: Gesture["kind"]) => {
    if (event.button !== 0) return;
    if (kind === "move" && (event.target as HTMLElement).closest("input, button, select, textarea, a, label")) return;
    event.preventDefault();
    event.stopPropagation();
    gesture.current = { kind, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, frame } as Gesture;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(kind === "move");
  };

  const moveGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (start.kind === "move") {
      setFrame(clampFrame({ ...start.frame, x: start.frame.x + dx, y: start.frame.y + dy }, viewport, { minW: MIN_W, minH: MIN_H }));
      return;
    }
    if (start.kind.includes("n") || start.kind.includes("s")) heightManual.current = true;
    setFrame(resizeFrame(start.frame, start.kind, dx, dy, viewport, { minW: MIN_W, minH: MIN_H }));
  };

  const endGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    gesture.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const resetAutoHeight = () => {
    heightManual.current = false;
    setFrame((current) => ({ ...current, h: autoHeight(matches.length, viewport.height, current.y) }));
  };

  return (
    <div
      data-available-nodes
      className="glass-panel modal-in fixed z-[70] flex flex-col overflow-hidden rounded-2xl border-white/[0.16]"
      style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }}
      onKeyDown={onKeyDown}
    >
      <div
        data-available-drag
        onPointerDown={(event) => beginGesture(event, "move")}
        onPointerMove={moveGesture}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onDoubleClick={resetAutoHeight}
        title="Перетащите, чтобы переместить · двойной клик — подогнать высоту под список"
        className={`flex h-11 shrink-0 touch-none select-none items-center justify-between gap-3 border-b border-white/[0.1] bg-white/[0.04] px-3 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <span className="flex shrink-0 items-center gap-2 text-[13px] font-medium text-white/90">
          <Icon name="grip" size={12} className="text-white/35" />
          Доступные узлы
        </span>
        <div className="relative min-w-0 max-w-[230px] flex-1">
          <Icon name="search" size={11} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Введите и нажмите ↵"
            aria-label="Поиск доступных узлов"
            className="h-7 w-full rounded-[6px] border border-white/[0.08] bg-black/25 pl-7 pr-2 text-[12px] text-white/85 outline-none placeholder:text-white/35 focus:border-[var(--accent)]/40"
          />
        </div>
      </div>

      <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-white/[0.08] px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`flex h-7 items-center gap-1.5 rounded-md border px-3 text-[12px] transition ${
                tab === item.id
                  ? "border-[var(--accent)]/40 bg-[var(--accent)] text-[#0b1b10] shadow-[0_0_18px_rgba(163,240,176,.18)]"
                  : "border-white/[0.12] bg-white/[0.02] text-white/70 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              {item.id !== "all" && <span className={`h-1.5 w-1.5 rounded-full ${tab === item.id ? "bg-[#0b1b10]/70" : "border border-white/50"}`} />}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div ref={listRef} className="w-[46%] shrink-0 overflow-y-auto border-r border-white/[0.08] py-2">
          {matches.length === 0 && <p className="px-3 py-4 text-[12px] text-white/45">Нет совместимых узлов</p>}
          {matches.map(({ def }, index) => (
            <button
              key={def.type}
              type="button"
              data-available-node={def.type}
              tabIndex={-1}
              onMouseEnter={() => setActive(index)}
              onClick={() => onAdd(def.type)}
              className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition ${
                active === index ? "bg-white/[0.06] text-[var(--accent)]" : "text-white/75 hover:bg-white/[0.035] hover:text-white"
              }`}
            >
              <span
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border ${
                  active === index ? "border-[var(--accent)]/40 bg-[var(--accent)]/[0.1] text-[var(--accent)]" : "border-white/[0.08] bg-black/20 text-white/65"
                }`}
              >
                <Icon name={def.icon} size={14} strokeWidth={1.4} />
              </span>
              <span className={`text-[13px] ${active === index ? "font-medium" : ""}`}>{def.label}</span>
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1 overflow-y-auto p-4">
          {selected ? (
            <>
              <h3 className="mb-3 text-[13px] font-medium text-white/90">{selected.def.label}</h3>
              <div className="mb-3 space-y-1 text-[12px] leading-relaxed">
                <p>
                  <span className="text-[var(--accent)]">Семейство:</span> <span className="text-white/75">{FAMILY_RU[selected.def.family] ?? selected.def.family}</span>
                </p>
                <p>
                  <span className="text-[var(--accent)]">Выходные данные:</span>{" "}
                  <span className="text-white/75">{TYPE_RU[selected.def.outputs] ?? selected.def.outputs}</span>
                </p>
                <p>
                  <span className="text-[var(--accent)]">Подключение:</span>{" "}
                  <span className="break-words font-mono text-white/75">{selected.flow === "into" ? `${selected.def.label} → ${source?.label}.${selected.property}` : `${source?.label} → ${selected.def.label}.${selected.property}`}</span>
                </p>
              </div>
              <p className="mb-3 text-[12px] leading-[1.5] text-white/65">{selected.def.description}</p>
              <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2">
                <p className="text-[11px] leading-relaxed text-white/40">
                  {selected.flow === "into"
                    ? `Управляет свойством «${selected.property}» узла «${source?.label ?? fromNode.type}».`
                    : `Обрабатывает выход узла «${source?.label ?? fromNode.type}».`}
                </p>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Icon name="search" size={20} className="text-white/20" />
              <p className="text-[12px] text-white/40">Начните вводить название или описание</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-black/20 px-3 text-[11px] text-white/45">
        <span className="flex items-center gap-2 font-mono">
          <span className="rounded border border-white/10 bg-white/[0.04] px-1">↑↓</span> выбор
          <span className="rounded border border-white/10 bg-white/[0.04] px-1">↵</span> добавить
          <span className="rounded border border-white/10 bg-white/[0.04] px-1">Tab</span> семейство
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 text-[12px] text-white/70 transition hover:bg-white/[0.07] hover:text-white"
        >
          <Icon name="chevronLeft" size={11} /> Назад
        </button>
      </div>

      <ResizeHandles
        testPrefix="available-resize"
        onBegin={(dir, event) => beginGesture(event, dir)}
        onMove={moveGesture}
        onEnd={endGesture}
      />
    </div>
  );
}
