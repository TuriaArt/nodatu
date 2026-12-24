import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { clampFrame, resizeFrame, useViewportSize, type ResizeDirection, type ViewportSize } from "../hooks/useFloatingPanel";
import { NODE_DEFS } from "../lib/nodes";
import { replacementSimilarity } from "../lib/nodeReplacement";
import type { DataType, NodeDef } from "../lib/types";
import { Icon } from "./Icons";
import { ResizeHandles } from "./PanelHandles";

interface NodeLibraryProps {
  open: boolean;
  onClose: () => void;
  onAdd: (type: string) => void;
  onPinMode?: () => void;
  focusSignal?: number;
  replacementMode?: boolean;
  replacementSource?: NodeDef;
  compat?: DataType | null;
  compatLabel?: string | null;
  onCancelCompat?: () => void;
}

const TABS = [
  { id: "all", label: "ВСЕ" },
  { id: "sources", label: "ИСТОЧНИКИ" },
  { id: "streams", label: "ПОТОКИ" },
  { id: "effects", label: "ЭФФЕКТЫ" },
  { id: "tools", label: "ИНСТРУМЕНТЫ" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const FAMILY_RU: Record<string, string> = {
  sources: "Источники",
  streams: "Потоки",
  effects: "Эффекты",
  tools: "Инструменты",
};

const TYPE_RU: Record<string, string> = {
  number: "число",
  color: "цвет",
  point: "точка",
  text: "текст",
  figure: "фигура",
  boolean: "логическое",
};

const SIZE_KEY = "nodatu-library-size-v2";
const FRAME_KEY = "nodatu-library-frame-v1";
const MIN_W = 380;
const MIN_H = 240;
const DEFAULT_W = 700;
const DEFAULT_H = 400;

interface LibraryFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LibraryGesture {
  kind: "move" | ResizeDirection;
  pointerId: number;
  clientX: number;
  clientY: number;
  frame: LibraryFrame;
}

// No arbitrary maximums: the library can grow to fill the viewport,
// exactly like the render window. Only the screen edges limit it.
function fitFrame(frame: LibraryFrame, viewport: ViewportSize, collapsed: boolean): LibraryFrame {
  const fitted = clampFrame(frame, viewport, { minW: MIN_W, minH: MIN_H });
  return {
    ...fitted,
    y: collapsed
      ? Math.max(12, Math.min(viewport.height - 46 - 12, fitted.y))
      : fitted.y,
  };
}

function readSize() {
  try {
    const raw = window.localStorage.getItem(SIZE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { w?: number; h?: number };
      if (typeof parsed.w === "number" && typeof parsed.h === "number") {
        return { w: Math.max(MIN_W, parsed.w), h: Math.max(MIN_H, parsed.h) };
      }
    }
  } catch {
    /* ignore */
  }
  return { w: DEFAULT_W, h: DEFAULT_H };
}

function readFrame(): LibraryFrame {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  try {
    const saved = JSON.parse(window.localStorage.getItem(FRAME_KEY) ?? "null") as LibraryFrame | null;
    if (saved && [saved.x, saved.y, saved.w, saved.h].every((value) => typeof value === "number" && Number.isFinite(value))) {
      return fitFrame(saved, viewport, false);
    }
  } catch {
    /* Older sessions only stored the panel size. */
  }
  const { w, h } = readSize();
  return fitFrame({ x: 12, y: viewport.height - h - 12, w, h }, viewport, false);
}

export function NodeLibrary({ open, onClose, onAdd, onPinMode, focusSignal = 0, replacementMode = false, replacementSource, compat = null, compatLabel, onCancelCompat }: NodeLibraryProps) {
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [collapsed, setCollapsed] = useState(false);
  const [hovered, setHovered] = useState<NodeDef | null>(null);
  const [frame, setFrame] = useState(readFrame);
  const [dragging, setDragging] = useState(false);
  const viewport = useViewportSize();
  const gesture = useRef<LibraryGesture | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const layout = fitFrame(frame, viewport, collapsed);

  useEffect(() => {
    setFrame((current) => {
      const fitted = fitFrame(current, viewport, collapsed);
      return fitted.x === current.x && fitted.y === current.y && fitted.w === current.w && fitted.h === current.h ? current : fitted;
    });
  }, [viewport.width, viewport.height, collapsed]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FRAME_KEY, JSON.stringify(frame));
      window.localStorage.setItem(SIZE_KEY, JSON.stringify({ w: frame.w, h: frame.h }));
    } catch {
      /* Dragging also works when local storage is disabled. */
    }
  }, [frame]);

  useEffect(() => {
    if (!open || !replacementMode) return;
    setCollapsed(false);
    setQuery("");
    setTab("all");
  }, [open, replacementMode, focusSignal]);

  useEffect(() => {
    if (!open || (!focusSignal && !compat)) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [open, focusSignal, compat]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = NODE_DEFS.filter((def) => {
      const matchesCompat = !compat || def.props.some((prop) => prop.type === compat);
      const matchesTab = tab === "all" || def.family === tab;
      const matchesQuery =
        !q || `${def.label} ${def.description} ${def.type} ${FAMILY_RU[def.family] ?? ""}`.toLowerCase().includes(q);
      return matchesCompat && matchesTab && matchesQuery;
    });
    return replacementSource ? matches.sort((a, b) => replacementSimilarity(replacementSource, b) - replacementSimilarity(replacementSource, a)) : matches;
  }, [tab, query, compat, replacementSource]);

  useEffect(() => {
    setActiveIndex(0);
  }, [tab, query, compat]);

  useEffect(() => {
    if (collapsed) return;
    scrollRef.current?.querySelectorAll("[data-node-tile]")[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, collapsed]);

  const add = (def: NodeDef) => {
    onAdd(def.type);
    setQuery("");
    setHovered(null);
  };

  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === "Escape" && compat && onCancelCompat) {
      event.preventDefault();
      event.stopPropagation();
      onCancelCompat();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      if (onPinMode) { onPinMode(); return; }
      const index = TABS.findIndex((item) => item.id === tab);
      setTab(TABS[(index + 1) % TABS.length].id);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(filtered.length - 1, index + 1));
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === "Enter" && filtered[activeIndex]) {
      event.preventDefault();
      event.stopPropagation();
      add(filtered[activeIndex]);
    }
  };

  const beginGesture = (event: ReactPointerEvent<HTMLDivElement>, kind: LibraryGesture["kind"]) => {
    if (event.button !== 0) return;
    if (kind === "move" && (event.target as HTMLElement).closest("input, button, select, textarea, a, label")) return;
    event.preventDefault();
    event.stopPropagation();
    gesture.current = { kind, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, frame: layout };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(kind === "move");
  };

  const moveGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (start.kind === "move") {
      setFrame(fitFrame({ ...start.frame, x: start.frame.x + dx, y: start.frame.y + dy }, viewport, collapsed));
      return;
    }
    // All 8 edges/corners resize like the render window; only the viewport limits size.
    setFrame(resizeFrame(start.frame, start.kind, dx, dy, viewport, { minW: MIN_W, minH: MIN_H }));
  };

  const endGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    gesture.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  if (!open) return null;

  return (
    <div
      className="fixed z-[60]"
      style={{ left: layout.x, top: layout.y, width: layout.w }}
      onKeyDown={onKeyDown}
      data-node-library
      data-collapsed={collapsed}
    >
      <div className="glass-panel modal-in relative flex flex-col overflow-hidden rounded-2xl" style={{ height: collapsed ? 46 : layout.h }}>
        <div
          data-library-drag
          className={`flex h-[46px] touch-none shrink-0 select-none items-center justify-between gap-2 border-b border-white/[0.1] bg-white/[0.03] px-3 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
          title="Перетащите заголовок, чтобы переместить библиотеку"
          onPointerDown={(event) => beginGesture(event, "move")}
          onPointerMove={moveGesture}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onLostPointerCapture={() => { gesture.current = null; setDragging(false); }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Icon name="grip" size={12} className="shrink-0 text-white/35" />
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" />
            <span className="truncate text-[13px] font-medium tracking-[0.02em] text-white/90">{replacementMode ? "Заменить узел" : "Библиотека узлов"}</span>
            <span className="font-mono text-[11px] text-white/40">{filtered.length}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {!collapsed && (
              <div className="relative">
                <Icon name="search" size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/35" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && !compat) {
                      event.stopPropagation();
                      onClose();
                    }
                  }}
                  placeholder="Введите и нажмите ↵"
                  aria-label="Поиск узлов по названию и описанию"
                  className="h-7 rounded-[6px] border border-white/[0.1] bg-black/25 pl-7 pr-2 text-[12px] text-white/85 outline-none transition placeholder:text-white/35 focus:border-[var(--accent)]/40"
                  style={{ width: layout.w < 480 ? 112 : 200 }}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? "Развернуть библиотеку узлов" : "Свернуть библиотеку узлов"}
              title={collapsed ? "Развернуть" : "Свернуть"}
              className="grid h-7 w-7 place-items-center rounded-md text-white/45 transition hover:bg-white/[0.08] hover:text-white"
            >
              <Icon name="chevronDown" size={13} className={collapsed ? "" : "rotate-180"} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть библиотеку"
              className="grid h-7 w-7 place-items-center rounded-md text-white/45 transition hover:bg-white/[0.08] hover:text-white"
            >
              <Icon name="close" size={13} />
            </button>
          </div>
        </div>

        {!collapsed && (
          <>
            {compat && (
              <div className="flex h-[34px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[var(--accent)]/[0.06] px-3">
                <span className="truncate text-[11px] text-[#d7fbe0]">
                  Совместимо с <strong className="font-medium">{compatLabel ?? "узлом"}</strong> · вход {TYPE_RU[compat] ?? compat}
                </span>
                <button type="button" onClick={onCancelCompat} className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/60 hover:text-white">
                  ОТМЕНА · ESC
                </button>
              </div>
            )}
            <div className="flex h-[46px] shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-2.5">
              <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
                {TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-tab={item.id}
                    aria-pressed={tab === item.id}
                    onClick={() => setTab(item.id)}
                    className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium tracking-[0.02em] transition ${
                      tab === item.id
                        ? "border-[var(--accent)]/55 bg-[var(--accent)]/[0.14] text-[#e4fde9]"
                        : "border-white/[0.14] text-white/80 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    {item.id !== "all" && <span className="h-1.5 w-1.5 rounded-full border border-current opacity-70" />}
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="hidden shrink-0 items-center gap-1 pr-1 sm:flex">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  title="Сетка"
                  className={`grid h-6 w-6 place-items-center rounded transition ${viewMode === "grid" ? "bg-white/[0.08] text-[var(--accent)]" : "text-white/35 hover:text-white/70"}`}
                >
                  <Icon name="grid" size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="Список"
                  className={`grid h-6 w-6 place-items-center rounded transition ${viewMode === "list" ? "bg-white/[0.08] text-[var(--accent)]" : "text-white/35 hover:text-white/70"}`}
                >
                  <Icon name="list" size={13} />
                </button>
              </div>
            </div>

            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-2.5">
              {filtered.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <Icon name="search" size={20} className="text-white/25" />
                  <p className="text-[12px] text-white/50">Ничего не найдено по «{query}»</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setTab("all");
                    }}
                    className="rounded border border-white/10 px-2 py-1 text-[12px] text-white/65 hover:text-white"
                  >
                    Сбросить фильтры
                  </button>
                </div>
              ) : viewMode === "grid" ? (
                <div className="grid gap-x-1.5 gap-y-1.5" style={{ gridTemplateColumns: `repeat(${layout.w < 480 ? 4 : layout.w < 640 ? 5 : layout.w < 900 ? 6 : layout.w < 1200 ? 7 : 8}, minmax(0, 1fr))` }}>
                  {filtered.map((def, index) => (
                    <button
                      key={def.type}
                      type="button"
                      data-node-tile
                      tabIndex={-1}
                      onClick={() => add(def)}
                      onMouseEnter={() => {
                        setHovered(def);
                        setActiveIndex(index);
                      }}
                      title={def.description}
                      className={`group flex min-h-[94px] flex-col items-center justify-start gap-1.5 rounded-lg border px-1.5 py-2 transition ${
                        activeIndex === index
                          ? "border-[var(--accent)]/45 bg-white/[0.06]"
                          : "border-transparent hover:border-white/15 hover:bg-white/[0.05]"
                      }`}
                    >
                      <span
                        className={`grid h-12 w-12 place-items-center rounded-lg transition ${
                          activeIndex === index ? "text-[var(--accent)]" : "text-white/85 group-hover:text-white"
                        }`}
                      >
                        <Icon name={def.icon} size={42} strokeWidth={1.25} />
                      </span>
                      <span className={`max-w-full truncate px-0.5 text-[12px] font-medium leading-tight ${activeIndex === index ? "text-[var(--accent)]" : "text-white/90 group-hover:text-white"}`}>
                        {def.label}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {filtered.map((def, index) => (
                    <button
                      key={def.type}
                      type="button"
                      data-node-tile
                      tabIndex={-1}
                      onClick={() => add(def)}
                      onMouseEnter={() => {
                        setHovered(def);
                        setActiveIndex(index);
                      }}
                      title={def.description}
                      className={`flex items-center gap-3 rounded-lg border px-2 py-2 text-left transition ${
                        activeIndex === index ? "border-[var(--accent)]/30 bg-[var(--accent)]/[0.06]" : "border-transparent hover:bg-white/[0.04]"
                      }`}
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-black/25 text-white/75">
                        <Icon name={def.icon} size={28} strokeWidth={1.3} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-[12px] ${activeIndex === index ? "text-[var(--accent)]" : "text-white/80"}`}>{def.label}</span>
                        <span className="block truncate text-[11px] text-white/45">{def.description}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-white/35">{TYPE_RU[def.outputs] ?? def.outputs}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex h-[44px] shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] bg-black/20 px-3">
              <p className="truncate text-[12px] text-white/75">
                {hovered
                  ? `${FAMILY_RU[hovered.family] ?? hovered.family} · выход: ${TYPE_RU[hovered.outputs] ?? hovered.outputs} — ${hovered.description}`
                  : "Поиск по названию и описанию · Tab переключает семейства"}
              </p>
              <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-white/45">
                <span className="rounded border border-white/10 bg-white/[0.04] px-1 py-0.5">TAB</span>
                <span className="hidden sm:inline">семейство</span>
                <span className="rounded border border-white/10 bg-white/[0.04] px-1 py-0.5">↵</span>
                <span className="hidden sm:inline">добавить</span>
              </div>
            </div>
          </>
        )}
      </div>

      {!collapsed && (
        <ResizeHandles
          testPrefix="library-resize"
          onBegin={(dir, event) => beginGesture(event, dir)}
          onMove={moveGesture}
          onEnd={endGesture}
        />
      )}
    </div>
  );
}
