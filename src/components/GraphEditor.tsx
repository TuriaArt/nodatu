import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { NODE_MAP, adjacentConnectionProperty, compatibleProps } from "../lib/nodes";
import { bindNodePreview } from "../lib/liveInspection";
import { wireInsertionOptions } from "../lib/wireInsertion";
import type { Connection, Graph, GraphNode, Vec2, ViewState } from "../lib/types";
import { Icon } from "./Icons";

export interface PendingLink {
  from: string;
  point: Vec2;
  direction?: "modify" | "output";
}

interface GraphEditorProps {
  graph: Graph;
  view: ViewState;
  onViewChange: (view: ViewState) => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  /** Canvas background from interface settings. */
  editorBackground?: import("../lib/prefs").EditorBackground;
  /** Data URL for the custom image background. */
  editorBgImage?: string | null;
  onMoveNodes: (ids: string[], dx: number, dy: number) => void;
  onAddConnection: (from: string, to: string, property?: string) => void;
  onSetConnectionProperty: (id: string, property: string) => void;
  onDisconnect: (id: string) => void;
  onInsertWireNode: (id: string, type: string) => void;
  onOpenProperties: (id: string) => void;
  onToggleBypass: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onDuplicate: (id: string) => void;
  onOpenLibraryAt: (world: Vec2) => void;
  onRequestLibrary: (fromId: string, point: Vec2) => void;
  pendingLink: PendingLink | null;
  onPendingLinkChange: (pending: PendingLink | null) => void;
  snap: boolean;
  selectionLabel?: string | null;
  onToast: (message: string) => void;
}

interface WireGeometry {
  path: string;
  midpoint: Vec2;
  labelAnchor?: Vec2;
}

/** Every compact node is the same size; expanded cards show icon + label. */
const NODE_COMPACT = 56;
const NODE_EXPANDED = { w: 128, h: 56 };

export function nodeBox(node: GraphNode): { w: number; h: number } {
  return node.expanded ? { ...NODE_EXPANDED } : { w: NODE_COMPACT, h: NODE_COMPACT };
}

const PROP_RU: Record<string, string> = {
  x: "X", y: "Y", z: "Z", radius: "радиус", side: "сторона", rot: "поворот", rotX: "поворот X", rotY: "поворот Y", rotZ: "поворот Z",
  color: "цвет", hue: "оттенок", saturation: "насыщенность", luminosity: "яркость", opacity: "прозрачность",
  scale: "масштаб", gain: "усиление", decay: "затухание", blur: "размытие", intensity: "интенсивность",
  threshold: "порог", amount: "величина", frequency: "частота", amplitude: "амплитуда", offset: "смещение",
  phase: "фаза", increment: "шаг", speed: "скорость", count: "количество", columns: "столбцы", rows: "строки",
  spacing: "интервал", size: "размер", detail: "детализация", width: "ширина", height: "высота", length: "длина",
  origin: "начало", instance: "инстансы", input: "вход", strokeWidth: "толщина", zindex: "порядок", value: "значение",
  min: "минимум", max: "максимум", sides: "стороны", corner: "скругление", fade: "затухание", zoom: "зум",
  segments: "сегменты", pixels: "пиксели", fov: "обзор", smooth: "сглаживание", strength: "сила", angle: "угол",
  falloff: "спад", mode: "режим", blendMode: "смешивание", front: "спереди", useScene: "вся сцена", sample: "выборка",
  backfaceCulling: "скрытие граней", outline: "контур", bounciness: "упругость", wrap: "замыкание", cc: "CC",
  channel: "канал", floor: "пол", minFrequency: "мин. частота", maxFrequency: "макс. частота", variance: "разброс",
};

export function nodeSize(_node: GraphNode) {
  return NODE_COMPACT;
}

export function getWireGeometry(from: GraphNode, to: GraphNode, offset?: Map<string, Vec2>, lane?: { index: number; count: number; reverse: boolean }): WireGeometry {
  const fromOffset = offset?.get(from.id) ?? { x: 0, y: 0 };
  const toOffset = offset?.get(to.id) ?? { x: 0, y: 0 };
  const ax = from.x + fromOffset.x;
  const ay = from.y + fromOffset.y;
  const bx = to.x + toOffset.x;
  const by = to.y + toOffset.y;
  const aBox = nodeBox(from);
  const bBox = nodeBox(to);
  const dx = bx - ax;
  const dy = by - ay;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const as = (horizontal ? aBox.w : aBox.h) / 2 + 1;
  const bs = (horizontal ? bBox.w : bBox.h) / 2 + 5;

  let start: Vec2;
  let end: Vec2;
  let c1: Vec2;
  let c2: Vec2;

  if (horizontal) {
    const dir = dx >= 0 ? 1 : -1;
    start = { x: ax + as * dir, y: ay };
    end = { x: bx - bs * dir, y: by };
    const bend = Math.max(46, Math.abs(end.x - start.x) * 0.44);
    c1 = { x: start.x + bend * dir, y: start.y };
    c2 = { x: end.x - bend * dir, y: end.y };
  } else {
    const dir = dy >= 0 ? 1 : -1;
    start = { x: ax, y: ay + as * dir };
    end = { x: bx, y: by - bs * dir };
    const bend = Math.max(46, Math.abs(end.y - start.y) * 0.44);
    c1 = { x: start.x, y: start.y + bend * dir };
    c2 = { x: end.x, y: end.y - bend * dir };
  }

  if (lane && lane.count > 1) {
    // Parallel curves share a canonical direction even for opposite-flow wires.
    // Their perpendicular displacement has the same ordering at every t.
    const gap = 32;
    const displacement = (lane.index - (lane.count - 1) / 2) * gap;
    const maxDisplacement = (lane.count - 1) * gap / 2;
    const halfEdge = Math.max(1, Math.min(horizontal ? aBox.h : aBox.w, horizontal ? bBox.h : bBox.w) / 2 - 8);
    const endFactor = Math.min(1, halfEdge / maxDisplacement);
    const controlFactor = (1 - endFactor / 4) / 0.75;
    const shift = (point: Vec2, factor: number): Vec2 => horizontal
      ? { x: point.x, y: point.y + displacement * factor }
      : { x: point.x + displacement * factor, y: point.y };
    // A monotonic main axis makes the ordered curves unable to cross.
    const distance = horizontal ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y);
    const dir = horizontal ? Math.sign(end.x - start.x) : Math.sign(end.y - start.y);
    if (horizontal) { c1.x = start.x + dir * distance * 0.44; c2.x = end.x - dir * distance * 0.44; }
    else { c1.y = start.y + dir * distance * 0.44; c2.y = end.y - dir * distance * 0.44; }
    start = shift(start, endFactor); end = shift(end, endFactor);
    c1 = shift(c1, controlFactor); c2 = shift(c2, controlFactor);
  }

  const pointAt = (t: number): Vec2 => {
    const u = 1 - t;
    return { x: u ** 3 * start.x + 3 * u ** 2 * t * c1.x + 3 * u * t ** 2 * c2.x + t ** 3 * end.x,
      y: u ** 3 * start.y + 3 * u ** 2 * t * c1.y + 3 * u * t ** 2 * c2.y + t ** 3 * end.y };
  };
  let midpoint = pointAt(0.5);
  let labelAnchor: Vec2 | undefined;
  if (lane && lane.count > 1 && !horizontal) {
    // Vertical wires are separated horizontally, so place the labels on
    // different rows along their curves, avoiding overlap of long captions.
    const targetY = midpoint.y + (lane.index - (lane.count - 1) / 2) * 32;
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
      const t = (lo + hi) / 2;
      if ((pointAt(t).y < targetY) === (end.y >= start.y)) lo = t; else hi = t;
    }
    const onCurve = pointAt((lo + hi) / 2);
    // If the nodes are too close to fit every row on the curve, retain
    // the spaced label and draw a short leader back to the actual curve.
    if (targetY < Math.min(start.y, end.y) || targetY > Math.max(start.y, end.y)) {
      labelAnchor = onCurve;
      midpoint = { x: onCurve.x, y: targetY };
    } else midpoint = onCurve;
  }
  const [a, b, c, d] = lane?.reverse ? [end, c2, c1, start] : [start, c1, c2, end];
  const path = `M ${a.x} ${a.y} C ${b.x} ${b.y}, ${c.x} ${c.y}, ${d.x} ${d.y}`;
  return labelAnchor ? { path, midpoint, labelAnchor } : { path, midpoint };
}

