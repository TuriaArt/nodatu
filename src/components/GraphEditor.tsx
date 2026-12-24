import { frameBypassKey, frameContents, isGroupBypassed, selectionBypassKey } from "../lib/groupActions";
import { nodeVisualFamily } from "../lib/nodeAppearance";
import { stepGraphZoom } from "../lib/graphZoom";
import { rotationLabel } from "../lib/propertyLabels";
import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { blendInputLabel, blendVisibleInputDefs, isBlendInputProperty, nextBlendInputProperty } from "../lib/blendInputs";
import { NODE_MAP, adjacentConnectionProperty, adjacentOutputChannel, compatibleProps, compatiblePropsForNode, isMultiOutputNode, nodeOutputChannels } from "../lib/nodes";
import { isOscEntryActive, oscStore, readOscValue, subscribeOsc } from "../lib/stores";
import { bindNodeColor, bindNodePreview, bindWireColor } from "../lib/liveInspection";
import { wireInsertionOptions } from "../lib/wireInsertion";
import type { Connection, Graph, GraphNode, PropDef, Vec2, ViewState } from "../lib/types";
import { Icon } from "./Icons";

export interface PendingLink {
  from: string;
  point: Vec2;
  direction?: "modify" | "output";
  channel?: string;
}

interface GraphEditorProps {
  graph: Graph;
  view: ViewState;
  onViewChange: (view: ViewState) => void;
  onFitView: () => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  /** Canvas background from interface settings. */
  editorBackground?: import("../lib/prefs").EditorBackground;
  /** Data URL for the custom image background. */
  editorBgImage?: string | null;
  onMoveNodes: (ids: string[], dx: number, dy: number) => void;
  onCreateFrame: (ids: string[]) => void;
  onRenameFrame: (id: string, label: string) => void;
  onDeleteFrame: (id: string) => void;
  onToggleGroup: (ids: string[], frameId?: string) => void;
  onDeleteGroup: (ids: string[]) => void;
  onAddConnection: (from: string, to: string, property?: string, channel?: string) => void;
  onSetConnectionProperty: (id: string, property: string) => void;
  onSetConnectionChannel: (id: string, channel: string) => void;
  onDisconnect: (id: string) => void;
  onInsertWireNode: (id: string, type: string) => void;
  onOpenProperties: (id: string) => void;
  onToggleBypass: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDuplicateGroup: (ids: string[]) => void;
  onReplace: (id: string) => void;
  onOpenLibraryAt: (world: Vec2) => void;
  onRequestLibrary: (fromId: string, point: Vec2) => void;
  pendingLink: PendingLink | null;
  onPendingLinkChange: (pending: PendingLink | null) => void;
  snap: boolean;
  selectionLabel?: string | null;
  propertiesRect?: { left: number; top: number; width: number; height: number } | null;
  onToast: (message: string) => void;
}

interface WireGeometry {
  path: string;
  midpoint: Vec2;
  labelAnchor?: Vec2;
}

/** Most nodes share a compact size; multichannel nodes use dedicated cards. */
const NODE_COMPACT = 56;
const NODE_EXPANDED = { w: 128, h: 56 };

export function nodeBox(node: Pick<GraphNode, "type" | "expanded"> & { props?: GraphNode["props"] }): { w: number; h: number } {
  if (node.type === "Audio Analysis") return { w: 104, h: 216 };
  if (node.type === "OSC Hub") {
    const count = nodeOutputChannels({ type: node.type, props: node.props ?? {} }).length;
    return { w: 176, h: count === 0 ? 84 : 40 + count * 28 + 8 };
  }
  return node.expanded ? { ...NODE_EXPANDED } : { w: NODE_COMPACT, h: NODE_COMPACT };
}

/** Keep multichannel cards' attached labels readable relative to their larger height. */
export const nodeAnnotationScale = (node: Pick<GraphNode, "type">, scale: number) => isMultiOutputNode(node.type) ? Math.min(scale, 1) : scale;

/** Screen-sized captions stay legible while nodes shrink, so hide them in far overview zooms. */
export const LABEL_AUTO_HIDE_SCALE = 0.5;

const PROP_RU: Record<string, string> = {
  x: "X", y: "Y", z: "Z", radius: "радиус", side: "сторона", rot: "поворот", rotX: "поворот X", rotY: "поворот Y", rotZ: "поворот Z",
  color: "цвет", fillOpacity: "заливка", strokeColor: "цвет обводки", strokeOpacity: "обводка", hue: "оттенок", saturation: "насыщенность", luminosity: "яркость", opacity: "непрозрачность",
  scale: "масштаб", gain: "усиление", decay: "затухание", blur: "размытие", intensity: "интенсивность",
  sensitivity: "чувствительность", amount: "величина", frequency: "частота", amplitude: "амплитуда", offset: "смещение",
  phase: "фаза", increment: "шаг", speed: "скорость", count: "количество", columns: "столбцы", rows: "строки",
  mask: "маска", overlay: "верхнее изображение", map: "карта смещения", amountX: "смещение X", amountY: "смещение Y", fitMode: "режим вписывания", fullFrame: "во весь кадр", period: "период", harmonics: "гармоники", roughness: "шероховатость", exponent: "экспонента", seed: "зерно", noiseMode: "режим цвета", play: "воспроизведение",
  spacing: "интервал", size: "размер", detail: "детализация", width: "ширина", height: "высота", length: "длина",
  origin: "начало", instance: "инстансы", input: "вход", imageWidth: "ширина изображения", imageDepth: "глубина по яркости", imageThickness: "толщина облака", cloudRotX: "поворот облака X", cloudRotY: "поворот облака Y", strokeWidth: "толщина", zindex: "порядок", value: "значение",
  min: "минимум", max: "максимум", sides: "стороны", corner: "скругление", fade: "затухание", zoom: "зум",
  segments: "сегменты", pixels: "пиксели", fov: "обзор", smooth: "Плавность", strength: "сила", angle: "угол",
  falloff: "спад", mode: "режим", blendMode: "смешивание", front: "спереди", useScene: "вся сцена", sample: "выборка",
  backfaceCulling: "скрытие граней", outline: "контур", squash: "сплющивание", wrap: "замыкание", cc: "CC",
  beatSensitivity: "Чувствительность ударов", beatDecay: "Затухание ударов",
  inMin: "вход мин.", inMax: "вход макс.", outMin: "выход мин.", outMax: "выход макс.", curve: "кривая", attack: "атака", release: "затухание", multiplier: "множитель",
  rate: "частиц/с", lifetime: "время жизни", spread: "разброс", gravity: "гравитация", drag: "замедление", turbulence: "турбулентность", fadeOut: "затухание",
  channel: "канал", minFrequency: "мин. частота", maxFrequency: "макс. частота", variance: "разброс",
};

function portLabel(property: string, nodeType: string): string {
  if (nodeType === "Blend") {
    const label = blendInputLabel(property);
    if (label) return label;
  }
  return rotationLabel(property, nodeType) ?? PROP_RU[property] ?? property;
}

function visiblePortsForNode(
  node: Pick<GraphNode, "id" | "type">,
  connections: readonly Connection[],
  revealNumeric: boolean,
): PropDef[] {
  const def = NODE_MAP[node.type];
  const connected = new Set(connections.filter((connection) => connection.to === node.id).map((connection) => connection.property));
  const numeric = (def?.props.filter((prop) => prop.type === "number") ?? [])
    .filter((prop) => revealNumeric || connected.has(prop.name));
  const blendPorts = node.type === "Blend" ? blendVisibleInputDefs(connections, node.id) : [];
  return [...blendPorts, ...numeric];
}

export function nodeSize(_node: GraphNode) {
  return NODE_COMPACT;
}

