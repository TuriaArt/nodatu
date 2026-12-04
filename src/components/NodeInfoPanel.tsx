import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { NODE_MAP } from "../lib/nodes";
import { usePanelPlacement, useViewportSize } from "../hooks/useFloatingPanel";
import type { GraphNode, Vec2 } from "../lib/types";
import { Icon } from "./Icons";

interface NodeInfoPanelProps {
  node: GraphNode;
  onClose: () => void;
  onOpenDocs: () => void;
}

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

export function NodeInfoPanel({ node, onClose, onOpenDocs }: NodeInfoPanelProps) {
  const def = NODE_MAP[node.type];
  const viewport = useViewportSize();
  const props = def?.props ?? [];
  const shortViewport = viewport.height < 420;
  const rowHeight = shortViewport ? 24 : 28;
  const maxColumns = Math.max(1, Math.min(shortViewport ? 4 : 3, Math.floor((viewport.width - 24) / (shortViewport ? 120 : 172))));
  const rowsPerColumn = Math.max(2, Math.floor(Math.min(196, viewport.height - 244) / rowHeight));
  const columns = Math.min(maxColumns, Math.max(props.length > 6 ? 2 : 1, Math.ceil(props.length / rowsPerColumn)));
  const width = Math.min(viewport.width - 24, columns === 1 ? 340 : columns * 248);
  const placement = usePanelPlacement({ x: -20, y: 120 }, width, viewport);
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

  if (!def) return null;

  return (
    <div
      ref={placement.ref}
      data-node-info
      className="glass-panel modal-in fixed z-[75] overflow-hidden rounded-xl"
      style={style}
    >
      <div
        data-node-info-drag
        onPointerDown={beginMove}
        onPointerMove={movePanel}
        onPointerUp={endMove}
        onPointerCancel={endMove}
        title="Перетащите, чтобы переместить справку"
        className={`flex touch-none select-none items-center justify-between border-b border-white/[0.1] bg-white/[0.05] px-3 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ height: shortViewport ? 32 : 36 }}
      >
        <span className="text-[13px] font-medium text-white/90">{def.label}</span>
        <button type="button" onClick={onClose} aria-label="Закрыть справку" className="grid h-6 w-6 place-items-center rounded text-white/50 transition hover:bg-white/10 hover:text-white">
          <Icon name="close" size={13} />
        </button>
      </div>
      <div className="px-3 py-2">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-white/70">
          <span>{FAMILY_RU[def.family] ?? def.family}</span>
          <span className="text-white/45">Выход: {TYPE_RU[def.outputs] ?? def.outputs}</span>
        </div>
        <p className="mb-2 text-[12px] text-white/65">{def.description}</p>
        <ul className="grid gap-x-5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }} aria-label="Свойства узла">
          {props.map((prop) => {
            const value = typeof prop.default === "boolean" ? (prop.default ? "Да" : "Нет") : String(prop.default);
            return (
              <li key={prop.name} className="flex min-w-0 items-center justify-between gap-2 border-t border-white/[0.055] text-[12px]" style={{ height: rowHeight }} title={`${prop.name}: ${TYPE_RU[prop.type] ?? prop.type}. ${prop.hidden ? "Задаётся связью" : `По умолчанию: ${value}${prop.unit ?? ""}`}`}>
                <span className="min-w-0 truncate font-mono text-[11px] text-white/80">{prop.name}</span>
                <span className="max-w-[42%] truncate font-mono text-[11px] text-white/45">{prop.hidden ? "связь" : value || "—"}{!prop.hidden && prop.unit}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-white/[0.08] bg-black/20 px-3" style={{ height: shortViewport ? 32 : 40 }}>
        <button
          type="button"
          onClick={onClose}
          className="flex h-6 items-center rounded-md border border-white/[0.12] bg-white/[0.03] px-2 text-[12px] text-white/65 transition hover:bg-white/[0.07] hover:text-white"
        >
          Закрыть
        </button>
        <button
          type="button"
          onClick={onOpenDocs}
          className="flex h-6 items-center gap-1.5 rounded-md border border-[var(--accent)]/30 bg-[var(--accent)]/[0.06] px-2 text-[12px] text-[#cdf7d5] transition hover:bg-[var(--accent)]/[0.12]"
        >
          <Icon name="book" size={12} />
          Читать в документации
        </button>
      </div>
    </div>
  );
}