/** Group by unordered node pair so reverse-flow wires use the same lane ordering. */
export function getWireGeometries(connections: Connection[], nodes: Map<string, GraphNode>, offset?: Map<string, Vec2>): Map<string, WireGeometry> {
  const groups = new Map<string, Connection[]>();
  for (const connection of connections) {
    const key = JSON.stringify([connection.from, connection.to].sort());
    const group = groups.get(key) ?? [];
    group.push(connection); groups.set(key, group);
  }
  const result = new Map<string, WireGeometry>();
  for (const group of groups.values()) {
    group.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    group.forEach((connection, index) => {
      const from = nodes.get(connection.from), to = nodes.get(connection.to);
      if (!from || !to) return;
      if (group.length === 1) { result.set(connection.id, getWireGeometry(from, to, offset)); return; }
      const reverse = from.id > to.id;
      result.set(connection.id, getWireGeometry(reverse ? to : from, reverse ? from : to, offset, { index, count: group.length, reverse }));
    });
  }
  return result;
}

function AudioThumb() {
  return <Icon name="audio" size={18} className="text-white/75" />;
}

function NodePreview({ node }: { node: GraphNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => ref.current ? bindNodePreview(node.id, ref.current) : undefined, [node.id]);
  return <canvas ref={ref} data-node-preview={node.id} width={128} height={56} className="h-full w-full" aria-label={`Превью ${NODE_MAP[node.type]?.label ?? node.type}`} />;
}

function NoiseThumb() {
  const dots = useMemo(
    () => Array.from({ length: 12 }, (_, i) => ({ d: 0.7 + (i % 5) * 0.31, delay: (i % 7) * 0.17 })),
    [],
  );
  return (
    <div className="grid grid-cols-4 gap-[2.5px] px-0.5" aria-hidden="true">
      {dots.map((dot, i) => (
        <span
          key={i}
          className="node-noise-dot"
          style={{ animationDuration: `${dot.d}s`, animationDelay: `${dot.delay}s` }}
        />
      ))}
    </div>
  );
}