export function getWireGeometry(from: GraphNode, to: GraphNode, offset?: Map<string, Vec2>, lane?: { index: number; count: number; reverse: boolean }, targetAnchor?: Vec2, viewScale = 1, sourceAnchor?: Vec2): WireGeometry {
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

  if (targetAnchor) {
    // Lanes are computed in a canonical direction; reverse-flow targets are at the start.
    if (lane?.reverse) { c1 = { x: c1.x + targetAnchor.x - start.x, y: c1.y + targetAnchor.y - start.y }; start = targetAnchor; }
    else { c2 = { x: c2.x + targetAnchor.x - end.x, y: c2.y + targetAnchor.y - end.y }; end = targetAnchor; }
  }

  if (sourceAnchor) {
    if (lane?.reverse) { c2 = { x: c2.x + sourceAnchor.x - end.x, y: c2.y + sourceAnchor.y - end.y }; end = sourceAnchor; }
    else { c1 = { x: c1.x + sourceAnchor.x - start.x, y: c1.y + sourceAnchor.y - start.y }; start = sourceAnchor; }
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
    const targetY = midpoint.y + (lane.index - (lane.count - 1) / 2) * 32 / viewScale;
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
export function getWireGeometries(connections: Connection[], nodes: Map<string, GraphNode>, offset?: Map<string, Vec2>, shownPorts?: Map<string, string[]>, viewScale = 1): Map<string, WireGeometry> {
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
      const portIndex = shownPorts?.get(to.id)?.indexOf(connection.property) ?? -1;
      const delta = offset?.get(to.id) ?? { x: 0, y: 0 };
      const annotationScale = nodeAnnotationScale(to, viewScale);
      const anchor = portIndex < 0 ? undefined : { x: to.x + delta.x - nodeBox(to).w / 2, y: to.y + delta.y + nodeBox(to).h / 2 + (10 + portIndex * 20) / annotationScale };
      const fromChannels = isMultiOutputNode(from.type) ? nodeOutputChannels(from) : [];
      const channelIndex = fromChannels.length ? Math.max(0, fromChannels.findIndex((channel) => channel.id === (connection.channel ?? fromChannels[0].id))) : -1;
      const sourceDelta = offset?.get(from.id) ?? { x: 0, y: 0 };
      const sourceAnchor = channelIndex < 0 ? undefined : { x: from.x + sourceDelta.x + nodeBox(from).w / 2, y: from.y + sourceDelta.y - nodeBox(from).h / 2 + (from.type === "OSC Hub" ? 54 + channelIndex * 28 : 47 + channelIndex * 24) };
      if (group.length === 1) { result.set(connection.id, getWireGeometry(from, to, offset, undefined, anchor, viewScale, sourceAnchor)); return; }
      const reverse = from.id > to.id;
      result.set(connection.id, getWireGeometry(reverse ? to : from, reverse ? from : to, offset, { index, count: group.length, reverse }, anchor, viewScale, sourceAnchor));
    });
    const lanes = group.map((connection) => result.get(connection.id)).filter((geometry): geometry is WireGeometry => Boolean(geometry));
    if (lanes.length > 1) {
      const centerY = lanes.reduce((sum, geometry) => sum + geometry.midpoint.y, 0) / lanes.length;
      lanes.forEach((geometry, index) => {
        const y = centerY + (index - (lanes.length - 1) / 2) * 32 / viewScale;
        if (Math.abs(y - geometry.midpoint.y) > 0.01) {
          geometry.labelAnchor ??= geometry.midpoint;
          geometry.midpoint = { ...geometry.midpoint, y };
        }
      });
    }
  }
  return result;
}

function WireLine({ path, stroke, marker, sourceId, colored, scene }: { path: string; stroke: string; marker: string; sourceId: string; colored: boolean; scene: boolean }) {
  const ref = useRef<SVGPathElement>(null);
  useEffect(() => colored && ref.current ? bindWireColor(sourceId, ref.current) : undefined, [colored, sourceId]);
  return <path ref={ref} className="wire-line" d={path} stroke={stroke} strokeWidth={scene ? 1.5 : 1.25} opacity={scene ? 0.95 : 0.8} markerEnd={marker} style={scene ? { filter: "drop-shadow(0 0 3px color-mix(in srgb, var(--accent) 40%, transparent))" } : undefined} />;
}

function AudioThumb() {
  return <Icon name="audio" size={50.4} viewBox="2 2 20 20" className="text-white/75" />;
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
    <div className="grid grid-cols-4 gap-[2.5px]" style={{ transform: "scale(2.35)" }} aria-hidden="true">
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
    <svg viewBox="0 0 44 14" className="h-6 w-[50px] overflow-visible" aria-hidden="true">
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
  return <Icon name="counter" size={50.4} viewBox="2 2 20 20" className="text-white/75" />;
}

function ColorDot({ node }: { node: GraphNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => ref.current ? bindNodeColor(node.id, ref.current) : undefined, [node.id]);
  const fallback = node.type === "Color"
    ? `hsl(${Number(node.props.hue ?? 130)} ${Number(node.props.saturation ?? 78)}% ${Number(node.props.luminosity ?? 62)}%)`
    : String(node.props.inputColor ?? "#a3f0b0");
  return <span ref={ref} data-node-color className="block rounded-full" style={{ width: 50.4, height: 50.4, background: fallback }} />;
}

function NodeGlyph({ node, large = false }: { node: GraphNode; large?: boolean }) {
  const def = NODE_MAP[node.type];
  const icon = node.icon ?? def?.icon ?? "circle";
  const fill = node.fill ?? def?.accent ?? "none";

  if (def?.outputs === "color") return <ColorDot node={node} />;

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
          width: large ? 13 : 50.4,
          height: large ? 13 : 50.4,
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

  return <Icon name={icon} size={large ? 16 : 50.4} viewBox={large ? "0 0 24 24" : "2 2 20 20"} strokeWidth={1.3} className="text-white/85" />;
}

function NodeBody({ node, selected, hovered }: { node: GraphNode; selected: boolean; hovered: boolean }) {
  const base = "absolute inset-0 bg-[#0c0e0d] transition-[border-color,box-shadow] duration-150";
  const borderColor = selected ? "rgba(236,240,238,0.96)" : hovered ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.32)";
  const commonStyle = {
    borderColor,
    boxShadow: selected
      ? "0 0 0 1px rgba(0,0,0,.8), 0 0 0 4px rgba(236,240,238,.1), 0 0 30px color-mix(in srgb, var(--accent) 18%, transparent), inset 0 1px 0 rgba(255,255,255,.08)"
      : "0 0 0 1px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.06), 0 10px 24px -14px rgba(0,0,0,.95)",
  } as const;

  const family = nodeVisualFamily(node.type);
  if (isMultiOutputNode(node.type) || node.expanded || family === "effect") {
    return <div data-node-body className={`${base} rounded-[12px] border`} style={commonStyle} />;
  }
  if (family === "source2d") {
    return <div data-node-body className={`${base} rounded-full border`} style={commonStyle} />;
  }
  const points = family === "source3d" ? "50,3 93,26 93,74 50,97 7,74 7,26" : "18,3 82,3 97,18 97,82 82,97 18,97 3,82 3,18";
  return (
    <svg data-node-body className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" aria-hidden="true">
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
  viewScale?: number;
  showLabels?: boolean;
  node: GraphNode;
  selected: boolean;
  linkFrom: GraphNode | null;
  isTarget: boolean;
  connections: Connection[];
  autoLabel?: string;
  onPointerDown: (event: ReactPointerEvent, node: GraphNode) => void;
  onDuplicate: (id: string) => void;
  onReplace: (id: string) => void;
  onToggleBypass: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onNodeContext: (node: GraphNode, event: ReactMouseEvent) => void;
  onStartLink: (event: ReactPointerEvent, node: GraphNode, channel?: string) => void;
  onPendingChannel?: (node: GraphNode, channel: string) => void;
  onRequestLibrary: (node: GraphNode, point: Vec2) => void;
  onHoverNode: (id: string | null) => void;
}

