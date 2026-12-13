import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { resizeFrame, useViewportSize, type ResizeDirection } from "../hooks/useFloatingPanel";
import { LAYER_BLENDS } from "../lib/layers";
import type { LayerChain } from "../lib/layers";
import type { PropValue } from "../lib/types";
import { Icon } from "./Icons";
import { ResizeHandles } from "./PanelHandles";

interface LayersPanelProps {
  chains: LayerChain[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onPreviewOrder: (ids: string[] | null, activeId: string) => void;
  onReorder: (ids: string[], activeId: string) => void;
  onUpdate: (id: string, patch: Record<string, PropValue>) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  onClose: () => void;
}

const WIDTH_KEY = "nodatu-layers-width-v1";
const MIN_W = 360;
const MIN_H = 160;
const HEADER_H = 40;
const FOOTER_H = 28;

function readWidth() {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(saved) && saved > 0) return Math.max(MIN_W, saved);
  } catch {
    /* optional preference */
  }
  return 560;
}

type PanelGesture =
  | { kind: "move"; pointerId: number; clientX: number; clientY: number; frame: PanelFrame }
  | { kind: ResizeDirection; pointerId: number; clientX: number; clientY: number; frame: PanelFrame };

interface PanelFrame {
  x: number;
  y: number;
  w: number;
  h: number | null;
}