function WaveThumb() {
  return (
    <svg viewBox="0 0 44 14" className="h-6 w-10 overflow-visible" aria-hidden="true">
      <path
        className="node-wave-line"
        d="M-2 7c3-6.5 6-6.5 9 0s6 6.5 9 0 6-6.5 9 0 6 6.5 9 0 6-6.5 9 0"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CounterThumb() {
  return <Icon name="counter" size={18} className="text-white/75" />;
}

function NodeGlyph({ node, large = false }: { node: GraphNode; large?: boolean }) {
  const def = NODE_MAP[node.type];
  const icon = node.icon ?? def?.icon ?? "circle";
  const fill = node.fill ?? def?.accent ?? "none";

  if (icon === "dot") {
    const hslDot =
      node.type === "Color"
        ? `hsl(${Number(node.props.hue) || 0} ${Number(node.props.saturation) || 80}% ${Number(node.props.luminosity) || 60}%)`
        : null;
    const dotColor =
      hslDot ??
      (fill === "green"
        ? "#8df5a3"
        : fill === "orange"
          ? "#3b8dff"
          : fill === "purple"
            ? "#b04dff"
            : fill === "grey"
              ? "#b9c1bd"
              : "#e8ece9");
    return (
      <span
        className="block rounded-full"
        style={{
          width: large ? 13 : 12,
          height: large ? 13 : 12,
          background: dotColor,
          boxShadow: fill === "green" ? "0 0 12px rgba(141,245,163,.65)" : "0 0 12px rgba(70,140,255,.4)",
        }}
      />
    );
  }

  // Live thumbnails keep dynamic nodes alive, like the reference editor.
  if (!large) {
    if (node.type === "Audio") return <AudioThumb />;
    if (node.type === "Noise" || node.type === "Signal") return node.type === "Noise" ? <NoiseThumb /> : <WaveThumb />;
    if (node.type === "Counter") return <CounterThumb />;
    if (node.type === "Wave") return <WaveThumb />;
  }

  return <Icon name={icon} size={large ? 16 : 19} strokeWidth={1.3} className="text-white/85" />;
}

function NodeBody({ node, selected, hovered }: { node: GraphNode; selected: boolean; hovered: boolean }) {
  const base = "absolute inset-0 bg-[#0c0e0d] transition-[border-color,box-shadow] duration-150";
  const borderColor = selected ? "rgba(236,240,238,0.96)" : hovered ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.32)";
  const commonStyle = {
    borderColor,
    boxShadow: selected
      ? "0 0 0 1px rgba(0,0,0,.8), 0 0 0 4px rgba(236,240,238,.1), 0 0 30px rgba(163,240,176,.14), inset 0 1px 0 rgba(255,255,255,.08)"
      : "0 0 0 1px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.06), 0 10px 24px -14px rgba(0,0,0,.95)",
  } as const;

  if (node.expanded || node.shape === "rounded") {
    return <div className={`${base} rounded-[16px] border`} style={commonStyle} />;
  }
  if (node.shape === "circle") {
    return <div className={`${base} rounded-full border`} style={commonStyle} />;
  }
  const points =
    node.shape === "hex" ? "50,3 93,26 93,74 50,97 7,74 7,26" : node.shape === "triangle" ? "50,5 95,92 5,92" : "50,3 97,50 50,97 3,50";
  return (
    <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" aria-hidden="true">
      <polygon
        points={points}
        fill="#0c0e0d"
        stroke={borderColor}
        strokeWidth={1.6}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        style={selected ? { filter: "drop-shadow(0 0 6px rgba(200,240,210,.35))" } : undefined}
      />
    </svg>
  );
}

interface CardProps {
  node: GraphNode;
  selected: boolean;
  linkFrom: GraphNode | null;
  isTarget: boolean;
  onPointerDown: (event: ReactPointerEvent, node: GraphNode) => void;
  onOpenProperties: (id: string) => void;
  onDuplicate: (id: string) => void;
  onToggleBypass: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onNodeContext: (node: GraphNode, event: ReactMouseEvent) => void;
  onStartLink: (event: ReactPointerEvent, node: GraphNode) => void;
  onRequestLibrary: (node: GraphNode, point: Vec2) => void;
  onHoverNode: (id: string | null) => void;
}

export function GraphNodeCard({
  node,
  selected,
  linkFrom,
  isTarget,
  onPointerDown,
  onOpenProperties,
  onDuplicate,
  onToggleBypass,
  onToggleExpand,
  onNodeContext,
  onStartLink,
  onRequestLibrary,
  onHoverNode,
}: CardProps) {
  const [hot, setHot] = useState(false);
  const box = nodeBox(node);
  const def = NODE_MAP[node.type];
  const dimmed = Boolean(linkFrom && linkFrom.id !== node.id && !compatibleProps(linkFrom.type, node.type).length);
  const canLink = def?.outputs !== undefined;
  const showTools = hot || selected;
  const expanded = Boolean(node.expanded);

  return (
    <div
      data-node-id={node.id}
      className={`node-shell group/node absolute select-none ${selected ? "selected" : ""}`}
      style={{
        left: node.x - box.w / 2,
        top: node.y - box.h / 2,
        width: box.w,
        height: box.h,
        opacity: node.bypassed ? 0.45 : dimmed ? 0.32 : 1,
        transition: "opacity 120ms ease",
        zIndex: selected ? 8 : 4,
      }}
      onPointerDown={(event) => onPointerDown(event, node)}
      onPointerEnter={() => {
        setHot(true);
        onHoverNode(node.id);
      }}
      onPointerLeave={() => {
        setHot(false);
        onHoverNode(null);
      }}
      onContextMenu={(event) => onNodeContext(node, event)}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onToggleExpand(node.id);
      }}
    >
      {isTarget && (
        <span className="pointer-events-none absolute -inset-2.5 rounded-full border border-[var(--accent)]/90 bg-[var(--accent)]/5 shadow-[0_0_26px_rgba(163,240,176,.3)]" />
      )}
      <NodeBody node={node} selected={selected} hovered={hot} />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        {expanded ? (
          <NodePreview node={node} />
        ) : hot ? (
          <span className="max-w-[104px] truncate px-1 text-center text-[12px] font-medium text-white/90">
            {def?.label ?? node.type}
          </span>
        ) : (
          <NodeGlyph node={node} />
        )}
      </div>

      {node.bypassed && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-black/30" />
          <span className="text-[20px] leading-none text-white/80">ø</span>
        </span>
      )}

      {canLink && (
        <>
          {/* зелёные «ушки» на выходной грани */}
          <span
            className={`pointer-events-none absolute -right-[7px] top-1/2 z-10 h-[13px] w-[9px] -translate-y-1/2 rounded-full border border-[#070a08] bg-[#a3f0b0] transition-all ${
              hot ? "scale-110 shadow-[0_0_12px_rgba(163,240,176,.8)]" : "opacity-80"
            }`}
          />
          <span
            className={`pointer-events-none absolute -bottom-[7px] left-[32%] z-10 h-[9px] w-[13px] rounded-full border border-[#070a08] bg-[#a3f0b0] transition-all ${
              hot ? "scale-110 shadow-[0_0_12px_rgba(163,240,176,.8)]" : "opacity-80"
            }`}
          />
          <div
            data-node-edge="right"
            title="Потяните от края, чтобы создать связь"
            onPointerEnter={() => setHot(true)}
            onPointerLeave={() => setHot(false)}
            onPointerDown={(event) => onStartLink(event, node)}
            className="absolute right-0 top-[16%] z-10 h-[68%] w-[12px] cursor-crosshair"
          />
          <div
            data-node-edge="bottom"
            title="Потяните от края, чтобы создать связь"
            onPointerEnter={() => setHot(true)}
            onPointerLeave={() => setHot(false)}
            onPointerDown={(event) => onStartLink(event, node)}
            className="absolute bottom-0 left-[18%] z-10 h-[12px] w-[64%] cursor-crosshair"
          />
          <button
            type="button"
            data-add-node
            aria-label={`Добавить узел после ${def?.label ?? node.type}`}
            title="Добавить совместимый узел"
            onPointerDown={(event) => {
              event.stopPropagation();
              event.preventDefault();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onRequestLibrary(node, { x: node.x + box.w / 2 + 150, y: node.y - box.h / 2 - 20 });
            }}
            className={`absolute -right-3 top-[calc(50%+12px)] z-20 grid h-5 w-5 place-items-center rounded-full border border-[var(--accent)]/80 bg-[#101512] text-[var(--accent)] shadow-[0_0_10px_rgba(163,240,176,.22)] transition-opacity hover:bg-[var(--accent)] hover:text-[#0b0d0c] ${
              showTools ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <Icon name="plus" size={11} strokeWidth={2} />
          </button>
        </>
      )}

      {/* Быстрые действия выделенного узла. */}
      {showTools && (
        <div
          data-node-tools
          className="absolute -top-10 right-0 z-20 flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#141716]/95 p-0.5 shadow-lg backdrop-blur"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Информация об узле"
            title="Свойства и справка"
            onClick={(event) => {
              event.stopPropagation();
              onOpenProperties(node.id);
            }}
            className="grid h-6 w-6 place-items-center rounded-md font-serif text-[15px] leading-none text-white/75 transition hover:bg-white/[0.08] hover:text-white"
          >
            i
          </button>
          <button
            type="button"
            aria-label={node.bypassed ? "Включить узел" : "Отключить узел (байпас)"}
            title={node.bypassed ? "Включить узел" : "Байпас"}
            onClick={(event) => {
              event.stopPropagation();
              onToggleBypass(node.id);
            }}
            className={`grid h-6 w-6 place-items-center rounded-md text-[16px] leading-none transition hover:bg-white/[0.08] ${
              node.bypassed ? "text-[#ffce87]" : "text-white/75 hover:text-white"
            }`}
          >
            <Icon name={node.bypassed ? "eyeOff" : "eye"} size={14} />
          </button>
          <button type="button" aria-label="Дублировать узел" title="Дублировать" className="grid h-6 w-6 place-items-center rounded-md text-white/75 hover:bg-white/[0.08]" onClick={(event) => { event.stopPropagation(); onDuplicate(node.id); }}><Icon name="copy" size={13} /></button>
        </div>
      )}

      <span className="pointer-events-none absolute left-1/2 top-[calc(100%+12px)] z-20 -translate-x-1/2 whitespace-nowrap rounded border border-white/10 bg-[#101313]/95 px-1.5 py-0.5 text-[12px] font-medium tracking-[0.01em] text-white/80 opacity-0 transition group-hover/node:opacity-100">
        {def?.label ?? node.type}
      </span>
    </div>
  );
}

export function GraphEditor({
  graph,
  view,
  onViewChange,
  selectedIds,
  onSelect,
  onMoveNodes,
  onAddConnection,
  onSetConnectionProperty,
  onDisconnect,
  onInsertWireNode,
  onOpenProperties,
  onToggleBypass,
  onToggleExpand,
  onDuplicate,
  onOpenLibraryAt,
  onRequestLibrary,
  pendingLink,
  onPendingLinkChange,
  snap,
  selectionLabel = null,
  editorBackground = "dots",
  editorBgImage = null,
  onToast,
}: GraphEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const lastPointer = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cancelLink = useRef<() => void>(() => undefined);
  const spaceDown = useRef(false);

  const [dragOffset, setDragOffset] = useState<{ ids: string[]; dx: number; dy: number } | null>(null);
  const [link, setLink] = useState<{ from: string; cursor: Vec2; hovered: string | null } | null>(null);
  const [wireMenu, setWireMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hoverWire, setHoverWire] = useState<{ id: string; x: number; y: number } | null>(null);
  const [insertionMenu, setInsertionMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  // Anchor the panel just below the pointer. Keep it inside the canvas,
  // but allow transitions between the wire, its label, and its own controls.
  const hoverConnection = (id: string, event: ReactPointerEvent) => {
    if (event.pointerType === "touch") { setHoverWire(null); return; }
    if (event.buttons || insertionMenu || link || pendingLink) return;
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 66, height = 38;
    setHoverWire({ id,
      x: Math.max(0, Math.min(rect.width - width, event.clientX - rect.left - width / 2)),
      y: Math.max(0, Math.min(rect.height - height, event.clientY - rect.top + 1)),
    });
  };
  const leaveConnection = (id: string, event: ReactPointerEvent) => {
    const target = event.relatedTarget;
    if (target instanceof Element && (target.closest(`[data-wire-actions]`)?.getAttribute("data-wire-actions") === id
      || target.closest(`[data-wire-label]`)?.getAttribute("data-wire-label") === id
      || target.closest(`[data-wire-id]`)?.getAttribute("data-wire-id") === id)) return;
    setHoverWire(null);
  };
  const moveWireActions = (event: ReactPointerEvent) => {
    if (!hoverWire) return;
    // The panel may overlap the wire. Track the wire underneath so it follows
    // pointer movement while remaining reachable for a click.
    for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (element.closest("[data-wire-actions]")) continue;
      const id = element.classList.contains("wire-hit")
        ? element.closest("[data-wire-id]")?.getAttribute("data-wire-id")
        : element.closest("[data-wire-label]")?.getAttribute("data-wire-label");
      if (id) { hoverConnection(id, event); break; }
    }
  };
  const [targetMenu, setTargetMenu] = useState<{ from: string; to: string; x: number; y: number } | null>(null);
  const [marquee, setMarquee] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [panReady, setPanReady] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code === "Space" && !(event.target as HTMLElement)?.closest("input, textarea, select")) {
        spaceDown.current = true;
        if (event.type === "keydown") setPanReady(true);
        if (event.type === "keydown") event.preventDefault();
      }
      if (event.key === "Escape") {
        setTargetMenu(null);
        setWireMenu(null);
        setInsertionMenu(null);
        setHoverWire(null);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        spaceDown.current = false;
        setPanReady(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = root.getBoundingClientRect();
      const current = viewRef.current;
      const factor = Math.exp(-event.deltaY * 0.0012);
      const scale = Math.max(0.32, Math.min(1.9, current.scale * factor));
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const worldX = (px - current.x) / current.scale;
      const worldY = (py - current.y) / current.scale;
      onViewChange({ scale, x: px - worldX * scale, y: py - worldY * scale });
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [onViewChange]);

  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);
  const offsetMap = useMemo(() => {
    if (!dragOffset) return new Map<string, Vec2>();
    return new Map(dragOffset.ids.map((id) => [id, { x: dragOffset.dx, y: dragOffset.dy }]));
  }, [dragOffset]);

  const wireGeometries = useMemo(() => getWireGeometries(graph.connections, nodeById, offsetMap), [graph.connections, nodeById, offsetMap]);

  const toWorld = (clientX: number, clientY: number): Vec2 => {
    const root = rootRef.current;
    const rect = root?.getBoundingClientRect();
    const current = viewRef.current;
    return {
      x: (clientX - (rect?.left ?? 0) - current.x) / current.scale,
      y: (clientY - (rect?.top ?? 0) - current.y) / current.scale,
    };
  };

  const compatibleTarget = (fromId: string, targetId: string | null): string | null => {
    if (!targetId || targetId === fromId) return null;
    const from = nodeById.get(fromId);
    const to = nodeById.get(targetId);
    if (!from || !to) return null;
    return compatibleProps(from.type, to.type).length ? targetId : null;
  };

  const startMarquee = (event: ReactPointerEvent, additive: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    event.preventDefault();
    const rect = root.getBoundingClientRect();
    const start = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setMarquee({ start, current: start });
    if (!additive) onSelect([]);
    const onMove = (moveEvent: PointerEvent) => {
      setMarquee({ start, current: { x: moveEvent.clientX - rect.left, y: moveEvent.clientY - rect.top } });
    };
    const onUp = (upEvent: PointerEvent) => {
      const end = { x: upEvent.clientX - rect.left, y: upEvent.clientY - rect.top };
      const minX = Math.min(start.x, end.x);
      const maxX = Math.max(start.x, end.x);
      const minY = Math.min(start.y, end.y);
      const maxY = Math.max(start.y, end.y);
      const current = viewRef.current;
      const hits = graph.nodes
          .filter((node) => {
            const box = nodeBox(node);
            const halfW = (box.w * current.scale) / 2;
            const halfH = (box.h * current.scale) / 2;
            const sx = node.x * current.scale + current.x;
            const sy = node.y * current.scale + current.y;
            return sx + halfW >= minX && sx - halfW <= maxX && sy + halfH >= minY && sy - halfH <= maxY;
          })
        .map((node) => node.id);
      onSelect(additive ? [...new Set([...selectedIds, ...hits])] : hits);
      setMarquee(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const beginNodeDrag = (event: ReactPointerEvent, node: GraphNode) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-node-edge], [data-node-tools], [data-add-node]")) return;
    event.stopPropagation();
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setWireMenu(null);
    setTargetMenu(null);

    if (pendingLink?.direction === "modify") onPendingLinkChange(null);
    if (pendingLink && pendingLink.direction !== "modify") {
      if (compatibleTarget(pendingLink.from, node.id)) {
        onAddConnection(pendingLink.from, node.id);
        onPendingLinkChange(null);
      } else {
        onPendingLinkChange(null);
        onToast("Этот узел не принимает данный тип данных");
      }
      return;
    }

    const additive = event.shiftKey;
    let ids: string[];
    if (additive) {
      ids = selectedIds.includes(node.id) ? selectedIds.filter((id) => id !== node.id) : [...selectedIds, node.id];
      onSelect(ids);
      if (!ids.includes(node.id)) return;
    } else {
      ids = selectedIds.includes(node.id) ? selectedIds : [node.id];
      onSelect(ids);
    }
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;
    setDragOffset({ ids, dx: 0, dy: 0 });
    lastPointer.current = { x: startX, y: startY };
    const onMove = (moveEvent: PointerEvent) => {
      const screenDx = moveEvent.clientX - startX;
      const screenDy = moveEvent.clientY - startY;
      if (Math.abs(screenDx) + Math.abs(screenDy) > 2) moved = true;
      lastPointer.current = { x: moveEvent.clientX, y: moveEvent.clientY };
      const scale = viewRef.current.scale;
      setDragOffset({ ids, dx: screenDx / scale, dy: screenDy / scale });
    };
    const onUp = (upEvent: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      setDragOffset(null);
      lastPointer.current = { x: upEvent.clientX, y: upEvent.clientY };
      if (!moved) return;
      const scale = viewRef.current.scale;
      let worldDx = (lastPointer.current.x - startX) / scale;
      let worldDy = (lastPointer.current.y - startY) / scale;
      if (snap) {
        const grid = 13;
        worldDx = Math.round(worldDx / grid) * grid;
        worldDy = Math.round(worldDy / grid) * grid;
      }
      if (worldDx || worldDy) onMoveNodes(ids, worldDx, worldDy);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  const beginLink = (event: ReactPointerEvent, node: GraphNode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setWireMenu(null);
    setTargetMenu(null);
    cancelLink.current();
    const origin = toWorld(event.clientX, event.clientY);
    setLink({ from: node.id, cursor: origin, hovered: null });

    const findTarget = (clientX: number, clientY: number): string | null => {
      const el = document.elementFromPoint(clientX, clientY);
      const target = el?.closest("[data-node-id]") as HTMLElement | null;
      return compatibleTarget(node.id, target?.dataset.nodeId ?? null);
    };
    const onMove = (moveEvent: PointerEvent) => {
      const cursor = toWorld(moveEvent.clientX, moveEvent.clientY);
      setLink({ from: node.id, cursor, hovered: findTarget(moveEvent.clientX, moveEvent.clientY) });
    };
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      cleanup();
    };
    const onUp = (upEvent: PointerEvent) => {
      const hovered = findTarget(upEvent.clientX, upEvent.clientY);
      const point = toWorld(upEvent.clientX, upEvent.clientY);
      cleanup();
      if (hovered) {
        onAddConnection(node.id, hovered);
      } else {
        onPendingLinkChange({ from: node.id, point });
        onToast("Связь ожидает: выберите совместимый узел или Esc");
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("contextmenu", onContext);
      cancelLink.current = () => undefined;
      setLink(null);
    };
    cancelLink.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("contextmenu", onContext);
  };

  const beginCanvasPointer = (event: ReactPointerEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-node-id], [data-wire-menu], [data-wire-actions], [data-wire-insert-menu], [data-target-menu], [data-node-menu]")) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setWireMenu(null);
    setInsertionMenu(null);
    setHoverWire(null);
    setTargetMenu(null);
    cancelLink.current();

    const isMiddle = event.button === 1;
    const isPan = isMiddle || (event.button === 0 && spaceDown.current);
    const root = rootRef.current;
    if (!root) return;

    if (pendingLink && !isPan) {
      onPendingLinkChange(null);
      return;
    }

    if (isPan) {
      event.preventDefault();
      const startX = event.clientX;
      const startY = event.clientY;
      const origin = { ...view };
      const onMove = (moveEvent: PointerEvent) => {
        onViewChange({ ...origin, x: origin.x + moveEvent.clientX - startX, y: origin.y + moveEvent.clientY - startY });
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      return;
    }

    if (event.button !== 0) return;
    startMarquee(event, event.shiftKey);
  };

  const openEmptyMenu = (event: ReactMouseEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-node-id], [data-wire-menu], [data-wire-actions], [data-wire-insert-menu], [data-target-menu], [data-node-menu]")) return;
    event.preventDefault();
    onOpenLibraryAt(toWorld(event.clientX, event.clientY));
  };

  const onNodeContext = (node: GraphNode, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const fromId = link?.from ?? (pendingLink?.direction !== "modify" ? pendingLink?.from : undefined);
    if (fromId && fromId !== node.id && compatibleTarget(fromId, node.id)) {
      cancelLink.current();
      setTargetMenu({ from: fromId, to: node.id, x: event.clientX - rect.left, y: event.clientY - rect.top });
      return;
    }
    setWireMenu(null);
    setTargetMenu(null);
    onOpenProperties(node.id);
  };

  const fitView = () => {
    const root = rootRef.current;
    if (!root || !graph.nodes.length) return;
    const xs = graph.nodes.map((node) => node.x);
    const ys = graph.nodes.map((node) => node.y);
    const minX = Math.min(...xs) - 90;
    const maxX = Math.max(...xs) + 90;
    const minY = Math.min(...ys) - 90;
    const maxY = Math.max(...ys) + 90;
    const width = root.clientWidth;
    const height = root.clientHeight;
    const scale = Math.max(0.4, Math.min(1.15, Math.min((width - 120) / (maxX - minX), (height - 180) / (maxY - minY))));
    onViewChange({
      scale,
      x: (width - (maxX - minX) * scale) / 2 - minX * scale,
      y: (height - (maxY - minY) * scale) / 2 - minY * scale,
    });
  };

  const zoomBy = (factor: number) => {
    const root = rootRef.current;
    if (!root) return;
    const cx = root.clientWidth / 2;
    const cy = root.clientHeight / 2;
    const scale = Math.max(0.32, Math.min(1.9, view.scale * factor));
    const worldX = (cx - view.x) / view.scale;
    const worldY = (cy - view.y) / view.scale;
    onViewChange({ scale, x: cx - worldX * scale, y: cy - worldY * scale });
  };

  const linkingNode = link ? nodeById.get(link.from) ?? null : null;
  const pendingNode = pendingLink && pendingLink.direction !== "modify" ? nodeById.get(pendingLink.from) ?? null : null;
  const activeFrom = linkingNode ?? pendingNode;
  const hoveredTarget = linkingNode ? link?.hovered ?? null : pendingNode ? compatibleTarget(pendingNode.id, hoverId) : null;

  const wireMenuConnection = wireMenu ? graph.connections.find((c) => c.id === wireMenu.id) : null;
  const wireMenuProps = wireMenuConnection
    ? compatibleProps(nodeById.get(wireMenuConnection.from)?.type ?? "", nodeById.get(wireMenuConnection.to)?.type ?? "")
    : [];
  const targetMenuProps = targetMenu
    ? compatibleProps(nodeById.get(targetMenu.from)?.type ?? "", nodeById.get(targetMenu.to)?.type ?? "")
    : [];

  const selectionNodes = graph.nodes
    .filter((node) => selectedIds.includes(node.id))
    .map((node) => ({ ...node, x: node.x + (offsetMap.get(node.id)?.x ?? 0), y: node.y + (offsetMap.get(node.id)?.y ?? 0) }));
  const showGroupBox = selectionNodes.length >= 2 || (Boolean(selectionLabel) && selectionNodes.length >= 1);
  const selectionBox = showGroupBox
    ? (() => {
        const pad = 28;
        const left = Math.min(...selectionNodes.map((node) => node.x - nodeBox(node).w / 2)) - pad;
        const right = Math.max(...selectionNodes.map((node) => node.x + nodeBox(node).w / 2)) + pad;
        const top = Math.min(...selectionNodes.map((node) => node.y - nodeBox(node).h / 2)) - pad;
        const bottom = Math.max(...selectionNodes.map((node) => node.y + nodeBox(node).h / 2)) + pad;
        return { left, top, width: right - left, height: bottom - top };
      })()
    : null;

  const tempWirePath = (from: GraphNode, to: Vec2) =>
    getWireGeometry(from, { ...from, id: "__pending__", x: to.x, y: to.y, size: 0 }).path;
  const dragWire = linkingNode && link ? tempWirePath(linkingNode, link.cursor) : null;
  const pendingWire = pendingNode && pendingLink ? tempWirePath(pendingNode, pendingLink.point) : null;

  return (
    <div
      ref={rootRef}
      className="absolute inset-0 overflow-hidden bg-[#080a09] text-white"
      onPointerDown={beginCanvasPointer}
      onContextMenu={openEmptyMenu}
      style={{ touchAction: "none", cursor: panReady ? "grab" : undefined }}
    >
      {editorBackground !== "image" && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[6000px] w-[6000px] origin-top-left opacity-90"
          style={{ transform: `translate(calc(-50% + ${view.x}px), calc(-50% + ${view.y}px)) scale(${view.scale})` }}
        >
          <div
            className="absolute inset-0"
            style={
              editorBackground === "grid"
                ? {
                    backgroundImage:
                      "linear-gradient(rgba(255,255,255,0.13) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.13) 1px, transparent 1px)",
                    backgroundSize: "26px 26px",
                    backgroundPosition: "13px 13px",
                  }
                : {
                    backgroundImage: "radial-gradient(circle, rgba(255,255,255,0.17) 1.15px, transparent 1.15px)",
                    backgroundSize: "26px 26px",
                    backgroundPosition: "13px 13px",
                  }
            }
          />
          {editorBackground === "animated" && (
            <div className="absolute inset-0 overflow-hidden">
              <span className="editor-orb editor-orb-a" />
              <span className="editor-orb editor-orb-b" />
            </div>
          )}
        </div>
      )}
      {editorBackground === "image" && editorBgImage && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `linear-gradient(rgba(8,10,9,0.72), rgba(8,10,9,0.72)), url(${editorBgImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
      )}

      <div className="absolute inset-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}>
        <svg className="absolute overflow-visible" style={{ left: 0, top: 0, width: 1, height: 1 }}>
          <defs>
            <marker id="wire-arrow-data" viewBox="0 0 6 6" refX="4.4" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0.4 L5.6 3 L0 5.6 z" fill="rgba(236,240,237,0.8)" />
            </marker>
            <marker id="wire-arrow-scene" viewBox="0 0 6 6" refX="4.4" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0.4 L5.6 3 L0 5.6 z" fill="#a3f0b0" />
            </marker>
            <marker id="wire-arrow-post" viewBox="0 0 6 6" refX="4.4" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0.4 L5.6 3 L0 5.6 z" fill="#cfa3f2" />
            </marker>
          </defs>
          {graph.connections.map((connection) => {
            const from = nodeById.get(connection.from);
            const to = nodeById.get(connection.to);
            if (!from || !to) return null;
            const geometry = wireGeometries.get(connection.id);
            if (!geometry) return null;
            const scene = connection.accent === "scene";
            const post = connection.accent === "post";
            const stroke = scene ? "#a3f0b0" : post ? "#cfa3f2" : "rgba(236,240,237,0.68)";
            const marker = scene ? "url(#wire-arrow-scene)" : post ? "url(#wire-arrow-post)" : "url(#wire-arrow-data)";
            return (
              <g key={connection.id} data-wire data-wire-id={connection.id} data-highlighted={hoverWire?.id === connection.id || insertionMenu?.id === connection.id ? "true" : undefined}>
                <path
                  className="wire-hit"
                  d={geometry.path}
                  onPointerDown={(event) => { event.stopPropagation(); if (event.pointerType === "touch") setHoverWire(null); }}
                  onPointerMove={(event) => hoverConnection(connection.id, event)}
                  onPointerLeave={(event) => leaveConnection(connection.id, event)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const rect = rootRef.current?.getBoundingClientRect();
                    setWireMenu({ id: connection.id, x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    const rect = rootRef.current?.getBoundingClientRect();
                    setWireMenu({ id: connection.id, x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
                  }}
                />
                {geometry.labelAnchor && <path d={`M ${geometry.labelAnchor.x} ${geometry.labelAnchor.y} L ${geometry.midpoint.x} ${geometry.midpoint.y}`} fill="none" stroke={stroke} strokeWidth={1} opacity={0.6} pointerEvents="none" />}
                <path
                  className="wire-line"
                  d={geometry.path}
                  stroke={stroke}
                  strokeWidth={scene ? 1.5 : 1.25}
                  opacity={scene ? 0.95 : 0.8}
                  markerEnd={marker}
                  style={scene ? { filter: "drop-shadow(0 0 3px rgba(163,240,176,.35))" } : undefined}
                />
              </g>
            );
          })}
          {dragWire && <path d={dragWire} fill="none" stroke="#a3f0b0" strokeWidth={1.5} strokeDasharray="5 5" opacity={0.95} />}
          {pendingWire && <path d={pendingWire} fill="none" stroke="#a3f0b0" strokeWidth={1.5} strokeDasharray="4 6" className="soft-pulse" />}
        </svg>

        {graph.connections.map((connection) => {
          const from = nodeById.get(connection.from);
          const to = nodeById.get(connection.to);
          if (!from || !to) return null;
          const geometry = wireGeometries.get(connection.id);
          if (!geometry) return null;
          const scene = connection.accent === "scene";
          const post = connection.accent === "post";
          const color = scene ? "text-[#d5f9dc]" : post ? "text-[#e5d2fa]" : "text-white/80";
          const previous = adjacentConnectionProperty(graph, connection, -1);
          const next = adjacentConnectionProperty(graph, connection, 1);
          const arrowClass = "inline-flex items-center px-0.5 opacity-0 transition hover:!opacity-100 focus:!opacity-100 group-hover/label:opacity-60 group-focus-within/label:opacity-60 [@media(hover:none)]:opacity-60";
          return (
            <div
              key={`label-${connection.id}`}
              data-wire-label={connection.id}
              role="group"
              tabIndex={0}
              aria-label={`Связь: ${PROP_RU[connection.property] ?? connection.property}`}
              onPointerDown={(event) => event.stopPropagation()}
              onPointerMove={(event) => hoverConnection(connection.id, event)}
              onPointerLeave={(event) => leaveConnection(connection.id, event)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const rect = rootRef.current?.getBoundingClientRect();
                setWireMenu({ id: connection.id, x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
              }}
              onKeyDown={(event) => {
                if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
                event.preventDefault();
                event.stopPropagation();
                const root = rootRef.current?.getBoundingClientRect();
                const label = event.currentTarget.getBoundingClientRect();
                setWireMenu({ id: connection.id, x: label.left - (root?.left ?? 0), y: label.bottom - (root?.top ?? 0) });
              }}
              className={`group/label absolute z-[5] -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-[#080a09] px-1 py-0.5 font-mono text-[13px] font-medium tracking-[0.01em] transition hover:bg-[#111514] ${color}`}
              style={{ left: geometry.midpoint.x, top: geometry.midpoint.y }}
              title="ПКМ — меню связи"
            >
              {previous !== null && (
                <button type="button" aria-label="Предыдущее свойство связи" title="Предыдущее свойство" className={arrowClass} onClick={() => onSetConnectionProperty(connection.id, previous)}>←</button>
              )}
              <span data-wire-property className="px-0.5">{PROP_RU[connection.property] ?? connection.property}</span>
              {next !== null && (
                <button type="button" aria-label="Следующее свойство связи" title="Следующее свойство" className={arrowClass} onClick={() => onSetConnectionProperty(connection.id, next)}>→</button>
              )}
            </div>
          );
        })}

        {selectionBox && (
          <div
            data-group-box
            className="pointer-events-none absolute z-[2] rounded-[28px] border border-dashed border-[var(--accent)]/40 bg-[var(--accent)]/[0.015]"
            style={selectionBox}
          >
            {selectionLabel && (
              <span className="absolute -top-6 left-4 whitespace-nowrap rounded border border-[var(--accent)]/25 bg-[#0d1410]/95 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--accent)]/80">
                {selectionLabel}
              </span>
            )}
          </div>
        )}

        {graph.nodes.map((node) => {
          const offset = offsetMap.get(node.id);
          const display = offset ? { ...node, x: node.x + offset.x, y: node.y + offset.y } : node;
          return (
            <GraphNodeCard
              key={node.id}
              node={display}
              selected={selectedIds.includes(node.id)}
              linkFrom={activeFrom}
              isTarget={hoveredTarget === node.id}
              onPointerDown={beginNodeDrag}
              onOpenProperties={onOpenProperties}
              onDuplicate={onDuplicate}
              onToggleBypass={onToggleBypass}
              onToggleExpand={onToggleExpand}
              onNodeContext={onNodeContext}
              onStartLink={beginLink}
              onRequestLibrary={(_, point) => onRequestLibrary(node.id, point)}
              onHoverNode={setHoverId}
            />
          );
        })}

        {link && (
          <div
            className="pointer-events-none absolute z-10 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--accent)] bg-[#101512]"
            style={{ left: link.cursor.x, top: link.cursor.y }}
          />
        )}
      </div>

      {hoverWire && !insertionMenu && graph.connections.some((wire) => wire.id === hoverWire.id) && (
        <div data-wire-actions={hoverWire.id} className="pointer-events-none absolute z-40 flex items-center rounded-lg border border-white/20 bg-[#171b19]/95 p-1 shadow-xl" style={{ left: hoverWire.x, top: hoverWire.y }} onPointerMove={moveWireActions} onPointerLeave={(event) => leaveConnection(hoverWire.id, event)} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" aria-label="Удалить связь" title="Удалить связь" className="pointer-events-auto grid h-7 w-7 place-items-center rounded text-white/75 hover:bg-red-400/15 hover:text-red-300" onClick={() => { onDisconnect(hoverWire.id); setHoverWire(null); }}><Icon name="trash" size={15} /></button>
          <button type="button" aria-label="Вставить узел в связь" title="Вставить узел" className="pointer-events-auto grid h-7 w-7 place-items-center rounded text-white/75 hover:bg-white/10 hover:text-white" onClick={() => { setInsertionMenu(hoverWire); setHoverWire(null); }}><Icon name="plus" size={15} /></button>
        </div>
      )}
      {insertionMenu && (() => {
        const connection = graph.connections.find((item) => item.id === insertionMenu.id);
        if (!connection) return null;
        const options = wireInsertionOptions(graph, connection);
        const root = rootRef.current;
        const left = Math.max(8, Math.min(insertionMenu.x, (root?.clientWidth ?? 1200) - 232));
        const top = Math.max(8, Math.min(insertionMenu.y, (root?.clientHeight ?? 800) - 200));
        return (
          <div data-wire-insert-menu role="dialog" aria-label="Вставить узел в связь" className="glass-panel absolute z-40 w-[224px] overflow-y-auto rounded-xl p-1.5" style={{ left, top, maxHeight: "min(320px, calc(100% - 16px))" }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between px-2 py-1.5 text-[11px] text-white/50"><span>Вставить в связь</span><button type="button" aria-label="Закрыть список узлов" onClick={() => setInsertionMenu(null)}><Icon name="close" size={13} /></button></div>
            {options.map(({ def }) => <button key={def.type} type="button" data-wire-insert-type={def.type} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] text-white/80 hover:bg-white/[0.08]" onClick={() => { onInsertWireNode(connection.id, def.type); setInsertionMenu(null); }}><Icon name={def.icon} size={14} /><span>{def.label}</span></button>)}
            {!options.length && <p className="px-2 py-2 text-[12px] text-white/50">Нет подходящих узлов для этой связи</p>}
          </div>
        );
      })()}

      {marquee && (
        <div
          data-marquee
          className="pointer-events-none absolute z-30 rounded-sm border border-[var(--accent)]/60 bg-[var(--accent)]/[0.06]"
          style={{
            left: Math.min(marquee.start.x, marquee.current.x),
            top: Math.min(marquee.start.y, marquee.current.y),
            width: Math.abs(marquee.current.x - marquee.start.x),
            height: Math.abs(marquee.current.y - marquee.start.y),
          }}
        />
      )}

      {pendingLink && pendingLink.direction !== "modify" && (
        <div
          className="pointer-events-none absolute z-[25] -translate-x-1/2 -translate-y-1/2"
          style={{ left: pendingLink.point.x * view.scale + view.x, top: pendingLink.point.y * view.scale + view.y }}
        >
          <span className="soft-pulse block h-4 w-4 rounded-full border border-[var(--accent)] bg-[#101512]" />
          <span className="absolute left-1/2 top-6 -translate-x-1/2 whitespace-nowrap rounded border border-white/10 bg-[#101313]/95 px-2 py-1 font-mono text-[11px] text-white/70">
            связь ожидает · выберите узел · Esc — отмена
          </span>
        </div>
      )}

      {wireMenu && wireMenuConnection && (
        <div
          data-wire-menu={wireMenuConnection.id}
          className="glass-panel modal-in absolute z-40 w-[228px] overflow-hidden rounded-xl p-1.5"
          style={{ left: Math.min(wireMenu.x, (rootRef.current?.clientWidth ?? 1200) - 240), top: Math.min(wireMenu.y, (rootRef.current?.clientHeight ?? 800) - 280) }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">Переключить свойство</div>
          {wireMenuProps.map((prop) => {
            const occupied = graph.connections.some(
              (c) => c.to === wireMenuConnection.to && c.property === prop.name && c.id !== wireMenuConnection.id,
            );
            return (
              <button
                key={prop.name}
                type="button"
                disabled={occupied}
                onClick={() => {
                  onSetConnectionProperty(wireMenuConnection.id, prop.name);
                  setWireMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition ${
                  occupied ? "cursor-not-allowed text-white/25" : "text-white/80 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <span className="font-mono">{prop.name}</span>
                {wireMenuConnection.property === prop.name ? (
                  <Icon name="check" size={11} className="text-[var(--accent)]" />
                ) : occupied ? (
                  <span className="text-[10px]">занято</span>
                ) : (
                  <span className="font-mono text-[10px] text-white/30">{prop.type}</span>
                )}
              </button>
            );
          })}
          {!wireMenuProps.length && <div className="px-2 py-2 text-[12px] text-white/40">Нет совместимых свойств</div>}
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={() => {
              onDisconnect(wireMenuConnection.id);
              setWireMenu(null);
              onToast("Связь удалена");
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-[#ff9b9b] transition hover:bg-[#ff9b9b]/10"
          >
            <Icon name="trash" size={12} />
            Отключить
          </button>
        </div>
      )}

      {targetMenu && (
        <div
          data-target-menu
          className="glass-panel modal-in absolute z-40 w-[248px] overflow-hidden rounded-xl p-1.5"
          style={{ left: Math.min(targetMenu.x, (rootRef.current?.clientWidth ?? 1200) - 264), top: Math.min(targetMenu.y, (rootRef.current?.clientHeight ?? 800) - 300) }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
            Подключить к «{NODE_MAP[nodeById.get(targetMenu.to)?.type ?? ""]?.label ?? "узлу"}» · выберите свойство
          </div>
          {targetMenuProps.map((prop) => {
            const occupied = graph.connections.some((c) => c.to === targetMenu.to && c.property === prop.name);
            return (
              <button
                key={prop.name}
                type="button"
                disabled={occupied}
                onClick={() => {
                  onAddConnection(targetMenu.from, targetMenu.to, prop.name);
                  onPendingLinkChange(null);
                  setTargetMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[12px] transition ${
                  occupied ? "cursor-not-allowed text-white/25" : "text-white/80 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <span className="font-mono">{prop.name}</span>
                <span className="font-mono text-[10px] text-white/30">{occupied ? "занято" : prop.type}</span>
              </button>
            );
          })}
          {!targetMenuProps.length && <div className="px-2 py-2 text-[12px] text-white/40">Нет совместимых свойств</div>}
          <div className="my-1 h-px bg-white/10" />
          <button
            type="button"
            onClick={() => {
              onPendingLinkChange(null);
              setTargetMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-white/55 transition hover:bg-white/[0.07] hover:text-white"
          >
            <Icon name="close" size={12} />
            Отмена · Esc
          </button>
        </div>
      )}

      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-lg border border-white/10 bg-[#111413]/90 p-1 shadow-lg backdrop-blur">
        <button type="button" onClick={() => zoomBy(1.2)} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Приблизить">
          <Icon name="plus" size={12} />
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.2)} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Отдалить">
          <Icon name="minus" size={12} />
        </button>
        <span className="w-9 text-center font-mono text-[11px] text-white/50">{Math.round(view.scale * 100)}%</span>
        <span className="h-3 w-px bg-white/10" />
        <button type="button" onClick={fitView} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Показать весь граф (H)">
          <Icon name="home" size={12} />
        </button>
        <span role="status" aria-live="polite" className="ml-1 border-l border-white/10 px-2 font-mono text-[11px] text-white/70">
          {selectedIds.length > 0 ? `Выбрано: ${selectedIds.length}` : graph.nodes.length === 0 ? "Пусто" : `Узлов: ${graph.nodes.length}`}
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-4 left-1/2 hidden -translate-x-1/2 items-center gap-3 font-mono text-[10px] tracking-[0.04em] text-white/25 lg:flex">
        <span>РАМКА — ВЫДЕЛЕНИЕ</span>
        <span className="h-1 w-1 rounded-full bg-white/20" />
        <span>ПРОБЕЛ+ТЯНИТЕ — ПАНОРАМА</span>
        <span className="h-1 w-1 rounded-full bg-white/20" />
        <span>КРАЙ УЗЛА — СВЯЗЬ</span>
        <span className="h-1 w-1 rounded-full bg-white/20" />
        <span>{snap ? "ПРИВЯЗКА ВКЛ" : "ПРИВЯЗКА ВЫКЛ"}</span>
      </div>
    </div>
  );
}