export function GraphNodeCard({
  viewScale = 1,
  showLabels = true,
  node,
  selected,
  linkFrom,
  isTarget,
  connections,
  autoLabel,
  onPointerDown,
  onDuplicate,
  onReplace,
  onToggleBypass,
  onToggleExpand,
  onNodeContext,
  onStartLink,
  onPendingChannel,
  onRequestLibrary,
  onHoverNode,
}: CardProps) {
  const [hot, setHot] = useState(false);
  const [oscTick, setOscTick] = useState(0);
  const isOscHub = node.type === "OSC Hub";
  useEffect(() => (isOscHub ? subscribeOsc(() => setOscTick((v) => v + 1)) : undefined), [isOscHub]);
  void oscTick;
  const box = nodeBox(node);
  const def = NODE_MAP[node.type];
  const dimmed = Boolean(linkFrom && linkFrom.id !== node.id && !compatibleProps(linkFrom.type, node.type).length);
  const analyzer = node.type === "Audio Analysis";
  const multiOutput = isMultiOutputNode(node.type);
  const oscChannels = isOscHub ? nodeOutputChannels(node, oscStore.entries) : [];
  const annotationScale = nodeAnnotationScale(node, viewScale);
  const canLink = def?.outputs !== undefined;
  const showTools = hot || selected;
  const expanded = Boolean(node.expanded);
  const connected = new Set(connections.filter((connection) => connection.to === node.id).map((connection) => connection.property));
  const revealPorts = isTarget && NODE_MAP[linkFrom?.type ?? ""]?.outputs === "number";
  const revealBlendTarget = isTarget && node.type === "Blend" && NODE_MAP[linkFrom?.type ?? ""]?.outputs === "figure";
  const visiblePorts = visiblePortsForNode(node, connections, revealPorts);
  const showPorts = showLabels || isTarget;

  return (
    <div
      data-node-id={node.id}
      data-node-family={nodeVisualFamily(node.type)}
      className={`node-shell group/node absolute select-none ${selected ? "selected" : ""}`}
      style={{
        left: node.x - box.w / 2,
        top: node.y - box.h / 2,
        width: box.w,
        height: box.h,
        opacity: dimmed ? 0.32 : 1,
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
        if (!multiOutput) onToggleExpand(node.id);
      }}
    >
      {isTarget && (
        <span className="pointer-events-none absolute -inset-2.5 rounded-full border border-[var(--accent)]/90 bg-[var(--accent)]/5 shadow-[0_0_26px_color-mix(in_srgb,var(--accent)_30%,transparent)]" />
      )}
      <div className="absolute inset-0" style={{ opacity: node.bypassed ? 0.45 : 1 }}>
        <NodeBody node={node} selected={selected} hovered={hot} />
        {!multiOutput && <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" data-node-glyph>
          {expanded ? <NodePreview node={node} /> : <NodeGlyph node={node} />}
        </div>}
      </div>
      {analyzer && <div className="absolute inset-0" data-analyzer-card style={{ opacity: node.bypassed ? 0.45 : 1 }}>
        <div data-analyzer-heading className="flex h-[35px] items-center gap-1 border-b border-white/15 px-1.5 text-[11px] font-semibold leading-[12px] text-white"><Icon name="activity" size={12} className="shrink-0" /><span>Аудио-<br />анализатор</span></div>
        {(def.outputChannels ?? []).map((channel, index) => <div key={channel.id} className="absolute left-0 right-0 flex h-6 items-center justify-end pr-3 text-[11px] font-medium text-white" style={{ top: 35 + index * 24 }}>
          <span>{channel.label}</span>
          <button type="button" data-output-channel={channel.id} aria-label={`Выход ${channel.label}`} title={`Потяните от выхода «${channel.label}»`} onPointerDown={(event) => onStartLink(event, node, channel.id)} onClick={(event) => { event.stopPropagation(); if (event.detail === 0) onPendingChannel?.(node, channel.id); }} className="absolute -right-2.5 grid h-5 w-5 cursor-crosshair place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"><span className="h-3 w-3 rounded-full border border-[#070a08] bg-[var(--accent)]" /></button>
        </div>)}
      </div>}
      {isOscHub && <div className="absolute inset-0" data-osc-hub-card style={{ opacity: node.bypassed ? 0.45 : 1 }}>
        <div data-osc-hub-heading className="flex h-[40px] items-center justify-between gap-1.5 border-b border-white/15 px-2.5 text-[13px] font-semibold leading-tight text-white">
          <span className="flex min-w-0 items-center gap-1.5 truncate"><Icon name="activity" size={13} className="shrink-0 text-[var(--accent)]" /><span className="truncate">Bitwig / OSC</span></span>
          {oscChannels.length > 0 && <span className="shrink-0 font-mono text-[11px] font-normal text-white/75">{oscChannels.length}</span>}
        </div>
        {oscChannels.length === 0 ? (
          <div className="flex h-[44px] items-center justify-center px-2.5 text-center text-[11px] leading-tight text-white/75">
            Кликните → + выходы
          </div>
        ) : (
          oscChannels.map((channel, index) => {
            const val = readOscValue(channel.id, 0);
            const active = isOscEntryActive(channel.id);
            const pct = val !== null && val >= 0 && val <= 1 ? Math.max(0, Math.min(100, val * 100)) : null;
            const formatted = val === null ? "—" : Math.abs(val) >= 100 ? String(Math.round(val * 10) / 10) : String(Number(val.toFixed(3)));
            return (
            <div key={channel.id} data-osc-hub-channel={channel.id} className="absolute left-0 right-0 flex h-7 items-center gap-1.5 pl-2.5 pr-3.5 text-[12px] font-medium text-white" style={{ top: 40 + index * 28 }} title={val === null ? channel.id : `${channel.id} · ${formatted}`}>
              <span className="min-w-0 flex-1 truncate">{channel.label}</span>
              {pct !== null ? (
                <span data-osc-hub-bar className="h-2 w-14 shrink-0 overflow-hidden rounded-full bg-white/15" aria-label={`${channel.label}: ${formatted}`}>
                  <span data-osc-hub-fill className={`block h-full rounded-full transition-[width] duration-75 ${active ? "bg-[var(--accent)]" : "bg-white/55"}`} style={{ width: `${pct}%` }} />
                </span>
              ) : (
                <span data-osc-hub-value className="w-14 shrink-0 truncate text-right font-mono text-[10px] font-normal tabular-nums text-white/80">{formatted}</span>
              )}
              <button
                type="button"
                data-output-channel={channel.id}
                aria-label={`Выход ${channel.label}`}
                title={`Потяните от выхода «${channel.label}» (${channel.id})`}
                onPointerDown={(event) => onStartLink(event, node, channel.id)}
                onClick={(event) => { event.stopPropagation(); if (event.detail === 0) onPendingChannel?.(node, channel.id); }}
                className="absolute -right-2.5 grid h-5 w-5 cursor-crosshair place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              >
                <span className="h-3.5 w-3.5 rounded-full border border-[#070a08] bg-[var(--accent)]" />
              </button>
            </div>
            );
          })
        )}
      </div>}

      {canLink && !multiOutput && (
        <>
          {/* акцентные «ушки» на выходной грани */}
          <span
            className={`pointer-events-none absolute -right-[7px] top-1/2 z-10 h-[13px] w-[9px] -translate-y-1/2 rounded-full border border-[#070a08] bg-[var(--accent)] transition-all ${
              hot ? "scale-110 shadow-[0_0_12px_var(--accent)]" : "opacity-80"
            }`}
          />
          <span
            data-node-output-bottom
            className={`pointer-events-none absolute -bottom-[7px] left-[32%] z-10 h-[9px] w-[13px] rounded-full border border-[#070a08] bg-[var(--accent)] transition-all ${
              hot ? "scale-110 shadow-[0_0_12px_var(--accent)]" : "opacity-80"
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
            className={`absolute -right-3 top-[calc(50%+12px)] z-20 grid h-5 w-5 place-items-center rounded-full border border-[var(--accent)]/80 bg-[#101512] text-[var(--accent)] shadow-[0_0_10px_color-mix(in_srgb,var(--accent)_25%,transparent)] transition-opacity hover:bg-[var(--accent)] hover:text-[#0b0d0c] ${
              showTools ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <Icon name="plus" size={11} strokeWidth={2} />
          </button>
        </>
      )}

      {/* Keep the hover path connected across the gap above the node. */}
      {showTools && <span aria-hidden="true" className="absolute -top-3 -left-1 right-0 h-3" />}
      {/* Быстрые действия выделенного узла. */}
      {showTools && (
        <div
          data-node-tools
          className="absolute -top-10 right-0 z-20 flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#141716]/95 p-0.5 shadow-lg backdrop-blur"
          onPointerDown={(event) => event.stopPropagation()}
        >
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
          <button type="button" data-replace-node aria-label="Заменить узел" title="Заменить узел" className="grid h-6 w-6 place-items-center rounded-md text-white/75 hover:bg-white/[0.08] hover:text-white" onClick={(event) => { event.stopPropagation(); onReplace(node.id); }}><Icon name="refresh" size={13} /></button>
          <button type="button" aria-label="Дублировать узел" title="Дублировать" className="grid h-6 w-6 place-items-center rounded-md text-white/75 hover:bg-white/[0.08]" onClick={(event) => { event.stopPropagation(); onDuplicate(node.id); }}><Icon name="copy" size={13} /></button>
        </div>
      )}

      {showPorts && visiblePorts.length > 0 && (
        <div data-param-ports className="absolute z-20" style={{ left: -5 / annotationScale, top: box.h, transform: `scale(${1 / annotationScale})`, transformOrigin: "top left" }}>
          {visiblePorts.map((prop) => {
            const isConnected = connected.has(prop.name);
            const isBlendAdd = node.type === "Blend" && isBlendInputProperty(prop.name) && !isConnected;
            const caption = portLabel(prop.name, node.type);
            return (
              <div key={prop.name} data-param-port={prop.name} data-connected={isConnected ? "true" : "false"} data-blend-add-port={isBlendAdd ? "true" : undefined}
                title={`${caption}${isConnected ? " · подключено" : isBlendAdd ? " · перетяните фигуру сюда" : ""}`}
                className={`flex h-5 w-max items-center gap-1.5 whitespace-nowrap rounded pr-2 text-[11px] font-medium ${
                  isBlendAdd
                    ? revealBlendTarget
                      ? "bg-[#142318]/95 text-[var(--accent)] ring-1 ring-[var(--accent)]/65"
                      : "bg-[#101313]/95 text-white/80"
                    : "bg-[#101313]/95 text-white/95"
                }`}>
                {isBlendAdd ? (
                  <span className={`grid h-3 w-3 place-items-center rounded-full border text-[9px] font-bold leading-none ${
                    revealBlendTarget
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[#080a09]"
                      : "border-white/55 bg-[#101313] text-white/85"
                  }`}>+</span>
                ) : (
                  <span className={`block h-2.5 w-2.5 rounded-full border border-[#080a09] ${isConnected ? "bg-[var(--accent)]" : "bg-white/65"}`} />
                )}
                <span>{caption}</span>
              </div>
            );
          })}
        </div>
      )}
      {showLabels && (
        <span data-node-label title={(def?.props.filter((prop) => !prop.hidden).map((prop) => rotationLabel(prop.name, node.type) ?? PROP_RU[prop.name] ?? prop.name).join(", ")) || "Нет параметров"} className="absolute left-1/2 z-20 whitespace-nowrap rounded border border-white/20 bg-[#101313]/95 px-2 py-0.5 text-[12px] font-medium tracking-[0.01em] text-white" style={{ top: box.h + Math.max(canLink ? 7 : 0, visiblePorts.length * 20 / annotationScale) + 3 / annotationScale, transform: `scale(${1 / annotationScale}) translateX(-50%)`, transformOrigin: "top left" }}>
          {autoLabel ?? def?.label ?? node.type}
        </span>
      )}
    </div>
  );
}

export function GraphEditor({
  graph,
  view,
  onViewChange,
  onFitView,
  selectedIds,
  onSelect,
  onMoveNodes,
  onCreateFrame,
  onRenameFrame,
  onDeleteFrame,
  onToggleGroup,
  onDeleteGroup,
  onAddConnection,
  onSetConnectionProperty,
  onSetConnectionChannel,
  onDisconnect,
  onInsertWireNode,
  onOpenProperties,
  onToggleBypass,
  onToggleExpand,
  onDuplicate,
  onDuplicateGroup,
  onReplace,
  onOpenLibraryAt,
  onRequestLibrary,
  pendingLink,
  onPendingLinkChange,
  snap,
  selectionLabel = null,
  propertiesRect = null,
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
  const [link, setLink] = useState<{ from: string; cursor: Vec2; hovered: string | null; channel?: string } | null>(null);
  const [wireMenu, setWireMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [hoverWire, setHoverWire] = useState<string | null>(null);
  const [insertionMenu, setInsertionMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const lastWirePointer = useRef("mouse");
  const hoverConnection = (id: string, event: ReactPointerEvent) => {
    if (event.pointerType !== "touch" && !event.buttons) setHoverWire(id);
  };
  const leaveConnection = (id: string, event: ReactPointerEvent) => {
    const target = event.relatedTarget;
    if (target instanceof Element && (target.closest("[data-wire-label]")?.getAttribute("data-wire-label") === id
      || target.closest("[data-wire-id]")?.getAttribute("data-wire-id") === id)) return;
    setHoverWire(null);
  };
  const openWireInsertion = (id: string, x: number, y: number) => {
    const rect = rootRef.current?.getBoundingClientRect();
    setWireMenu(null);
    setInsertionMenu({ id, x: x - (rect?.left ?? 0), y: y - (rect?.top ?? 0) });
  };
  useEffect(() => {
    if (!insertionMenu) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest("[data-wire-insert-menu]")) setInsertionMenu(null);
    };
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [insertionMenu]);
  const [targetMenu, setTargetMenu] = useState<{ from: string; to: string; x: number; y: number; channel?: string } | null>(null);
  const [marqueeFrame, setMarqueeFrame] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<{ start: Vec2; current: Vec2 } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [editingFrame, setEditingFrame] = useState<{ id: string; label: string } | null>(null);
  const [panReady, setPanReady] = useState(false);
  const [labelsOverride, setLabelsOverride] = useState<boolean | null>(null);
  const autoLabelsVisible = view.scale > LABEL_AUTO_HIDE_SCALE;
  const labelsVisible = labelsOverride ?? autoLabelsVisible;

  useEffect(() => {
    if (labelsOverride !== null && labelsOverride === autoLabelsVisible) setLabelsOverride(null);
  }, [autoLabelsVisible, labelsOverride]);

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
      if (!event.deltaY) return;
      const scale = stepGraphZoom(current.scale, event.deltaY < 0 ? 1 : -1);
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const worldX = (px - current.x) / current.scale;
      const worldY = (py - current.y) / current.scale;
      const next = { scale, x: px - worldX * scale, y: py - worldY * scale };
      viewRef.current = next;
      onViewChange(next);
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [onViewChange]);

  const nodeById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph.nodes]);
  const offsetMap = useMemo(() => {
    if (!dragOffset) return new Map<string, Vec2>();
    return new Map(dragOffset.ids.map((id) => [id, { x: dragOffset.dx, y: dragOffset.dy }]));
  }, [dragOffset]);

  const linkingNode = link ? nodeById.get(link.from) ?? null : null;
  const pendingNode = pendingLink && pendingLink.direction !== "modify" ? nodeById.get(pendingLink.from) ?? null : null;
  const activeFrom = linkingNode ?? pendingNode;
  const hoveredTarget = linkingNode ? link?.hovered ?? null : pendingNode && hoverId !== pendingNode.id && nodeById.get(hoverId ?? "") && compatibleProps(pendingNode.type, nodeById.get(hoverId!)!.type).length ? hoverId : null;
  const shownPorts = useMemo(() => {
    const result = new Map<string, string[]>();
    for (const node of graph.nodes) {
      const reveal = hoveredTarget === node.id && NODE_MAP[activeFrom?.type ?? ""]?.outputs === "number";
      result.set(node.id, visiblePortsForNode(node, graph.connections, reveal).map((prop) => prop.name));
    }
    return result;
  }, [graph.nodes, graph.connections, hoveredTarget, activeFrom]);
  const wireGeometries = useMemo(
    () => getWireGeometries(graph.connections, nodeById, offsetMap, labelsVisible || hoveredTarget ? shownPorts : undefined, view.scale),
    [graph.connections, nodeById, offsetMap, shownPorts, view.scale, labelsVisible, hoveredTarget],
  );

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
      const next = additive ? [...new Set([...selectedIds, ...hits])] : hits;
      onSelect(next);
      if (Math.hypot(end.x - start.x, end.y - start.y) > 3 && next.length) setMarqueeFrame(next);
      setMarquee(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const finishTarget = (fromId: string, toId: string, clientX: number, clientY: number, target: Element | null, channel?: string) => {
    const from = nodeById.get(fromId), to = nodeById.get(toId), root = rootRef.current;
    if (!from || !to || !root) return;
    const options = compatiblePropsForNode(graph, from.type, to);
    const occupied = new Set(graph.connections.filter((c) => c.to === toId).map((c) => c.property));
    const port = target?.closest<HTMLElement>("[data-param-port]")?.dataset.paramPort;
    if (to.type === "Blend" && NODE_MAP[from.type]?.outputs === "figure") {
      const chosen = port && !occupied.has(port) && options.some((prop) => prop.name === port)
        ? port
        : nextBlendInputProperty(graph.connections, toId);
      onAddConnection(fromId, toId, chosen, channel);
      onPendingLinkChange(null);
    } else if (port && options.some((prop) => prop.name === port)) {
      onAddConnection(fromId, toId, port, channel);
      onPendingLinkChange(null);
    } else if (options.length === 1) {
      onAddConnection(fromId, toId, options[0].name, channel);
      onPendingLinkChange(null);
    } else {
      const rect = root.getBoundingClientRect();
      setTargetMenu({ from: fromId, to: toId, x: clientX - rect.left, y: clientY - rect.top, channel });
    }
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
        finishTarget(pendingLink.from, node.id, event.clientX, event.clientY, event.target as Element, pendingLink.channel);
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

  const beginLink = (event: ReactPointerEvent, node: GraphNode, channel?: string) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    setWireMenu(null);
    setTargetMenu(null);
    cancelLink.current();
    const origin = toWorld(event.clientX, event.clientY);
    setLink({ from: node.id, cursor: origin, hovered: null, channel });

    const findTarget = (clientX: number, clientY: number): string | null => {
      const el = document.elementFromPoint(clientX, clientY);
      const target = el?.closest("[data-node-id]") as HTMLElement | null;
      return compatibleTarget(node.id, target?.dataset.nodeId ?? null);
    };
    const onMove = (moveEvent: PointerEvent) => {
      const cursor = toWorld(moveEvent.clientX, moveEvent.clientY);
      setLink({ from: node.id, cursor, hovered: findTarget(moveEvent.clientX, moveEvent.clientY), channel });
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
        finishTarget(node.id, hovered, upEvent.clientX, upEvent.clientY, document.elementFromPoint(upEvent.clientX, upEvent.clientY), channel);
      } else {
        onPendingLinkChange({ from: node.id, point, channel });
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

  const beginFrameDrag = (event: ReactPointerEvent, ids: string[]) => {
    if (event.button !== 0 || (event.target as Element).closest("button, input")) return;
    event.preventDefault(); event.stopPropagation();
    onSelect(ids);
    const startX = event.clientX, startY = event.clientY;
    setDragOffset({ ids, dx: 0, dy: 0 });
    const move = (e: PointerEvent) => setDragOffset({ ids, dx: (e.clientX - startX) / viewRef.current.scale, dy: (e.clientY - startY) / viewRef.current.scale });
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      setDragOffset(null);
      let dx = (e.clientX - startX) / viewRef.current.scale, dy = (e.clientY - startY) / viewRef.current.scale;
      if (snap) { dx = Math.round(dx / 13) * 13; dy = Math.round(dy / 13) * 13; }
      if (dx || dy) onMoveNodes(ids, dx, dy);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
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

  const openAtDoubleClick = (event: ReactMouseEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest("[data-node-id], [data-wire], [data-wire-label], [data-graph-frame], [data-wire-menu], [data-wire-actions], [data-wire-insert-menu], [data-target-menu], [data-node-menu], button, input, select, textarea, a")) return;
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
      setTargetMenu({ from: fromId, to: node.id, x: event.clientX - rect.left, y: event.clientY - rect.top, channel: link?.channel ?? pendingLink?.channel });
      return;
    }
    setWireMenu(null);
    setTargetMenu(null);
    onOpenProperties(node.id);
  };


  const zoomBy = (direction: 1 | -1) => {
    const root = rootRef.current;
    if (!root) return;
    const cx = root.clientWidth / 2;
    const cy = root.clientHeight / 2;
    const scale = stepGraphZoom(view.scale, direction);
    const worldX = (cx - view.x) / view.scale;
    const worldY = (cy - view.y) / view.scale;
    onViewChange({ scale, x: cx - worldX * scale, y: cy - worldY * scale });
  };

  const wireMenuConnection = wireMenu ? graph.connections.find((c) => c.id === wireMenu.id) : null;
  const wireMenuFrom = wireMenuConnection ? nodeById.get(wireMenuConnection.from) : undefined;
  const wireMenuTo = wireMenuConnection ? nodeById.get(wireMenuConnection.to) : undefined;
  const wireMenuProps = wireMenuConnection && wireMenuFrom && wireMenuTo
    ? compatiblePropsForNode(graph, wireMenuFrom.type, wireMenuTo, wireMenuConnection.id)
    : [];
  const targetMenuFrom = targetMenu ? nodeById.get(targetMenu.from) : undefined;
  const targetMenuTo = targetMenu ? nodeById.get(targetMenu.to) : undefined;
  const targetMenuProps = targetMenu && targetMenuFrom && targetMenuTo
    ? compatiblePropsForNode(graph, targetMenuFrom.type, targetMenuTo)
    : [];

  const displayMembers = (ids: string[]) => graph.nodes
    .filter((node) => ids.includes(node.id))
    .map((node) => ({ ...node, x: node.x + (offsetMap.get(node.id)?.x ?? 0), y: node.y + (offsetMap.get(node.id)?.y ?? 0) }));
  const selectionNodes = displayMembers(selectedIds);
  const rememberedNodes = displayMembers(marqueeFrame);
  const sameMembers = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const savedSelection = (graph.frames ?? []).some((frame) => sameMembers(frameContents(graph, frame.id), selectedIds));
  const savedRemembered = (graph.frames ?? []).some((frame) => sameMembers(frameContents(graph, frame.id), rememberedNodes.map((node) => node.id)));
  const selectionBox = (selectionNodes.length >= 2 || (selectionNodes.length >= 1 && (Boolean(selectionLabel) || sameMembers(marqueeFrame, selectedIds)))) && !savedSelection ? selectionNodes : [];
  const rememberedBox = rememberedNodes.length && !savedRemembered && !sameMembers(rememberedNodes.map((node) => node.id), selectedIds) ? rememberedNodes : [];
  const selectionFrame = (members: GraphNode[], active: boolean) => {
    if (!members.length) return null;
    const ids = members.map((node) => node.id), pad = 28;
    const left = Math.min(...members.map((node) => node.x - nodeBox(node).w / 2)) - pad;
    const right = Math.max(...members.map((node) => node.x + nodeBox(node).w / 2)) + pad;
    const top = Math.min(...members.map((node) => node.y - nodeBox(node).h / 2)) - pad;
    const bottom = Math.max(...members.map((node) => node.y + nodeBox(node).h / 2)) + pad;
    const selectionDisabled = isGroupBypassed(graph, selectionBypassKey(ids), ids);
    return <div data-group-box data-frame-active={active} className="pointer-events-none absolute z-[2] rounded-[28px] border border-dashed border-[var(--accent)]/40 bg-[var(--accent)]/[0.015]" style={{ left, top, width: right - left, height: bottom - top }}>
      {["top", "bottom", "left", "right"].map((edge) => <div key={edge} data-selection-frame-edge={edge} className="pointer-events-auto absolute" style={edge === "top" ? { left: 0, right: 0, top: -4, height: 8 } : edge === "bottom" ? { left: 0, right: 0, bottom: -4, height: 8 } : edge === "left" ? { left: -4, top: 0, bottom: 0, width: 8 } : { right: -4, top: 0, bottom: 0, width: 8 }} onPointerDown={(event) => beginFrameDrag(event, ids)} />)}
      <div data-selection-frame-header className="pointer-events-auto absolute -top-8 left-2 flex items-center gap-2 whitespace-nowrap rounded border border-[var(--accent)]/25 bg-[#101713]/95 px-2 py-1 text-[11px] text-white/80" onPointerDown={(event) => beginFrameDrag(event, ids)}>
        <span>{active && selectionLabel ? selectionLabel : "Область выделения"}</span>
        <button type="button" aria-label={selectionDisabled ? "Восстановить узлы области" : "Выключить узлы области"} title={selectionDisabled ? "Восстановить прежнее состояние узлов" : "Выключить узлы области"} aria-pressed={selectionDisabled} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onToggleGroup(ids); }}><Icon name={selectionDisabled ? "eyeOff" : "eye"} size={13} /></button>
        <button type="button" aria-label="Удалить узлы области" title="Удалить узлы области" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onDeleteGroup(ids); }}><Icon name="trash" size={13} /></button>
        <button type="button" aria-label="Дублировать область" title="Дублировать область" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onDuplicateGroup(ids); }}><Icon name="copy" size={13} /></button>
        {active && <button type="button" data-create-frame className="rounded border border-white/15 px-1 text-[11px] text-white/80" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onCreateFrame(ids); setMarqueeFrame([]); }}>В рамку</button>}
        <button type="button" aria-label="Снять выделение области" title="Убрать область, оставив узлы" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); if (active) onSelect([]); setMarqueeFrame([]); }}>×</button>
      </div>
    </div>;
  };

  // Nested frame headers can occupy the same row; move later headers up rather than hiding their buttons.
  const headerOffsets = new Map<string, number>();
  const occupiedHeaders: { left: number; right: number; top: number; bottom: number }[] = [];
  const frameHeaders = (graph.frames ?? []).map((frame) => {
    const nodes = displayMembers(frame.nodeIds);
    if (!nodes.length) return null;
    const left = Math.min(...nodes.map((node) => node.x - nodeBox(node).w / 2)) - 28;
    const right = Math.max(...nodes.map((node) => node.x + nodeBox(node).w / 2)) + 28;
    const top = Math.min(...nodes.map((node) => node.y - nodeBox(node).h / 2)) - 28;
    const bottom = Math.max(...nodes.map((node) => node.y + nodeBox(node).h / 2)) + 28;
    return { frame, left, top, area: (right - left) * (bottom - top) };
  }).filter((item): item is NonNullable<typeof item> => item !== null).sort((a, b) => b.area - a.area);
  for (const item of frameHeaders) {
    let offset = -32;
    const left = item.left + 8, right = left + Math.max(230, item.frame.label.length * 7 + 120);
    while (occupiedHeaders.some((rect) => left < rect.right && right > rect.left && item.top + offset < rect.bottom && item.top + offset + 30 > rect.top)) offset -= 32;
    occupiedHeaders.push({ left, right, top: item.top + offset, bottom: item.top + offset + 30 });
    headerOffsets.set(item.frame.id, offset);
  }

  const tempWirePath = (from: GraphNode, to: Vec2, channel?: string) => {
    const channels = isMultiOutputNode(from.type) ? nodeOutputChannels(from) : [];
    const index = channels.length ? Math.max(0, channels.findIndex((item) => item.id === (channel ?? channels[0].id))) : -1;
    const anchor = index < 0 ? undefined : { x: from.x + nodeBox(from).w / 2, y: from.y - nodeBox(from).h / 2 + (from.type === "OSC Hub" ? 54 + index * 28 : 47 + index * 24) };
    return getWireGeometry(from, { ...from, type: "Number", expanded: false, id: "__pending__", x: to.x, y: to.y, size: 0 }, undefined, undefined, undefined, 1, anchor).path;
  };
  const dragWire = linkingNode && link ? tempWirePath(linkingNode, link.cursor, link.channel) : null;
  const pendingWire = pendingNode && pendingLink ? tempWirePath(pendingNode, pendingLink.point, pendingLink.channel) : null;

  return (
    <div
      ref={rootRef}
      data-graph-canvas
      data-labels-hidden={labelsVisible ? undefined : "true"}
      className="absolute inset-0 overflow-hidden bg-[#080a09] text-white"
      onPointerDown={beginCanvasPointer}
      onContextMenu={openEmptyMenu}
      onDoubleClick={openAtDoubleClick}
      style={{ touchAction: "none", cursor: panReady ? "grab" : undefined }}
    >
      {editorBackground !== "image" && (() => {
        const step = Math.max(8, 26 * view.scale);
        const dotSize = Math.max(0.8, Math.min(1.6, 1.15 * view.scale));
        return (
          <div
            data-canvas-bg={editorBackground}
            className="pointer-events-none absolute inset-0 overflow-hidden opacity-90"
            style={
              editorBackground === "grid"
                ? {
                    backgroundImage:
                      "linear-gradient(rgba(255,255,255,0.13) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.13) 1px, transparent 1px)",
                    backgroundSize: `${step}px ${step}px`,
                    backgroundPosition: `${view.x}px ${view.y}px`,
                  }
                : {
                    backgroundImage: `radial-gradient(circle, rgba(255,255,255,0.17) ${dotSize}px, transparent ${dotSize}px)`,
                    backgroundSize: `${step}px ${step}px`,
                    backgroundPosition: `${view.x + step / 2}px ${view.y + step / 2}px`,
                  }
            }
          >
            {editorBackground === "animated" && (
              <div className="absolute inset-0 overflow-hidden">
                <span className="editor-orb editor-orb-a" />
                <span className="editor-orb editor-orb-b" />
              </div>
            )}
          </div>
        );
      })()}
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
              <path d="M0 0.4 L5.6 3 L0 5.6 z" fill="var(--accent)" />
            </marker>
            <marker id="wire-arrow-color" viewBox="0 0 6 6" refX="4.4" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0.4 L5.6 3 L0 5.6 z" fill="context-stroke" />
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
            const stroke = scene ? "var(--accent)" : post ? "#cfa3f2" : "rgba(236,240,237,0.68)";
            const colored = NODE_MAP[from.type]?.outputs === "color";
            const marker = colored ? "url(#wire-arrow-color)" : scene ? "url(#wire-arrow-scene)" : post ? "url(#wire-arrow-post)" : "url(#wire-arrow-data)";
            return (
              <g key={connection.id} data-wire data-wire-id={connection.id} data-highlighted={hoverWire === connection.id || insertionMenu?.id === connection.id ? "true" : undefined}>
                <path
                  className="wire-hit"
                  d={geometry.path}
                  onPointerDown={(event) => { lastWirePointer.current = event.pointerType; if (event.button !== 1) event.stopPropagation(); }}
                  onPointerMove={(event) => hoverConnection(connection.id, event)}
                  onPointerLeave={(event) => leaveConnection(connection.id, event)}
                  onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); openWireInsertion(connection.id, event.clientX, event.clientY); }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (lastWirePointer.current === "touch") {
                      const rect = rootRef.current?.getBoundingClientRect();
                      setWireMenu({ id: connection.id, x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
                    }
                  }}
                  onDoubleClick={(event) => { if (lastWirePointer.current !== "touch" && event.button === 0) { event.stopPropagation(); onDisconnect(connection.id); } }}
                />
                {geometry.labelAnchor && <path d={`M ${geometry.labelAnchor.x} ${geometry.labelAnchor.y} L ${geometry.midpoint.x} ${geometry.midpoint.y}`} fill="none" stroke={stroke} strokeWidth={1} opacity={0.6} pointerEvents="none" />}
                <WireLine path={geometry.path} stroke={stroke} marker={marker} sourceId={from.id} colored={colored} scene={scene} />
              </g>
            );
          })}
          {dragWire && <path d={dragWire} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" opacity={0.95} />}
          {pendingWire && <path d={pendingWire} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 6" className="soft-pulse" />}
        </svg>

        {graph.connections.map((connection) => {
          const from = nodeById.get(connection.from);
          const to = nodeById.get(connection.to);
          if (!from || !to) return null;
          const geometry = wireGeometries.get(connection.id);
          if (!geometry) return null;
          const scene = connection.accent === "scene";
          const post = connection.accent === "post";
          const color = scene ? "" : post ? "text-[#f1e4ff]" : "text-white";
          const previous = adjacentConnectionProperty(graph, connection, -1);
          const next = adjacentConnectionProperty(graph, connection, 1);
          const channels = nodeOutputChannels(from, oscStore.entries);
          const channel = channels.find((item) => item.id === (connection.channel ?? channels[0]?.id));
          const prevChannel = adjacentOutputChannel(graph, connection, -1), nextChannel = adjacentOutputChannel(graph, connection, 1);
          const arrowClass = "inline-flex items-center px-0.5 opacity-0 transition hover:!opacity-100 focus:!opacity-100 group-hover/label:opacity-60 group-focus-within/label:opacity-60 [@media(hover:none)]:opacity-60";
          const labelVisible = labelsVisible || hoverWire === connection.id || insertionMenu?.id === connection.id;
          if (!labelVisible) return null;
          return (
            <div
              key={`label-${connection.id}`}
              data-wire-label={connection.id}
              role="group"
              tabIndex={0}
              aria-label={`Связь: ${portLabel(connection.property, to.type)}`}
              onPointerDown={(event) => { lastWirePointer.current = event.pointerType; if (event.button !== 1) event.stopPropagation(); }}
              onPointerMove={(event) => hoverConnection(connection.id, event)}
              onPointerLeave={(event) => leaveConnection(connection.id, event)}
              onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); openWireInsertion(connection.id, event.clientX, event.clientY); }}
              onDoubleClick={(event) => { if (lastWirePointer.current !== "touch" && !(event.target as Element).closest("button")) { event.stopPropagation(); onDisconnect(connection.id); } }}
              onKeyDown={(event) => {
                if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
                event.preventDefault(); event.stopPropagation();
                const label = event.currentTarget.getBoundingClientRect();
                openWireInsertion(connection.id, label.left, label.bottom);
              }}
              className={`group/label absolute z-[5] whitespace-nowrap rounded bg-[#080a09] px-1 py-0.5 font-mono text-[13px] font-medium tracking-[0.01em] transition hover:bg-[#111514] ${color}`}
              style={{ left: geometry.midpoint.x, top: geometry.midpoint.y, transform: `scale(${1 / view.scale}) translate(-50%, -50%)`, transformOrigin: "top left", ...(scene ? { color: "color-mix(in srgb, var(--accent) 42%, white)" } : {}) }}
              title="ПКМ — меню связи"
            >
              {channel && <>
                <button type="button" aria-label="Предыдущий канал связи" title="Предыдущий канал" className={arrowClass} onClick={() => prevChannel && onSetConnectionChannel(connection.id, prevChannel)}>←</button>
                <span data-wire-channel>{channel.label}</span>
                <button type="button" aria-label="Следующий канал связи" title="Следующий канал" className={arrowClass} onClick={() => nextChannel && onSetConnectionChannel(connection.id, nextChannel)}>→</button>
                <span aria-hidden="true"> → </span>
              </>}
              {previous !== null && (
                <button type="button" aria-label="Предыдущее свойство связи" title="Предыдущее свойство" className={arrowClass} onClick={() => onSetConnectionProperty(connection.id, previous)}>←</button>
              )}
              <span data-wire-property className="px-0.5">{portLabel(connection.property, to.type)}</span>
              {next !== null && (
                <button type="button" aria-label="Следующее свойство связи" title="Следующее свойство" className={arrowClass} onClick={() => onSetConnectionProperty(connection.id, next)}>→</button>
              )}
            </div>
          );
        })}

        {(graph.frames ?? []).map((frame) => {
          const members = frame.nodeIds.map((id) => nodeById.get(id)).filter((node): node is GraphNode => Boolean(node)).map((node) => ({ ...node, x: node.x + (offsetMap.get(node.id)?.x ?? 0), y: node.y + (offsetMap.get(node.id)?.y ?? 0) }));
          if (!members.length) return null;
          const pad = 28, left = Math.min(...members.map((node) => node.x - nodeBox(node).w / 2)) - pad, top = Math.min(...members.map((node) => node.y - nodeBox(node).h / 2)) - pad;
          const right = Math.max(...members.map((node) => node.x + nodeBox(node).w / 2)) + pad, bottom = Math.max(...members.map((node) => node.y + nodeBox(node).h / 2)) + pad;
          const ids = frameContents(graph, frame.id);
          const groupDisabled = isGroupBypassed(graph, frameBypassKey(frame.id), ids);
          return <div key={frame.id} data-graph-frame={frame.id} onPointerDown={(event) => beginFrameDrag(event, ids)} className="absolute z-[-1] rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/[0.07]" style={{ left, top, width: right - left, height: bottom - top }}>
            <div className="absolute left-2 flex items-center gap-2 rounded bg-[#101713]/95 px-2 py-1 text-[11px] text-white/80" style={{ top: headerOffsets.get(frame.id) ?? -32 }}>
              {editingFrame?.id === frame.id ? <input autoFocus onPointerDown={(event) => event.stopPropagation()} aria-label="Подпись рамки" value={editingFrame.label} className="w-32 bg-transparent text-white outline-none" onChange={(event) => setEditingFrame({ id: frame.id, label: event.target.value })} onBlur={() => { onRenameFrame(frame.id, editingFrame.label.trim() || "Рамка"); setEditingFrame(null); }} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "Escape") { event.stopPropagation(); setEditingFrame(null); } }} /> : <span data-frame-title title="Двойной клик — подпись" onDoubleClick={(event) => { event.stopPropagation(); setEditingFrame({ id: frame.id, label: frame.label }); }}>{frame.label}</span>}
              <button type="button" onPointerDown={(event) => event.stopPropagation()} aria-label={groupDisabled ? "Восстановить узлы рамки" : "Выключить узлы рамки"} title={groupDisabled ? "Восстановить прежнее состояние узлов" : "Выключить узлы рамки"} aria-pressed={groupDisabled} onClick={(event) => { event.stopPropagation(); onToggleGroup(ids, frame.id); }}><Icon name={groupDisabled ? "eyeOff" : "eye"} size={13} /></button>
              <button type="button" onPointerDown={(event) => event.stopPropagation()} aria-label="Удалить узлы рамки" title="Удалить узлы рамки" onClick={(event) => { event.stopPropagation(); onDeleteGroup(ids); }}><Icon name="trash" size={13} /></button>
              <button type="button" onPointerDown={(event) => event.stopPropagation()} aria-label="Дублировать рамку" title="Дублировать рамку" onClick={(event) => { event.stopPropagation(); onDuplicateGroup(ids); }}><Icon name="copy" size={13} /></button>
              <button type="button" onPointerDown={(event) => event.stopPropagation()} aria-label="Отменить рамку" title="Отменить рамку, оставив узлы" onClick={(event) => { event.stopPropagation(); onDeleteFrame(frame.id); }}>×</button>
            </div>
          </div>;
        })}

        {selectionFrame(rememberedBox, false)}
        {selectionFrame(selectionBox, true)}

        {graph.nodes.map((node) => {
          const offset = offsetMap.get(node.id);
          const display = offset ? { ...node, x: node.x + offset.x, y: node.y + offset.y } : node;
          const input = node.type === "Remap" && !node.label ? graph.connections.find((connection) => connection.to === node.id && connection.property === "input") : undefined;
          const source = input && nodeById.get(input.from);
          const channels = source ? nodeOutputChannels(source, oscStore.entries) : [];
          const channel = channels.find((item) => item.id === (input?.channel ?? channels[0]?.id));
          const autoLabel = channel ? `${NODE_MAP[node.type]?.label ?? node.type} · ${channel.label}` : undefined;
          return (
            <GraphNodeCard
              viewScale={view.scale}
              showLabels={labelsVisible}
              key={node.id}
              node={display}
              selected={selectedIds.includes(node.id)}
              linkFrom={activeFrom}
              isTarget={hoveredTarget === node.id}
              connections={graph.connections}
              autoLabel={autoLabel}
              onPointerDown={beginNodeDrag}
              onDuplicate={onDuplicate}
              onReplace={onReplace}
              onToggleBypass={onToggleBypass}
              onToggleExpand={onToggleExpand}
              onNodeContext={onNodeContext}
              onStartLink={beginLink}
              onPendingChannel={(node, channel) => onPendingLinkChange({ from: node.id, point: { x: node.x + nodeBox(node).w / 2 + 40, y: node.y }, channel })}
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

      {insertionMenu && (() => {
        const connection = graph.connections.find((item) => item.id === insertionMenu.id);
        if (!connection) return null;
        const options = wireInsertionOptions(graph, connection);
        const root = rootRef.current;
        const width = root?.clientWidth || window.innerWidth;
        const height = root?.clientHeight || window.innerHeight;
        const rowHeight = height < 300 ? 30 : 38, headerHeight = 42, padding = 14;
        const rows = Math.max(1, Math.min(options.length || 1, Math.floor((height - headerHeight - padding - 16) / rowHeight)));
        const columns = Math.ceil(Math.max(1, options.length) / rows);
        const menuWidth = Math.min(width, columns * 224 + padding);
        const menuHeight = headerHeight + rows * rowHeight + padding;
        const compact = (menuWidth - padding) / columns < 130;
        const left = Math.max(0, Math.min(insertionMenu.x, width - menuWidth));
        const top = Math.max(0, Math.min(insertionMenu.y, height - menuHeight));
        return (
          <div data-wire-insert-menu role="dialog" aria-label="Вставить узел в связь" className="glass-panel absolute z-40 rounded-xl p-1.5" style={{ left, top, width: menuWidth }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="flex h-10 items-center justify-between px-2 text-[13px] font-medium text-white/85"><span>Вставить в связь</span><button type="button" aria-label="Закрыть список узлов" onClick={() => setInsertionMenu(null)}><Icon name="close" size={14} /></button></div>
            <div className="grid" style={{ gridAutoFlow: "column", gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {options.map(({ def }) => <button key={def.type} type="button" data-wire-insert-type={def.type} className="flex min-w-0 items-center rounded-md px-1.5 text-left text-white/95 hover:bg-white/[0.1]" style={{ gap: compact ? 4 : 8, fontSize: compact ? 11 : 14, lineHeight: compact ? "13px" : "18px" }} onClick={() => { onInsertWireNode(connection.id, def.type); setInsertionMenu(null); }}><Icon name={def.icon} size={compact ? 12 : 16} className="shrink-0" /><span className="min-w-0" style={{ overflowWrap: "anywhere" }}>{def.label}</span></button>)}
              {!options.length && <p className="px-2 text-[13px] text-white/75">Нет подходящих узлов для этой связи</p>}
            </div>
          </div>
        );
      })()}

      {propertiesRect && createPortal(
        <svg data-panel-wire-overlay aria-hidden="true" className="pointer-events-none fixed inset-0" style={{ zIndex: 66, width: "100vw", height: "100vh", clipPath: `inset(${propertiesRect.top}px ${Math.max(0, window.innerWidth - propertiesRect.left - propertiesRect.width)}px ${Math.max(0, window.innerHeight - propertiesRect.top - propertiesRect.height)}px ${propertiesRect.left}px)` }}>
          <g transform={`translate(${(rootRef.current?.getBoundingClientRect().left ?? 0) + view.x} ${(rootRef.current?.getBoundingClientRect().top ?? 0) + view.y}) scale(${view.scale})`}>
            {graph.connections.map((connection) => {
              const from = nodeById.get(connection.from), geometry = wireGeometries.get(connection.id);
              if (!from || !geometry) return null;
              const scene = connection.accent === "scene", post = connection.accent === "post", colored = NODE_MAP[from.type]?.outputs === "color";
              const stroke = scene ? "var(--accent)" : post ? "#cfa3f2" : "rgba(236,240,237,0.68)";
              return <g key={connection.id} data-highlighted={hoverWire === connection.id || insertionMenu?.id === connection.id ? "true" : undefined} className="panel-wire">
                <WireLine path={geometry.path} stroke={stroke} marker={colored ? "url(#wire-arrow-color)" : scene ? "url(#wire-arrow-scene)" : post ? "url(#wire-arrow-post)" : "url(#wire-arrow-data)"} sourceId={from.id} colored={colored} scene={scene} />
              </g>;
            })}
            {dragWire && <path d={dragWire} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" />}
            {pendingWire && <path d={pendingWire} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 6" />}
          </g>
        </svg>, document.body
      )}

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
                <span className="font-mono">{portLabel(prop.name, wireMenuTo?.type ?? "")}</span>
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

      {targetMenu && (() => {
        const width = rootRef.current?.clientWidth || window.innerWidth;
        const height = rootRef.current?.clientHeight || window.innerHeight;
        const rowHeight = height < 300 ? 28 : 32, headerHeight = 36, footerHeight = 32, padding = 12;
        const rows = Math.max(1, Math.min(targetMenuProps.length || 1, Math.floor((height - headerHeight - footerHeight - padding - 12) / rowHeight)));
        const columns = Math.ceil(Math.max(1, targetMenuProps.length) / rows);
        const menuWidth = Math.min(width, columns * 220 + padding);
        const menuHeight = headerHeight + rows * rowHeight + footerHeight + padding;
        const compact = (menuWidth - padding) / columns < 130;
        const left = Math.max(0, Math.min(targetMenu.x, width - menuWidth));
        const top = Math.max(0, Math.min(targetMenu.y, height - menuHeight));
        return (
          <div data-target-menu role="dialog" aria-label="Выберите свойство связи" className="glass-panel absolute z-40 rounded-xl p-1.5" style={{ left, top, width: menuWidth }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="flex h-9 items-center px-2 text-[11px] text-white/50">Подключить к «{NODE_MAP[nodeById.get(targetMenu.to)?.type ?? ""]?.label ?? "узлу"}»</div>
            <div className="grid" style={{ gridAutoFlow: "column", gridTemplateRows: `repeat(${rows}, ${rowHeight}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
              {targetMenuProps.map((prop) => {
                const occupied = graph.connections.some((c) => c.to === targetMenu.to && c.property === prop.name);
                return <button key={prop.name} type="button" data-target-property={prop.name} disabled={occupied}
                  onClick={() => { onAddConnection(targetMenu.from, targetMenu.to, prop.name, targetMenu.channel); onPendingLinkChange(null); setTargetMenu(null); }}
                  className={`flex min-w-0 items-center justify-between gap-1 rounded-md px-1 text-left hover:bg-white/[0.07] ${occupied ? "cursor-not-allowed text-white/25" : "text-white/80 hover:text-white"}`}
                  style={{ fontSize: compact ? 9 : 12 }} title={occupied ? `${prop.name} · занято` : prop.name}>
                  <span className="min-w-0 truncate">{portLabel(prop.name, targetMenuTo?.type ?? "")}</span>
                  {!compact && <span className="shrink-0 font-mono text-[10px] text-white/30">{occupied ? "занято" : prop.type}</span>}
                </button>;
              })}
              {!targetMenuProps.length && <div className="px-2 text-[12px] text-white/40">Нет совместимых свойств</div>}
            </div>
            <button type="button" onClick={() => { onPendingLinkChange(null); setTargetMenu(null); }} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] text-white/55 hover:bg-white/[0.07] hover:text-white"><Icon name="close" size={12} />Отмена · Esc</button>
          </div>
        );
      })()}

      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-lg border border-white/10 bg-[#111413]/90 p-1 shadow-lg backdrop-blur">
        <button type="button" onClick={() => zoomBy(-1)} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Отдалить">
          <Icon name="minus" size={12} />
        </button>
        <span data-graph-zoom className="w-9 text-center font-mono text-[11px] text-white/50">{Math.round(view.scale * 100)}%</span>
        <button type="button" onClick={() => zoomBy(1)} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Приблизить">
          <Icon name="plus" size={12} />
        </button>
        <span className="h-3 w-px bg-white/10" />
        <button type="button" onClick={onFitView} className="grid h-6 w-6 place-items-center rounded text-white/60 transition hover:bg-white/10 hover:text-white" title="Показать весь граф (H)">
          <Icon name="home" size={12} />
        </button>
        <button
          type="button"
          data-toggle-labels
          aria-label={labelsVisible ? "Скрыть подписи узлов и связей" : "Показать подписи узлов и связей"}
          aria-pressed={labelsVisible}
          title={labelsVisible ? "Скрыть подписи узлов и связей" : "Показать подписи узлов и связей"}
          onClick={() => setLabelsOverride(!labelsVisible)}
          className={`grid h-6 w-6 place-items-center rounded transition hover:bg-white/10 ${labelsVisible ? "text-[var(--accent)]" : "text-white/60 hover:text-white"}`}
        >
          <Icon name="type" size={12} />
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