/** One place to select, reorder and composite the real graph output chains. */
export function LayersPanel({ chains, activeId, onSelect, onPreviewOrder, onReorder, onUpdate, onDelete, onAdd, onClose }: LayersPanelProps) {
  const viewport = useViewportSize();
  const listRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<() => void>(() => undefined);
  const gesture = useRef<PanelGesture | null>(null);
  const [dragging, setDragging] = useState(false);
  const [frame, setFrame] = useState<PanelFrame>(() => {
    const w = Math.min(readWidth(), window.innerWidth - 24);
    const anchor = document.querySelector("[data-layers-button]")?.getBoundingClientRect();
    const x = anchor ? Math.max(12, Math.min(window.innerWidth - w - 12, anchor.left - 66)) : (window.innerWidth - w) / 2;
    return { x, y: anchor ? anchor.bottom + 8 : 64, w, h: null };
  });
  const [draft, setDraft] = useState<string[] | null>(null);
  const [drag, setDrag] = useState<{ id: string; top: number; left: number; width: number; height: number } | null>(null);
  const wide = frame.w >= 540;
  const idsRef = useRef<string[]>([]);
  const shownIds = draft ?? chains.map((chain) => chain.id);
  const shown = shownIds.map((id) => chains.find((chain) => chain.id === id)).filter((chain): chain is LayerChain => Boolean(chain));
  const draggedChain = chains.find((chain) => chain.id === drag?.id);

  // Persist only the width; position follows the toolbar button on each open.
  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(frame.w));
    } catch {
      /* optional preference */
    }
  }, [frame.w]);

  // Keep the panel on screen when the window itself resizes.
  useEffect(() => {
    setFrame((current) => {
      const w = Math.min(current.w, viewport.width - 24);
      return {
        ...current,
        w: Math.max(MIN_W, w),
        x: Math.max(12, Math.min(viewport.width - w - 12, current.x)),
        y: Math.max(64, Math.min(viewport.height - 120, current.y)),
      };
    });
  }, [viewport.width, viewport.height]);

  useEffect(() => () => cleanupRef.current(), []);

  const beginPanelGesture = (event: ReactPointerEvent<HTMLDivElement>, kind: PanelGesture["kind"]) => {
    if (event.button !== 0) return;
    if (kind === "move" && (event.target as HTMLElement).closest("input, button, select, textarea, a, label")) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = (event.currentTarget.closest("[data-layers-panel]") as HTMLElement)?.getBoundingClientRect();
    const base: PanelFrame = { x: frame.x, y: frame.y, w: frame.w, h: frame.h ?? rect?.height ?? 200 };
    gesture.current = { kind, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, frame: base } as PanelGesture;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(kind === "move");
  };

  const movePanelGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = gesture.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (start.kind === "move") {
      setFrame((current) => ({
        ...current,
        x: Math.max(12, Math.min(viewport.width - current.w - 12, start.frame.x + dx)),
        y: Math.max(64, Math.min(viewport.height - 120, start.frame.y + dy)),
      }));
      return;
    }
    const next = resizeFrame(
      { x: start.frame.x, y: start.frame.y, w: start.frame.w, h: start.frame.h ?? 200 },
      start.kind,
      dx,
      dy,
      viewport,
      { minW: MIN_W, minH: MIN_H },
    );
    // Pure horizontal resize keeps automatic height (no scrollbar by default).
    if (start.kind === "e" || start.kind === "w") {
      setFrame((current) => ({ ...current, x: next.x, w: next.w }));
    } else {
      setFrame(next);
    }
  };

  const endPanelGesture = (event: ReactPointerEvent<HTMLDivElement>) => {
    gesture.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const beginReorder = (event: ReactPointerEvent<HTMLButtonElement>, id: string) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    cleanupRef.current();
    const row = event.currentTarget.closest<HTMLElement>("[data-layer-row]");
    const rect = row?.getBoundingClientRect();
    if (!rect) return;
    onSelect(id);
    const startY = event.clientY;
    const grabY = event.clientY - rect.y;
    const original = chains.map((chain) => chain.id);
    idsRef.current = original;
    let moved = false;

    const move = (moveEvent: PointerEvent) => {
      if (!moved && Math.abs(moveEvent.clientY - startY) < 3) return;
      moved = true;
      setDrag({ id, top: moveEvent.clientY - grabY, left: rect.left, width: rect.width, height: rect.height });
      const others = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-layer-row]") ?? [])].filter((el) => el.dataset.layerRow !== id);
      const index = others.filter((el) => {
        const r = el.getBoundingClientRect();
        return moveEvent.clientY > r.top + r.height / 2;
      }).length;
      const next = idsRef.current.filter((item) => item !== id);
      next.splice(index, 0, id);
      if (next.join("|") !== idsRef.current.join("|")) {
        idsRef.current = next;
        setDraft(next);
        onPreviewOrder(next, id);
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", cancel);
      cleanupRef.current = () => undefined;
    };
    const cancel = () => {
      cleanup();
      setDrag(null);
      setDraft(null);
      onPreviewOrder(null, id);
    };
    const key = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.stopImmediatePropagation();
      keyEvent.preventDefault();
      cancel();
    };
    const up = () => {
      cleanup();
      setDrag(null);
      setDraft(null);
      if (moved && idsRef.current.join("|") !== original.join("|")) onReorder(idsRef.current, id);
      else onPreviewOrder(null, id);
    };
    cleanupRef.current = cancel;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", cancel);
  };

  // Auto height by default: the list shows every layer, no scrollbar.
  // A manual vertical resize pins an explicit height instead.
  const explicitH = frame.h;
  const listStyle: React.CSSProperties | undefined = explicitH
    ? { height: Math.max(60, explicitH - HEADER_H - FOOTER_H), overflowY: "auto" }
    : undefined;

  return (
    <div
      data-layers-panel
      data-wide={wide}
      className="glass-panel modal-in fixed z-[75] rounded-xl"
      style={{ left: frame.x, top: frame.y, width: frame.w, ...(explicitH ? { height: explicitH } : {}) }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => { if (event.key === "Tab") event.stopPropagation(); }}
    >
      <div
        data-layers-drag
        onPointerDown={(event) => beginPanelGesture(event, "move")}
        onPointerMove={movePanelGesture}
        onPointerUp={endPanelGesture}
        onPointerCancel={endPanelGesture}
        onDoubleClick={() => setFrame((current) => ({ ...current, h: null }))}
        title="Перетащите, чтобы переместить · двойной клик — подогнать высоту"
        className={`flex h-10 touch-none select-none items-center justify-between border-b border-white/[0.07] px-3 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <span className="flex min-w-0 items-center gap-2 font-mono text-[12px] text-white/80">
          <Icon name="grip" size={12} className="shrink-0 text-white/35" />
          Слои <span className="text-white/35">{chains.length}</span>
        </span>
        <div className="flex items-center gap-1">
          <button type="button" onClick={onAdd} title="Добавить источник" className="compact-icon-button" aria-label="Добавить источник"><Icon name="plus" size={13} /></button>
          <button type="button" onClick={onClose} title="Закрыть слои" className="compact-icon-button" aria-label="Закрыть слои"><Icon name="close" size={13} /></button>
        </div>
      </div>
      <div ref={listRef} className="p-1.5" style={listStyle}>
        {!chains.length && <p className="px-2 py-4 text-[12px] text-white/50">Добавьте источник, чтобы появился первый слой.</p>}
        {shown.map((chain, index) => (
          <div
            key={chain.id}
            data-layer-row={chain.id}
            onClick={() => onSelect(chain.id)}
            className={`layers-edit-row ${activeId === chain.id ? "is-active" : ""} ${drag?.id === chain.id ? "is-dragging" : ""}`}
            style={{ gridTemplateColumns: wide ? "22px minmax(90px, 1fr) minmax(310px, 350px) 24px 24px" : "22px minmax(0, 1fr) 24px 24px" }}
          >
            <button
              type="button"
              data-layer-drag={chain.id}
              title="Перетащите слой вверх или вниз"
              aria-label={`Переместить слой ${chain.label}`}
              aria-roledescription="Перетаскиваемый слой"
              onPointerDown={(event) => beginReorder(event, chain.id)}
              onKeyDown={(event) => {
                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                event.preventDefault();
                const target = index + (event.key === "ArrowUp" ? -1 : 1);
                if (target < 0 || target >= chains.length) return;
                const next = chains.map((item) => item.id);
                [next[index], next[target]] = [next[target], next[index]];
                onReorder(next, chain.id);
              }}
              className="layers-drag-handle"
            ><Icon name="grip" size={13} /></button>
            <span className="min-w-0 truncate text-[12px] text-white/80" title={`${chain.label}. ${index + 1} из ${chains.length}, сверху вниз.`}>{chain.label}</span>
            {wide && <LayerFields chain={chain} onUpdate={onUpdate} />}
            <button type="button" data-layer-eye={chain.id} aria-label={chain.visible ? "Скрыть слой" : "Показать слой"} title={chain.visible ? "Скрыть слой" : "Показать слой"} onClick={(event) => { event.stopPropagation(); onUpdate(chain.id, { _layerVisible: !chain.visible }); }} className={`compact-icon-button ${!chain.visible ? "opacity-35" : ""}`}><Icon name={chain.visible ? "eye" : "eyeOff"} size={13} /></button>
            <button type="button" data-layer-delete={chain.id} aria-label="Удалить слой" title="Удалить слой" onClick={(event) => { event.stopPropagation(); onDelete(chain.id); }} className="compact-icon-button"><Icon name="trash" size={12} /></button>
            {!wide && <div className="col-[2/-1]"><LayerFields chain={chain} onUpdate={onUpdate} /></div>}
          </div>
        ))}
      </div>
      <div className="flex h-7 items-center justify-between border-t border-white/[0.06] px-3 text-[10px] text-white/35">
        <span>Верхний слой перед остальными</span>
        <span>Изменения видны в выводе</span>
      </div>
      <ResizeHandles
        testPrefix="layers-resize"
        onBegin={(dir, event) => beginPanelGesture(event, dir)}
        onMove={movePanelGesture}
        onEnd={endPanelGesture}
      />
      {drag && draggedChain && createPortal(
        <div data-layer-drag-ghost className="layers-drag-ghost" style={{ left: drag.left, top: drag.top, width: drag.width, height: drag.height }}>
          <Icon name="grip" size={14} /><span className="truncate">{draggedChain.label}</span><span className="ml-auto shrink-0 font-mono text-[11px] text-white/50">{draggedChain.blend} · {draggedChain.opacity}%</span>
        </div>, document.body,
      )}
    </div>
  );
}

function LayerFields({ chain, onUpdate }: { chain: LayerChain; onUpdate: (id: string, patch: Record<string, number | string | boolean>) => void }) {
  return (
    <div className="flex min-w-0 items-center gap-2" onClick={(event) => event.stopPropagation()}>
      <button type="button" data-layer-order-down={chain.id} title="Уменьшить порядок слоя" aria-label={`${chain.label}: уменьшить порядок слоя`} onClick={() => onUpdate(chain.id, { _layerOrder: Math.max(-1000, chain.order - 1) })} className="compact-icon-button">−</button>
      <LayerOrderInput chain={chain} onUpdate={onUpdate} />
      <button type="button" data-layer-order-up={chain.id} title="Увеличить порядок слоя" aria-label={`${chain.label}: увеличить порядок слоя`} onClick={() => onUpdate(chain.id, { _layerOrder: Math.min(1000, chain.order + 1) })} className="compact-icon-button">+</button>
      <input data-layer-opacity={chain.id} type="range" aria-label={`${chain.label}: непрозрачность слоя`} title="Непрозрачность слоя после настроек нод" min={0} max={100} value={chain.opacity} onChange={(event) => onUpdate(chain.id, { _layerOpacity: Number(event.target.value) })} className="h-1 w-12 min-w-5 flex-1 cursor-pointer accent-[#a3f0b0]" />
      <span className="w-8 shrink-0 text-right font-mono text-[11px] text-white/60">{chain.opacity}%</span>
      <select data-layer-blend={chain.id} aria-label={`${chain.label}: режим наложения`} title="Режим наложения слоя" value={chain.blend} onChange={(event) => onUpdate(chain.id, { _layerBlend: event.target.value })} className="h-6 w-[108px] shrink-0 rounded border border-white/10 bg-[#151817] pl-1.5 text-[12px] text-white/80 outline-none focus:border-[var(--accent)]/50">
        {LAYER_BLENDS.map((blend) => <option key={blend.value} value={blend.value}>{blend.value}</option>)}
      </select>
    </div>
  );
}

function LayerOrderInput({ chain, onUpdate }: { chain: LayerChain; onUpdate: (id: string, patch: Record<string, number | string | boolean>) => void }) {
  const [draft, setDraft] = useState(String(chain.order));
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(String(chain.order)); }, [chain.order]);
  return <input data-layer-order={chain.id} type="number" min={-1000} max={1000} step={1} aria-label={`${chain.label}: порядок слоя`} title="Порядок слоя: больше — выше" value={draft} onFocus={() => { editing.current = true; }} onChange={(event) => setDraft(event.target.value)} onBlur={() => {
    editing.current = false;
    const value = draft === "" || !Number.isFinite(Number(draft)) ? chain.order : Math.max(-1000, Math.min(1000, Math.round(Number(draft))));
    setDraft(String(value));
    if (value !== chain.order) onUpdate(chain.id, { _layerOrder: value });
  }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} className="h-6 w-14 shrink-0 rounded border border-white/10 bg-[#151817] px-1 text-[11px] text-white/80" />;
}
