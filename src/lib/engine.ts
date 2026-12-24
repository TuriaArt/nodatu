import { displacePixels, maskPixels, softBloomHighlights } from "./effectPixels";
import { imagePlacement } from "./imageFit";
import type { ImageFitMode } from "./imageFit";
import { blendFigureConnections, isFigureInputProperty } from "./blendInputs";
import { NODE_MAP } from "./nodes";
import { parseOscChannels } from "./oscChannels";
import type { Connection, Graph, GraphNode } from "./types";
import { isLiveDeviceId, liveAudioLevel, liveAudioSnapshot, midiStore, readOscValue } from "./stores";
import { fileAudioLevel, fileAudioSnapshot } from "./audioFiles";
import { audioOutput, audioTarget, resolveAudioBand, smoothEnvelope, type EnvelopeState } from "./audioAnalysis";
import { analyzeAudio, type AnalyzerState, type AnalyzerValues } from "./audioAnalyzer";
import type { AudioSnapshot } from "./audioSnapshot";
import { remapValue } from "./remap";
import { waveSample } from "./wave";
import { advanceParticles, particleAlpha, particleImage, type ParticleImage, type ParticleState } from "./particles";
import { noiseField } from "./noise";
import type { NoiseOptions } from "./noise";

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export const BLEND_OPS: Record<string, GlobalCompositeOperation> = {
  normal: "source-over",
  multiply: "multiply",
  colorburn: "color-burn",
  screen: "screen",
  add: "lighter",
  overlay: "overlay",
  dissolve: "source-over",
  difference: "difference",
};

export interface FrameContext {
  time: number;
  width: number;
  height: number;
  pointer: { x: number; y: number };
  playing: boolean;
}

export interface ColorValue {
  h: number;
  s: number;
  l: number;
}

export interface PointValue {
  x: number;
  y: number;
  rot: number;
}

interface FigureBase {
  id: string;
  zindex: number;
  opacity: number;
  blend: GlobalCompositeOperation;
}

export interface ShapeFigure extends FigureBase {
  kind: "shape";
  shape: "circle" | "square" | "triangle" | "polygon";
  x: number;
  y: number;
  rot: number;
  size: number;
  color: string;
  fillOpacity: number;
  strokeColor: string;
  strokeOpacity: number;
  strokeWidth: number;
  corner: number;
  sides: number;
  origin: PointValue;
}
export interface LineFigure extends FigureBase {
  kind: "line";
  x: number;
  y: number;
  rot: number;
  length: number;
  color: string;
  strokeWidth: number;
}
export interface GridFigure extends FigureBase {
  kind: "grid";
  x: number;
  y: number;
  rot: number;
  columns: number;
  rows: number;
  spacing: number;
  color: string;
}
export interface ParticlesFigure extends FigureBase {
  kind: "particles";
  points: PointValue[];
  alphas: number[];
  colors?: string[];
  radius: number;
  color: string;
}
export interface TextFigure extends FigureBase {
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
  color: string;
}
export interface SignalFigure extends FigureBase {
  kind: "signal";
  x: number;
  y: number;
  frequency: number;
  amplitude: number;
  speed: number;
  color: string;
}
export interface NoiseFigure extends FigureBase {
  kind: "noise";
  fullFrame: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  period: number;
  harmonics: number;
  roughness: number;
  amplitude: number;
  offset: number;
  exponent: number;
  seed: number;
  mode: NoiseOptions["mode"];
  speed: number;
  color: string;
}
export interface WireFigure extends FigureBase {
  kind: "wire";
  shape: "cube" | "pyramid" | "sphere" | "plane";
  x: number;
  y: number;
  size: number;
  width: number;
  height: number;
  z: number;
  detail: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  fov: number;
  color: string;
  strokeWidth: number;
}
export interface BouncingFigure extends FigureBase {
  kind: "bouncing";
  x: number;
  y: number;
  radius: number;
  speed: number;
  bounce: number;
  color: string;
}
export interface MediaFigure extends FigureBase {
  kind: "media";
  mediaType: "image" | "video";
  x: number;
  y: number;
  rot: number;
  width: number;
  height: number;
  fitMode: ImageFitMode;
  src: string;
}
export interface PlaceholderFigure extends FigureBase {
  kind: "placeholder";
  x: number;
  y: number;
  width: number;
  label: string;
}
export interface InstancesFigure extends FigureBase {
  kind: "instances";
  child: Figure;
  points: PointValue[];
  scale: number;
  variance: number;
  seed: number;
}
export interface EffectFigure extends FigureBase {
  kind: "effect";
  effect: string;
  child: Figure | null;
  auxiliary: Figure | null;
  extraChildren?: Figure[];
  params: Record<string, number>;
  text: Record<string, string>;
  time: number;
}

export type Figure =
  | ShapeFigure
  | LineFigure
  | GridFigure
  | ParticlesFigure
  | TextFigure
  | SignalFigure
  | NoiseFigure
  | WireFigure
  | BouncingFigure
  | MediaFigure
  | PlaceholderFigure
  | InstancesFigure
  | EffectFigure;

export type StreamValue =
  | { type: "number"; value: number }
  | { type: "color"; value: ColorValue }
  | { type: "point"; value: PointValue }
  | { type: "text"; value: string }
  | { type: "figure"; value: Figure | null };

/* ------------------------------------------------------------------ helpers */

const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};
const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : fallback;
const bool = (v: unknown, fallback = false): boolean => (typeof v === "boolean" ? v : fallback);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const hash = (i: number, seed = 1): number => {
  const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const pointOf = (v: unknown): PointValue => {
  if (v && typeof v === "object") {
    const o = v as Partial<PointValue>;
    return { x: num(o.x), y: num(o.y), rot: num(o.rot) };
  }
  if (typeof v === "string") {
    const [a = "0", b = "0"] = v.split(",");
    return { x: parseFloat(a) || 0, y: parseFloat(b) || 0, rot: 0 };
  }
  return { x: 0, y: 0, rot: 0 };
};
const isColorValue = (v: unknown): v is ColorValue =>
  Boolean(v) && typeof v === "object" && "h" in (v as object) && "s" in (v as object);

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().replace("#", "");
  const full = m.length === 3 ? m.split("").map((c) => c + c).join("") : m;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const S = clamp(s, 0, 100) / 100;
  const L = clamp(l, 0, 100) / 100;
  const C = (1 - Math.abs(2 * L - 1)) * S;
  const hp = (((h % 360) + 360) % 360) / 60;
  const X = C * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) {
    r = C;
    g = X;
  } else if (hp < 2) {
    r = X;
    g = C;
  } else if (hp < 3) {
    g = C;
    b = X;
  } else if (hp < 4) {
    g = X;
    b = C;
  } else if (hp < 5) {
    r = X;
    b = C;
  } else {
    r = C;
    b = X;
  }
  const m = L - C / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function colorToRgb(v: unknown): [number, number, number] {
  if (isColorValue(v)) return hslToRgb(v.h, v.s, v.l);
  if (typeof v === "string") return hexToRgb(v) ?? [163, 240, 176];
  return [163, 240, 176];
}

function colorToHsl(v: unknown): ColorValue {
  if (isColorValue(v)) return v;
  const [r, g, b] = colorToRgb(v).map((component) => component / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const lightness = (max + min) / 2;
  if (!delta) return { h: 0, s: 0, l: lightness * 100 };
  const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: ((hue * 60) + 360) % 360, s: delta / (1 - Math.abs(2 * lightness - 1)) * 100, l: lightness * 100 };
}

export function colorCss(v: unknown, alpha = 1): string {
  const [r, g, b] = colorToRgb(v);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const blendOf = (name: unknown): GlobalCompositeOperation => BLEND_OPS[str(name, "normal")] ?? "source-over";

/* ------------------------------------------------------- output chain rules */

export function isOutputChainEnd(graph: Graph, node: GraphNode): boolean {
  const def = NODE_MAP[node.type];
  if (!def || def.outputs !== "figure") return false;
  return !graph.connections.some((c) => c.from === node.id && isFigureInputProperty(c.property));
}

export interface OutputChain {
  id: string;
  type: string;
  label: string;
  family: string;
  bypassed: boolean;
  zindex: number;
}

export function getOutputChains(graph: Graph): OutputChain[] {
  return graph.nodes
    .filter((node) => isOutputChainEnd(graph, node))
    .map((node) => {
      const def = NODE_MAP[node.type];
      return {
        id: node.id,
        type: node.type,
        label: def?.label ?? node.type,
        family: def?.family ?? "tools",
        bypassed: Boolean(node.bypassed),
        zindex: num(node.props._layerOrder, 0),
      };
    })
    .sort((a, b) => a.zindex - b.zindex);
}

export function hasRenderableOutput(graph: Graph): boolean {
  return graph.nodes.some((node) => {
    const def = NODE_MAP[node.type];
    if (!def || def.outputs !== "figure") return false;
    return !(node.bypassed && def.family === "sources");
  });
}

/* ------------------------------------------------------------- wire frames */

interface WireGeo {
  verts: number[][];
  edges: number[][];
}
const wireCache = new Map<string, WireGeo>();

export function wireGeometry(shape: WireFigure["shape"], detail: number): WireGeo {
  const d = clamp(Math.round(detail), 2, 24);
  const key = `${shape}:${d}`;
  const cached = wireCache.get(key);
  if (cached) return cached;
  const verts: number[][] = [];
  const edges: number[][] = [];
  const add = (x: number, y: number, z: number) => {
    verts.push([x, y, z]);
    return verts.length - 1;
  };
  if (shape === "cube") {
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) add(x, y, z);
    for (let i = 0; i < 8; i += 1) {
      for (let j = i + 1; j < 8; j += 1) {
        const diff = verts[i].filter((v, k) => v !== verts[j][k]).length;
        if (diff === 1) edges.push([i, j]);
      }
    }
  } else if (shape === "pyramid") {
    const base = [add(-1, -0.7, -1), add(1, -0.7, -1), add(1, -0.7, 1), add(-1, -0.7, 1)];
    const apex = add(0, 1.3, 0);
    for (let i = 0; i < 4; i += 1) {
      edges.push([base[i], base[(i + 1) % 4]]);
      edges.push([base[i], apex]);
    }
  } else if (shape === "sphere") {
    const rings = d + 1;
    const segs = (d + 1) * 2;
    const south = add(0, -1, 0);
    const index: number[][] = [];
    for (let i = 1; i < rings; i += 1) {
      const phi = -Math.PI / 2 + (Math.PI * i) / rings;
      const row: number[] = [];
      for (let j = 0; j < segs; j += 1) {
        const theta = (TAU * j) / segs;
        row.push(add(Math.cos(phi) * Math.cos(theta), Math.sin(phi), Math.cos(phi) * Math.sin(theta)));
      }
      index.push(row);
    }
    const north = add(0, 1, 0);
    for (let i = 0; i < index.length; i += 1) {
      for (let j = 0; j < segs; j += 1) {
        edges.push([index[i][j], index[i][(j + 1) % segs]]);
        if (i < index.length - 1) edges.push([index[i][j], index[i + 1][j]]);
      }
    }
    for (let j = 0; j < segs; j += 1) {
      edges.push([south, index[0][j]]);
      edges.push([north, index[index.length - 1][j]]);
    }
  } else {
    const n = d + 2;
    const index: number[][] = [];
    for (let i = 0; i < n; i += 1) {
      const row: number[] = [];
      for (let j = 0; j < n; j += 1) row.push(add(-1 + (2 * i) / (n - 1), 0, -1 + (2 * j) / (n - 1)));
      index.push(row);
    }
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (i < n - 1) edges.push([index[i][j], index[i + 1][j]]);
        if (j < n - 1) edges.push([index[i][j], index[i][j + 1]]);
      }
    }
  }
  const geo = { verts, edges };
  wireCache.set(key, geo);
  return geo;
}

export function projectWire(f: WireFigure): { x: number; y: number; z: number }[] {
  const geo = wireGeometry(f.shape, f.detail);
  const rx = f.rotX * DEG;
  const ry = f.rotY * DEG;
  const rz = f.rotZ * DEG;
  const F = 3;
  const focalScale = Math.tan(30 * DEG) / Math.tan((clamp(f.fov, 10, 170) / 2) * DEG);
  return geo.verts.map(([rawX, y, rawZ]) => {
    const x = f.shape === "plane" ? rawX * f.width / (2 * Math.max(1, f.size)) : rawX;
    const z = f.shape === "plane" ? rawZ * f.height / (2 * Math.max(1, f.size)) : rawZ;
    // World X is horizontal, Y vertical and Z points toward the camera.
    // Apply right-handed X, Y, then Z rotations before projection.
    const y1 = y * Math.cos(rx) - z * Math.sin(rx);
    const z1 = y * Math.sin(rx) + z * Math.cos(rx);
    const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
    const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
    const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
    const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
    const k = focalScale * F / Math.max(0.1, F - z2 - f.z / Math.max(1, f.size));
    return { x: x3 * k * f.size, y: y3 * k * f.size, z: z2 };
  });
}

function gridPoints(f: GridFigure): PointValue[] {
  const pts: PointValue[] = [];
  const r = f.rot * DEG;
  for (let i = 0; i < f.columns; i += 1) {
    for (let j = 0; j < f.rows; j += 1) {
      const gx = (i - (f.columns - 1) / 2) * f.spacing;
      const gy = (j - (f.rows - 1) / 2) * f.spacing;
      pts.push({ x: f.x + gx * Math.cos(r) - gy * Math.sin(r), y: f.y + gx * Math.sin(r) + gy * Math.cos(r), rot: f.rot });
    }
  }
  return pts;
}

function pointsOf(fig: Figure | null): PointValue[] | null {
  if (!fig) return null;
  if (fig.kind === "wire") return projectWire(fig).map((p) => ({ x: fig.x + p.x, y: fig.y + p.y, rot: 0 }));
  if (fig.kind === "grid") return gridPoints(fig);
  if (fig.kind === "particles") return fig.points;
  if (fig.kind === "instances") return fig.points;
  return null;
}

function phyllotaxis(count: number): PointValue[] {
  const pts: PointValue[] = [];
  const n = clamp(Math.round(count), 1, 4000);
  for (let i = 0; i < n; i += 1) {
    const r = 9 * Math.sqrt(i + 1);
    const a = i * 2.39996;
    pts.push({ x: r * Math.cos(a), y: r * Math.sin(a), rot: 0 });
  }
  return pts;
}

/* ---------------------------------------------------------- evaluator */

export class GraphEvaluator {
  private memo = new Map<string, StreamValue>();
  private visiting = new Set<string>();
  private frame: FrameContext = { time: 0, width: 1, height: 1, pointer: { x: 0, y: 0 }, playing: true };
  private byId = new Map<string, GraphNode>();
  private incoming = new Map<string, Connection[]>();
  private order = new Map<string, number>();
  private mouse = new Map<string, PointValue>();
  private particles = new Map<string, ParticleState>();
  private audioEnvelope = new Map<string, EnvelopeState>();
  private oscEnvelope = new Map<string, EnvelopeState>();
  private oscHubEnvelope = new Map<string, EnvelopeState>();
  private remapEnvelope = new Map<string, EnvelopeState>();
  private multiplyEnvelope = new Map<string, EnvelopeState>();
  private analyzerStates = new Map<string, AnalyzerState>();
  private analyzerValues = new Map<string, AnalyzerValues>();
  private analyzerSnapshots = new Map<string, AudioSnapshot | null>();
  sampler: ((figure: Figure, x: number, y: number) => number) | null = null;
  imageSampler: ((id: string, src: string) => ParticleImage | null) | null = null;

  evaluate(graph: Graph, frame: FrameContext): Figure[] {
    this.memo.clear();
    this.analyzerValues.clear();
    this.analyzerSnapshots.clear();
    this.visiting.clear();
    this.frame = frame;
    this.byId = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const id of this.particles.keys()) if (this.byId.get(id)?.type !== "Particles" || this.byId.get(id)?.bypassed) this.particles.delete(id);
    for (const id of this.audioEnvelope.keys()) if (this.byId.get(id)?.type !== "Audio") this.audioEnvelope.delete(id);
    for (const id of this.oscEnvelope.keys()) if (this.byId.get(id)?.type !== "OSC") this.oscEnvelope.delete(id);
    for (const key of this.oscHubEnvelope.keys()) {
      const nodeId = key.split(":")[0];
      if (this.byId.get(nodeId)?.type !== "OSC Hub") this.oscHubEnvelope.delete(key);
    }
    for (const id of this.remapEnvelope.keys()) if (this.byId.get(id)?.type !== "Remap") this.remapEnvelope.delete(id);
    for (const id of this.multiplyEnvelope.keys()) if (this.byId.get(id)?.type !== "Multiply") this.multiplyEnvelope.delete(id);
    for (const id of this.analyzerStates.keys()) if (this.byId.get(id)?.type !== "Audio Analysis") this.analyzerStates.delete(id);
    this.order = new Map(graph.nodes.map((n, i) => [n.id, i]));
    this.incoming.clear();
    for (const c of graph.connections) {
      const list = this.incoming.get(c.to) ?? [];
      list.push(c);
      this.incoming.set(c.to, list);
    }
    const out: Figure[] = [];
    for (const node of graph.nodes) {
      if (!isOutputChainEnd(graph, node)) continue;
      const value = this.evalNode(node.id);
      if (value.type === "figure" && value.value) out.push(value.value);
    }
    out.sort((a, b) => a.zindex - b.zindex || (this.order.get(a.id) ?? 0) - (this.order.get(b.id) ?? 0));
    return out;
  }

  /** Values from the same evaluation and frame as the main output. */
  inspectProps(id: string): Record<string, unknown> {
    const node = this.byId.get(id);
    return node ? this.props(node) : {};
  }

  inspectValue(id: string): StreamValue { return this.evalNode(id); }

  inspectAudioAnalysis(id: string): { values: AnalyzerValues | undefined; snapshot: AudioSnapshot | null } {
    this.evalNode(id);
    return { values: this.analyzerValues.get(id), snapshot: this.analyzerSnapshots.get(id) ?? null };
  }

  private evalChannel(id: string, channel?: string): StreamValue {
    const node = this.byId.get(id);
    if (node?.type === "OSC Hub") {
      const channels = parseOscChannels(node.props.channels);
      const addr = channel && channels.includes(channel) ? channel : (channel ?? channels[0]);
      if (!addr) return { type: "number", value: 0 };
      const raw = readOscValue(addr, 0) ?? 0;
      const p = this.props(node);
      const smooth = Math.max(0, num(p.smooth, 0));
      const key = `${id}:${addr}`;
      if (smooth > 0) {
        const state = smoothEnvelope(raw, this.frame.time, this.oscHubEnvelope.get(key), smooth, smooth);
        this.oscHubEnvelope.set(key, state);
        return { type: "number", value: state.value };
      }
      this.oscHubEnvelope.set(key, { value: raw, time: this.frame.time });
      return { type: "number", value: raw };
    }
    const value = this.evalNode(id);
    const def = NODE_MAP[node?.type ?? ""];
    if (!def?.outputChannels?.length) return value;
    const name = channel ?? def.outputChannels[0].id;
    const values = this.analyzerValues.get(id);
    return values && name in values ? { type: "number", value: values[name as keyof AnalyzerValues] } : { type: "number", value: 0 };
  }

  inspectAudioBand(id: string): { minHz: number; maxHz: number } {
    const p = this.inspectProps(id);
    return resolveAudioBand(str(p.bandPreset, "custom"), num(p.minFrequency, 20), num(p.maxFrequency, 2000), Boolean(this.connectionTo(id, "minFrequency")), Boolean(this.connectionTo(id, "maxFrequency")));
  }

  private evalNode(id: string): StreamValue {
    const cached = this.memo.get(id);
    if (cached) return cached;
    if (this.visiting.has(id)) return { type: "number", value: 0 };
    const node = this.byId.get(id);
    if (!node) return { type: "number", value: 0 };
    this.visiting.add(id);
    const def = NODE_MAP[node.type];
    let value: StreamValue;
    if (!def) value = { type: "number", value: 0 };
    else if (def.outputs === "figure") value = { type: "figure", value: this.buildFigure(node) };
    else value = this.stream(node);
    this.visiting.delete(id);
    this.memo.set(id, value);
    return value;
  }

  private connectionTo(nodeId: string, property: string): Connection | undefined {
    return (this.incoming.get(nodeId) ?? []).find((c) => c.property === property);
  }

  private props(node: GraphNode): Record<string, unknown> {
    const def = NODE_MAP[node.type];
    const out: Record<string, unknown> = {};
    for (const prop of def?.props ?? []) {
      const c = prop.type === "figure" ? undefined : this.connectionTo(node.id, prop.name);
      if (c) {
        const v = this.evalChannel(c.from, c.channel);
        if (v.type === prop.type && v.type !== "figure") {
          out[prop.name] = v.value;
          continue;
        }
      }
      out[prop.name] = node.props[prop.name] ?? prop.default;
    }
    return out;
  }

  private stream(node: GraphNode): StreamValue {
    const p = this.props(node);
    const t = this.frame.time;
    switch (node.type) {
      case "Number":
        return { type: "number", value: num(p.value) };
      case "Remap": {
        const target = remapValue(num(p.input), num(p.inMin), num(p.inMax, 100), num(p.outMin), num(p.outMax, 100), num(p.curve, 1), bool(p.invert), bool(p.clamp, true));
        const tau = Math.max(0, num(p.smoothing));
        const state = tau <= 0 ? { value: target, time: t } : smoothEnvelope(target, t, this.remapEnvelope.get(node.id), tau, tau);
        this.remapEnvelope.set(node.id, state);
        return { type: "number", value: state.value };
      }
      case "Multiply": {
        const target = num(p.input) * num(p.multiplier, 1) + num(p.offset);
        const tau = Math.max(0, num(p.smoothing));
        const state = tau <= 0 ? { value: target, time: t } : smoothEnvelope(target, t, this.multiplyEnvelope.get(node.id), tau, tau);
        this.multiplyEnvelope.set(node.id, state);
        return { type: "number", value: state.value };
      }
      case "Counter": {
        let v = num(p.offset) + num(p.increment) * num(p.speed) * t;
        if (bool(p.wrap, true)) v = ((v % 360) + 360) % 360;
        return { type: "number", value: v };
      }
      case "Wave":
        return {
          type: "number",
          value: num(p.offset) + num(p.amplitude) * waveSample(TAU * num(p.frequency) * t + num(p.phase) * DEG, str(p.waveform, "sine")),
        };
      case "Color":
        return {
          type: "color",
          value: {
            h: ((num(p.hue) % 360) + 360) % 360,
            s: clamp(num(p.saturation, 80), 0, 100),
            l: clamp(num(p.luminosity, 60), 0, 100),
          },
        };
      case "Color Adjust": {
        const color = colorToHsl(p.inputColor);
        return { type: "color", value: {
          h: ((color.h + num(p.hueShift)) % 360 + 360) % 360,
          s: clamp(color.s + num(p.saturationShift), 0, 100),
          l: clamp(color.l + num(p.lightnessShift), 0, 100),
        } };
      }
      case "Point":
        return { type: "point", value: { x: num(p.x), y: num(p.y), rot: num(p.rot) } };
      case "Mouse": {
        const target = { x: this.frame.pointer.x + num(p.x), y: this.frame.pointer.y + num(p.y), rot: 0 };
        const prev = this.mouse.get(node.id) ?? target;
        const k = clamp(num(p.smoothing, 20) / 100, 0, 1) * 0.9;
        const next = { x: prev.x * k + target.x * (1 - k), y: prev.y * k + target.y * (1 - k), rot: 0 };
        this.mouse.set(node.id, next);
        return { type: "point", value: next };
      }
      case "Move": {
        const base = num(p.angle) * DEG;
        const a = base + t * num(p.speed);
        return { type: "point", value: { x: num(p.x) + Math.cos(a) * 140, y: num(p.y) + Math.sin(a) * 140, rot: num(p.angle) } };
      }
      case "Audio Analysis": {
        const selected = typeof node.props._audioSource === "string" ? node.props._audioSource : "";
        const source = selected && selected !== "__live__" && selected !== "__legacy__" && !isLiveDeviceId(selected) ? this.byId.get(selected) : undefined;
        const snapshot = isLiveDeviceId(selected)
          ? liveAudioSnapshot(selected)
          : source?.type === "Audio" && !source.bypassed
            ? (source.props._localAudio === true
                ? fileAudioSnapshot(source.id)
                : isLiveDeviceId(source.props._audioSource)
                  ? liveAudioSnapshot(source.props._audioSource)
                  : liveAudioSnapshot())
            : selected && selected !== "__live__" && selected !== "__legacy__" ? null
            : selected !== "__live__" && node.props._localAudio === true ? fileAudioSnapshot(node.id) : liveAudioSnapshot();
        const result = analyzeAudio(snapshot, { gain: num(p.gain, 1), smooth: num(p.smooth, 0.15), beatSensitivity: num(p.beatSensitivity, 65), beatDecay: num(p.beatDecay, 0.22) }, t, this.analyzerStates.get(node.id));
        this.analyzerStates.set(node.id, result.state);
        this.analyzerValues.set(node.id, result.values);
        this.analyzerSnapshots.set(node.id, snapshot);
        return { type: "number", value: result.values.kick };
      }
      case "Audio": {
        const { minHz, maxHz } = resolveAudioBand(str(p.bandPreset, "custom"), num(p.minFrequency, 20), num(p.maxFrequency, 2000), Boolean(this.connectionTo(node.id, "minFrequency")), Boolean(this.connectionTo(node.id, "maxFrequency")));
        const level = node.props._localAudio === true
          ? fileAudioLevel(node.id, minHz, maxHz)
          : isLiveDeviceId(node.props._audioSource)
            ? liveAudioLevel(minHz, maxHz, node.props._audioSource)
            : liveAudioLevel(minHz, maxHz);
        const target = audioTarget(level, num(p.gain, 1), num(p.gate));
        const state = smoothEnvelope(target, t, this.audioEnvelope.get(node.id), num(p.attack, 0.03), num(p.release, 0.18));
        this.audioEnvelope.set(node.id, state);
        return { type: "number", value: audioOutput(state.value, num(p.outMin), num(p.outMax, 100)) };
      }
      case "MIDI CC": {
        const live = midiStore.values.get(`${Math.round(num(p.channel, 1))}:${Math.round(num(p.cc, 1))}`);
        return { type: "number", value: live ?? num(p.value) };
      }
      case "OSC": {
        const raw = readOscValue(str(p.address, "/tempo"), Math.max(0, Math.round(num(p.argIndex, 0))));
        let target: number;
        if (raw === null) {
          target = num(p.fallback, 0);
        } else {
          const inMin = num(p.inMin, 0);
          const inMax = num(p.inMax, 1);
          const outMin = num(p.outMin, 0);
          const outMax = num(p.outMax, 100);
          const span = inMax - inMin;
          if (Math.abs(span) < 1e-9) {
            target = raw;
          } else {
            let tNorm = (raw - inMin) / span;
            if (p.clamp === true) tNorm = Math.max(0, Math.min(1, tNorm));
            target = outMin + tNorm * (outMax - outMin);
          }
        }
        const smooth = Math.max(0, num(p.smooth, 0.05));
        if (smooth > 0) {
          const state = smoothEnvelope(target, t, this.oscEnvelope.get(node.id), smooth, smooth);
          this.oscEnvelope.set(node.id, state);
          return { type: "number", value: state.value };
        }
        this.oscEnvelope.set(node.id, { value: target, time: t });
        return { type: "number", value: target };
      }
      case "OSC Hub": {
        const first = parseOscChannels(node.props.channels)[0];
        if (!first) return { type: "number", value: 0 };
        return { type: "number", value: readOscValue(first, 0) ?? 0 };
      }
      case "Text":
        return { type: "text", value: str(p.value) };
      case "Field": {
        const input = this.connectionTo(node.id, "input");
        const sample = this.connectionTo(node.id, "sample");
        let pt: PointValue = { x: 0, y: 0, rot: 0 };
        if (sample) {
          const v = this.evalNode(sample.from);
          if (v.type === "point") pt = v.value;
        }
        let luma = 0;
        if (input && this.sampler) {
          const v = this.evalNode(input.from);
          if (v.type === "figure" && v.value) luma = this.sampler(v.value, pt.x, pt.y);
        }
        return { type: "number", value: num(p.min) + luma * (num(p.max) - num(p.min)) };
      }
      default:
        return { type: "number", value: 0 };
    }
  }

  private childOf(node: GraphNode, property = "input"): Figure | null {
    const c = this.connectionTo(node.id, property);
    if (!c) return null;
    const v = this.evalNode(c.from);
    return v.type === "figure" ? v.value : null;
  }

  private blendChildrenOf(node: GraphNode): Figure[] {
    const figures: Figure[] = [];
    for (const c of blendFigureConnections(this.incoming.get(node.id) ?? [], node.id)) {
      const v = this.evalNode(c.from);
      if (v.type === "figure" && v.value) figures.push(v.value);
    }
    return figures;
  }

  private instancePoints(node: GraphNode): PointValue[] | null {
    const c = this.connectionTo(node.id, "instance");
    if (!c) return null;
    const v = this.evalNode(c.from);
    return v.type === "figure" ? pointsOf(v.value) : null;
  }

  private buildFigure(node: GraphNode): Figure | null {
    const def = NODE_MAP[node.type];
    if (!def) return null;
    const isSource = def.family === "sources";
    if (node.bypassed) return isSource ? null : (node.type === "Blend" ? this.blendChildrenOf(node)[0] ?? null : this.childOf(node));
    const p = this.props(node);
    const base: FigureBase = {
      id: node.id,
      zindex: num(node.props._layerOrder),
      opacity: clamp(num(p.opacity, 100) / 100, 0, 1),
      blend: "source-over",
    };
    const x = num(p.x);
    const y = num(p.y);
    const rot = num(p.rot);
    let fig: Figure | null = null;

    switch (node.type) {
      case "Circle":
      case "Polygon":
        fig = {
          ...base,
          kind: "shape",
          shape: node.type === "Circle" ? "circle" : "polygon",
          x,
          y,
          rot,
          size: Math.max(0, num(node.type === "Circle" ? p.radius : p.radius, 60)),
          color: colorCss(p.color),
          fillOpacity: clamp(num(p.fillOpacity, 100), 0, 100) / 100,
          strokeColor: colorCss(p.strokeColor),
          strokeOpacity: clamp(num(p.strokeOpacity, 100), 0, 100) / 100,
          strokeWidth: Math.max(0, num(p.strokeWidth, 0)),
          corner: 0,
          sides: Math.max(3, Math.round(num(p.sides, 6))),
          origin: pointOf(p.origin),
        };
        break;
      case "Square":
        fig = {
          ...base,
          kind: "shape",
          shape: "square",
          x,
          y,
          rot,
          size: Math.max(0, num(p.side, 100) / 2),
          color: colorCss(p.color),
          fillOpacity: clamp(num(p.fillOpacity, 100), 0, 100) / 100,
          strokeColor: colorCss(p.strokeColor),
          strokeOpacity: clamp(num(p.strokeOpacity, 100), 0, 100) / 100,
          strokeWidth: Math.max(0, num(p.strokeWidth, 0)),
          corner: num(p.corner),
          sides: 4,
          origin: pointOf(p.origin),
        };
        break;
      case "Triangle":
        fig = {
          ...base,
          kind: "shape",
          shape: "triangle",
          x,
          y,
          rot,
          size: Math.max(0, num(p.side, 120) / Math.sqrt(3)),
          color: colorCss(p.color),
          fillOpacity: clamp(num(p.fillOpacity, 100), 0, 100) / 100,
          strokeColor: colorCss(p.strokeColor),
          strokeOpacity: clamp(num(p.strokeOpacity, 100), 0, 100) / 100,
          strokeWidth: Math.max(0, num(p.strokeWidth, 0)),
          corner: 0,
          sides: 3,
          origin: pointOf(p.origin),
        };
        break;
      case "Line":
        fig = { ...base, kind: "line", x, y, rot, length: num(p.length, 240), color: colorCss(p.color), strokeWidth: num(p.strokeWidth, 2) };
        break;
      case "Grid":
        fig = {
          ...base,
          kind: "grid",
          x,
          y,
          rot,
          columns: clamp(Math.round(num(p.columns, 8)), 1, 64),
          rows: clamp(Math.round(num(p.rows, 8)), 1, 64),
          spacing: num(p.spacing, 80),
          color: colorCss(p.color),
        };
        break;
      case "Particles": {
        const imageWire = this.connectionTo(node.id, "input");
        const source = imageWire ? this.childOf(node) : null;
        const image = imageWire ? (source?.kind === "media" && source.mediaType === "image" && this.imageSampler ? this.imageSampler(source.id, source.src) : null) : undefined;
        const state = advanceParticles(this.particles.get(node.id), this.frame.time, this.frame.playing, {
          x, y, rate: num(p.rate, 60), lifetime: num(p.lifetime, 3), speed: num(p.speed, 100), angle: num(p.angle, 90),
          spread: num(p.spread, 90), gravity: num(p.gravity, -30), drag: num(p.drag), turbulence: num(p.turbulence), seed: num(p.seed, 1), image, imageWidth: num(p.imageWidth, 600),
        });
        this.particles.set(node.id, state);
        const rx = clamp(num(p.cloudRotX), -360, 360) * DEG, ry = clamp(num(p.cloudRotY), -360, 360) * DEG;
        const depth = clamp(num(p.imageDepth), -2000, 2000), thickness = clamp(num(p.imageThickness), 0, 2000);
        const projected = state.particles.map((point) => {
          const z = point.image ? point.image.zBrightness * depth + point.image.zRandom * thickness : 0;
          const px = point.x - x, py = point.y - y;
          const y1 = py * Math.cos(rx) - z * Math.sin(rx), z1 = py * Math.sin(rx) + z * Math.cos(rx);
          return { point: { x: x + px * Math.cos(ry) + z1 * Math.sin(ry), y: y + y1, rot: 0 }, z: -px * Math.sin(ry) + z1 * Math.cos(ry),
            alpha: particleAlpha(point.age, point.lifetime, num(p.fadeOut)) * (point.image?.alpha ?? 1), color: point.image?.color ?? colorCss(p.color) };
        });
        if (state.particles.some((point) => point.image)) projected.sort((a, b) => a.z - b.z);
        fig = { ...base, kind: "particles", points: projected.map((point) => point.point), alphas: projected.map((point) => point.alpha), ...(state.particles.some((point) => point.image) ? { colors: projected.map((point) => point.color) } : {}), radius: clamp(num(p.radius, 4), 0, 100), color: colorCss(p.color) };
        break;
      }
      case "Type":
        fig = { ...base, kind: "text", x, y, text: str(p.value, "NodaTU"), size: num(p.size, 120), color: colorCss(p.color) };
        break;
      case "Signal":
        fig = {
          ...base,
          kind: "signal",
          x,
          y,
          frequency: num(p.frequency, 2),
          amplitude: num(p.amplitude, 200),
          speed: num(p.speed, 3),
          color: colorCss(p.color),
        };
        break;
      case "Noise":
        fig = {
          ...base,
          kind: "noise",
          fullFrame: Boolean(p.fullFrame),
          x,
          y,
          width: num(p.width, 240),
          height: num(p.height, 136),
          period: num(p.period, 80),
          harmonics: num(p.harmonics, 2),
          roughness: num(p.roughness, 0.5),
          amplitude: num(p.amplitude, 1),
          offset: num(p.offset, 0.5),
          exponent: num(p.exponent, 1),
          seed: num(p.seed, 0),
          mode: p.noiseMode === "color" || p.noiseMode === "tint" ? p.noiseMode : "monochrome",
          speed: num(p.speed, 0.4),
          color: colorCss(p.color),
        };
        break;
      case "Cube":
      case "Pyramid":
      case "Sphere":
      case "Plane":
        fig = {
          ...base,
          kind: "wire",
          shape: node.type === "Cube" ? "cube" : node.type === "Pyramid" ? "pyramid" : node.type === "Sphere" ? "sphere" : "plane",
          x,
          y,
          size: Math.max(0, num(node.type === "Plane" ? Math.max(num(p.width, 800), num(p.height, 800)) / 2 : p.size, 200)),
          width: Math.max(0, num(p.width, 800)),
          height: Math.max(0, num(p.height, 800)),
          z: num(p.z),
          detail: num(p.detail, node.type === "Plane" ? 8 : 6),
          rotX: num(p.rotX, 20),
          rotY: num(p.rotY, 30),
          rotZ: num(p.rotZ, 0),
          fov: num(p.fov, 60),
          color: colorCss(p.color),
          strokeWidth: num(p.strokeWidth, 2),
        };
        break;
      case "Bouncing":
        fig = { ...base, kind: "bouncing", x, y, radius: num(p.radius, 60), speed: num(p.speed, 4), bounce: num(p.squash, 80), color: colorCss(p.color) };
        break;
      case "Image":
      case "Video":
        fig = {
          ...base,
          kind: "media",
          mediaType: node.type === "Video" ? "video" : "image",
          x,
          y,
          rot,
          width: num(p.width, node.type === "Image" ? 800 : 400),
          height: num(p.height, 450),
          fitMode: p.fitMode === "stretch" || p.fitMode === "cover" || p.fitMode === "custom" ? p.fitMode : "fit",
          src: str(p.src ?? node.props.src),
        };
        break;
      case "ISF Parser":
        fig = { ...base, kind: "placeholder", x, y, width: 480, label: "ISF: заглушка, шейдеры пока не поддерживаются" };
        break;
      case "Geometry Transform": {
        const child = this.childOf(node);
        if (!child) return null;
        const factor = num(p.scale, 100) / 100;
        const angle = num(p.rot);
        if (child.kind === "wire") {
          fig = { ...child, id: node.id, x: child.x + x, y: child.y + y, size: child.size * factor, width: child.width * factor, height: child.height * factor, rotZ: child.rotZ + angle };
        } else if (child.kind === "grid") {
          fig = { ...child, id: node.id, x: child.x + x, y: child.y + y, spacing: child.spacing * factor, rot: child.rot + angle };
        } else if (child.kind === "instances" || child.kind === "particles") {
          const a = angle * DEG, cs = Math.cos(a), sn = Math.sin(a);
          fig = { ...child, id: node.id, points: child.points.map((point) => ({ x: x + factor * (point.x * cs - point.y * sn), y: y + factor * (point.x * sn + point.y * cs), rot: point.rot + angle })), ...(child.kind === "particles" ? { radius: Math.abs(factor) * child.radius } : {}) };
        } else fig = { ...child, id: node.id };
        break;
      }
      case "Instancing": {
        const child = this.childOf(node);
        if (!child) return null;
        // Full-canvas effects cannot be repeated per instance; pass them through.
        if (child.kind === "effect") {
          fig = child;
          break;
        }
        fig = {
          ...base,
          kind: "instances",
          child,
          points: this.instancePoints(node) ?? phyllotaxis(num(p.count, 120)),
          scale: num(p.scale, 20) / 100,
          variance: num(p.variance, 0),
          seed: 7,
        };
        break;
      }
      default: {
        if (def.family !== "effects" && def.family !== "tools") return null;
        const params: Record<string, number> = {};
        const text: Record<string, string> = {};
        for (const prop of def.props) {
          if (prop.hidden) continue;
          const v = p[prop.name];
          if (typeof v === "number") params[prop.name] = v;
          else if (typeof v === "string") text[prop.name] = v;
          else if (typeof v === "boolean") params[prop.name] = v ? 1 : 0;
        }
        if (node.type === "Blend") {
          const blendLayers = this.blendChildrenOf(node);
          if (!blendLayers.length) return null;
          fig = {
            ...base,
            opacity: 1,
            kind: "effect",
            effect: node.type,
            child: blendLayers[0],
            auxiliary: blendLayers[1] ?? null,
            ...(blendLayers.length > 2 ? { extraChildren: blendLayers.slice(2) } : {}),
            params,
            text,
            time: this.frame.time,
          };
          break;
        }
        const child = this.childOf(node);
        if (node.type !== "Post" && !child) return null;
        const auxiliaryProperty = node.type === "Mask" ? "mask" : node.type === "Displace" ? "map" : "";
        const auxiliary = auxiliaryProperty ? this.childOf(node, auxiliaryProperty) : null;
        fig = { ...base, kind: "effect", effect: node.type, child, auxiliary, params, text, time: this.frame.time };
      }
    }

    if (fig && isSource) {
      const pts = this.instancePoints(node);
      if (pts && pts.length) {
        fig = { ...base, kind: "instances", child: fig, points: pts, scale: 1, variance: 0, seed: 1 };
      }
    }
    return fig;
  }
}

/* ----------------------------------------------------------- renderer */

interface Placement {
  x: number;
  y: number;
  s: number;
}

function getFloat2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    const ctx = canvas.getContext("2d", { colorType: "float16" } as CanvasRenderingContext2DSettings);
    if (ctx) return ctx;
  } catch {
    /* Fallback to standard 8-bit 2D context when float16 is unsupported. */
  }
  return canvas.getContext("2d");
}

export class SceneRenderer {
  private pool: HTMLCanvasElement[] = [];
  private poolIndex = 0;
  private postBuffers = new Map<string, { a: HTMLCanvasElement; b: HTMLCanvasElement; flip: boolean }>();
  private trails = new Map<string, { a: HTMLCanvasElement; b: HTMLCanvasElement; flip: boolean; lastMode: string }>();
  private images = new Map<string, HTMLImageElement>();
  private particleImageCache = new WeakMap<HTMLImageElement, ParticleImage | null>();
  private videos = new Map<string, HTMLVideoElement>();
  private sampler = document.createElement("canvas");
  private bloomCanvas = document.createElement("canvas");
  private bloomBlurCanvas = document.createElement("canvas");
  private noiseCache = new Map<string, { canvas: HTMLCanvasElement; imageData: ImageData; key: string }>();

  constructor(private onMediaReady: () => void = () => undefined) {}
  /** Called immediately after a figure has been rendered, without rendering it again. */
  onFigureDrawn: ((id: string, canvas: HTMLCanvasElement) => void) | null = null;

  dispose(): void {
    for (const video of this.videos.values()) {
      video.pause();
      video.onloadeddata = null;
      video.removeAttribute("src");
      video.load();
    }
    for (const image of this.images.values()) image.onload = null;
    this.videos.clear();
    this.images.clear();
    this.trails.clear();
    this.noiseCache.clear();
  }

  render(ctx: CanvasRenderingContext2D, graph: Graph, figures: Figure[], frame: FrameContext, transparent: boolean): void {
    const { width: W, height: H } = frame;
    this.poolIndex = 0;
    this.syncMedia(graph, frame);
    const ids = new Set(graph.nodes.map((n) => n.id));
    for (const key of [...this.postBuffers.keys()]) if (!ids.has(key)) this.postBuffers.delete(key);
    for (const key of [...this.trails.keys()]) if (!ids.has(key)) this.trails.delete(key);
    for (const key of [...this.noiseCache.keys()]) if (!ids.has(key)) this.noiseCache.delete(key);
    for (const key of [...this.images.keys()]) if (!ids.has(key)) this.images.delete(key);
    for (const key of [...this.videos.keys()]) if (!ids.has(key)) {
      this.videos.get(key)?.pause();
      this.videos.delete(key);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const dpr = ctx.canvas.width / Math.max(1, W);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!transparent) {
      ctx.fillStyle = "#050607";
      ctx.fillRect(0, 0, W, H);
    }
    for (const fig of figures) this.draw(ctx, fig, W, H, frame);
  }

  sampleLuminance(figure: Figure, frame: FrameContext, sx: number, sy: number): number {
    const size = 64;
    const c = this.sampler;
    if (c.width !== size) {
      c.width = size;
      c.height = size;
    }
    const g = c.getContext("2d");
    if (!g) return 0;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.save();
    g.scale(size / frame.width, size / frame.height);
    this.draw(g, figure, frame.width, frame.height, frame);
    g.restore();
    const px = clamp(Math.round((frame.width / 2 + sx) * (size / frame.width)), 0, size - 1);
    const py = clamp(Math.round((frame.height / 2 - sy) * (size / frame.height)), 0, size - 1);
    const d = g.getImageData(px, py, 1, 1).data;
    return ((0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]) / 255) * (d[3] / 255);
  }

  /** Downsample a loaded image once; never read a full-size image on every frame. */
  sampleParticleImage(id: string, src: string): ParticleImage | null {
    const img = this.images.get(id);
    if (!src || !img || img.dataset.src !== src || !img.complete || !img.naturalWidth || !img.naturalHeight) return null;
    if (this.particleImageCache.has(img)) return this.particleImageCache.get(img) ?? null;
    const scale = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale)), height = Math.max(1, Math.round(img.naturalHeight * scale));
    let result: ParticleImage | null = null;
    try {
      const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) { ctx.drawImage(img, 0, 0, width, height); result = particleImage(width, height, ctx.getImageData(0, 0, width, height).data); }
    } catch { /* Unreadable cross-origin images cannot be sampled. */ }
    this.particleImageCache.set(img, result);
    return result;
  }

  private syncMedia(graph: Graph, frame: FrameContext): void {
    for (const node of graph.nodes) {
      if (node.type !== "Image" && node.type !== "Video") continue;
      const src = typeof node.props.src === "string" ? node.props.src : "";
      if (!src) {
        this.images.delete(node.id);
        this.videos.get(node.id)?.pause();
        this.videos.delete(node.id);
        continue;
      }
      if (node.type === "Image") {
        let img = this.images.get(node.id);
        if (!img || img.dataset.src !== src) {
          img = new Image();
          img.dataset.src = src;
          img.onload = () => this.onMediaReady();
          img.src = src;
          this.images.set(node.id, img);
        }
        continue;
      }
      let video = this.videos.get(node.id);
      if (!video || video.dataset.src !== src) {
        video?.pause();
        video = document.createElement("video");
        video.dataset.src = src;
        video.muted = true;
        video.defaultMuted = true;
        video.playsInline = true;
        video.loop = node.props.loop !== false;
        video.autoplay = false;
        video.preload = "auto";
        video.onloadeddata = () => this.onMediaReady();
        video.src = src;
        this.videos.set(node.id, video);
      }
      video.muted = true;
      video.loop = node.props.loop !== false;
      // Video is always silent; the node switch and global transport both control playback.
      const play = node.props.play !== false;
      if (node.bypassed || !play) {
        if (!video.paused) video.pause();
      } else if (frame.playing) {
        if (video.paused) void video.play().catch(() => undefined);
      } else if (!video.paused) {
        video.pause();
      }
    }
  }

  private layer(W: number, H: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
    const w = Math.max(1, Math.round(W));
    const h = Math.max(1, Math.round(H));
    let c = this.pool[this.poolIndex];
    if (!c) {
      c = document.createElement("canvas");
      this.pool[this.poolIndex] = c;
    }
    this.poolIndex += 1;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    if ("filter" in g) g.filter = "none";
    g.clearRect(0, 0, w, h);
    return { c, g };
  }

  private renderLayer(fig: Figure, W: number, H: number, frame: FrameContext): HTMLCanvasElement {
    const { c, g } = this.layer(W, H);
    this.draw(g, fig, W, H, frame);
    return c;
  }

  private blit(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, filter?: string): void {
    ctx.save();
    if (filter && "filter" in ctx) ctx.filter = filter;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, f: Figure, W: number, H: number, frame: FrameContext, at?: Placement): void {
    ctx.save();
    ctx.globalAlpha = f.opacity;
    ctx.globalCompositeOperation = f.blend;
    if (f.kind === "effect") this.effect(ctx, f, W, H, frame);
    else if (f.kind === "instances") {
      const pts = f.points;
      for (let i = 0; i < pts.length; i += 1) {
        const jitter = 1 + (f.variance / 100) * (hash(i, f.seed) - 0.5);
        this.draw(ctx, f.child, W, H, frame, { x: pts[i].x, y: pts[i].y, s: f.scale * jitter });
      }
    } else this.leaf(ctx, f, W, H, frame, at ?? { x: 0, y: 0, s: 1 });
    this.onFigureDrawn?.(f.id, ctx.canvas);
    ctx.restore();
  }

  private effect(ctx: CanvasRenderingContext2D, f: EffectFigure, W: number, H: number, frame: FrameContext): void {
    const P = f.params;
    const T = f.text;
    const L = () => (f.child ? this.renderLayer(f.child, W, H, frame) : null);
    switch (f.effect) {
      case "Blur": {
        const l = L();
        if (l) this.blit(ctx, l, `blur(${clamp(P.amount ?? 0, 0, 100)}px)`);
        return;
      }
      case "Chromatic": {
        const l = L();
        if (!l) return;
        const amount = clamp(P.amount ?? 0, 0, 80);
        const a = (P.angle ?? 0) * DEG;
        const dx = Math.cos(a) * amount * 0.6;
        const dy = Math.sin(a) * amount * 0.6;
        const isolate = (rgb: string) => {
          const { c, g } = this.layer(W, H);
          g.drawImage(l, 0, 0);
          g.globalCompositeOperation = "multiply";
          g.fillStyle = rgb;
          g.fillRect(0, 0, W, H);
          g.globalCompositeOperation = "destination-in";
          g.drawImage(l, 0, 0);
          return c;
        };
        const r = isolate("rgb(255, 0, 0)");
        const g = isolate("rgb(0, 255, 0)");
        const b = isolate("rgb(0, 0, 255)");
        const { c: out, g: o } = this.layer(W, H);
        o.globalCompositeOperation = "lighter";
        o.drawImage(r, dx, dy);
        o.drawImage(g, 0, 0);
        o.drawImage(b, -dx, -dy);
        this.blit(ctx, out);
        return;
      }
      case "Bloom": {
        const l = L();
        if (!l) return;
        const radius = clamp(P.radius ?? 0, 0, 100);
        const scale = radius >= 4 ? Math.min(0.5, 720 / Math.max(W, H)) : 1;
        const bw = Math.max(1, Math.round(W * scale));
        const bh = Math.max(1, Math.round(H * scale));
        if (this.bloomCanvas.width !== bw || this.bloomCanvas.height !== bh) {
          this.bloomCanvas.width = bw;
          this.bloomCanvas.height = bh;
        }
        const highlights = this.bloomCanvas.getContext("2d", { willReadFrequently: true });
        if (!highlights) { this.blit(ctx, l); return; }
        highlights.setTransform(1, 0, 0, 1, 0, 0);
        highlights.globalCompositeOperation = "source-over";
        highlights.globalAlpha = 1;
        if ("filter" in highlights) highlights.filter = "none";
        highlights.clearRect(0, 0, bw, bh);
        highlights.imageSmoothingEnabled = true;
        highlights.imageSmoothingQuality = "high";
        highlights.drawImage(l, 0, 0, bw, bh);
        try {
          const pixels = highlights.getImageData(0, 0, bw, bh);
          softBloomHighlights(pixels.data, clamp(P.sensitivity ?? 40, 0, 100) / 100);
          highlights.putImageData(pixels, 0, 0);
        } catch { this.blit(ctx, l); return; }
        if (this.bloomBlurCanvas.width !== bw || this.bloomBlurCanvas.height !== bh) {
          this.bloomBlurCanvas.width = bw;
          this.bloomBlurCanvas.height = bh;
        }
        const glow = getFloat2dContext(this.bloomBlurCanvas);
        if (!glow) { this.blit(ctx, l); return; }
        glow.setTransform(1, 0, 0, 1, 0, 0);
        glow.globalCompositeOperation = "source-over";
        glow.globalAlpha = 1;
        glow.clearRect(0, 0, bw, bh);
        glow.imageSmoothingEnabled = true;
        glow.imageSmoothingQuality = "high";
        const finishBlur = scale < 1 && radius > 0 ? Math.min(3.5, radius * 0.2) : 0;
        const innerRadius = finishBlur > 0 ? Math.sqrt(Math.max(0, radius * radius - finishBlur * finishBlur)) : radius;
        if ("filter" in glow) glow.filter = innerRadius > 0 ? `blur(${(innerRadius * scale).toFixed(2)}px)` : "none";
        glow.drawImage(this.bloomCanvas, 0, 0);
        if ("filter" in glow) glow.filter = "none";
        this.blit(ctx, l);
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.globalCompositeOperation = "lighter";
        if ("filter" in ctx) ctx.filter = finishBlur > 0 ? `blur(${finishBlur.toFixed(2)}px)` : "none";
        let intensity = clamp(P.intensity ?? 0, 0, 200) / 100;
        while (intensity > 0) {
          ctx.globalAlpha = Math.min(1, intensity);
          ctx.drawImage(this.bloomBlurCanvas, 0, 0, W, H);
          intensity -= 1;
        }
        if ("filter" in ctx) ctx.filter = "none";
        ctx.restore();
        return;
      }
      case "Trail": {
        const l = L();
        if (!l) return;
        const w = Math.max(1, Math.round(W));
        const h = Math.max(1, Math.round(H));
        let entry = this.trails.get(f.id);
        if (!entry) {
          entry = { a: document.createElement("canvas"), b: document.createElement("canvas"), flip: false, lastMode: "" };
          this.trails.set(f.id, entry);
        }
        const prev = entry.flip ? entry.b : entry.a;
        const next = entry.flip ? entry.a : entry.b;
        entry.flip = !entry.flip;
        const modeName = str(T.blendMode, "screen");
        const resized = prev.width !== w || prev.height !== h || next.width !== w || next.height !== h;
        if (resized) {
          prev.width = w;
          prev.height = h;
          next.width = w;
          next.height = h;
        }
        const dropHistory = resized || (entry.lastMode === "add" && modeName !== "add");
        entry.lastMode = modeName;
        const g = getFloat2dContext(next);
        if (!g) { this.blit(ctx, l); return; }
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        if ("filter" in g) g.filter = "none";
        g.clearRect(0, 0, w, h);
        const decay = clamp(P.decay ?? 80, 0, 100) / 100;
        const blur = clamp(P.blur ?? 0, 0, 40);
        if (!dropHistory && decay > 0) {
          g.imageSmoothingEnabled = true;
          g.imageSmoothingQuality = "high";
          g.globalAlpha = decay;
          if ("filter" in g) g.filter = blur > 0 ? `blur(${blur}px)` : "none";
          g.drawImage(prev, 0, 0);
          if ("filter" in g) g.filter = "none";
        }
        g.globalCompositeOperation = blendOf(T.blendMode);
        g.globalAlpha = 1;
        g.drawImage(l, 0, 0);
        g.globalCompositeOperation = "source-over";
        this.blit(ctx, next);
        if ((P.front ?? 1) > 0.5) this.blit(ctx, l);
        return;
      }
      case "Mask": {
        const l = L();
        if (!l) return;
        if (!f.auxiliary) { this.blit(ctx, l); return; }
        const mask = this.renderLayer(f.auxiliary, W, H, frame);
        const converted = this.layer(W, H);
        converted.g.drawImage(mask, 0, 0);
        try {
          const pixels = converted.g.getImageData(0, 0, converted.c.width, converted.c.height);
          maskPixels(pixels.data, T.mode ?? "alpha", (P.invert ?? 0) > 0.5);
          converted.g.putImageData(pixels, 0, 0);
        } catch { this.blit(ctx, l); return; }
        const result = this.layer(W, H);
        result.g.drawImage(l, 0, 0);
        result.g.globalCompositeOperation = "destination-in";
        result.g.drawImage(converted.c, 0, 0);
        this.blit(ctx, result.c);
        return;
      }
      case "Blend": {
        const l = L();
        if (!l) return;
        const uppers = [...(f.auxiliary ? [f.auxiliary] : []), ...(f.extraChildren ?? [])];
        if (!uppers.length) { this.blit(ctx, l); return; }
        const result = this.layer(W, H);
        result.g.drawImage(l, 0, 0);
        const mode = blendOf(T.blendMode);
        const alpha = clamp(P.opacity ?? 100, 0, 100) / 100;
        for (const extra of uppers) {
          const mark = this.poolIndex;
          const upper = this.renderLayer(extra, W, H, frame);
          result.g.globalCompositeOperation = mode;
          result.g.globalAlpha = alpha;
          result.g.drawImage(upper, 0, 0);
          this.poolIndex = mark;
        }
        this.blit(ctx, result.c);
        return;
      }
      case "Kaleido": {
        const l = L();
        if (!l) return;
        const seg = Math.max(2, Math.round(P.segments ?? 6));
        const sector = TAU / seg;
        const zoom = clamp(P.zoom ?? 100, 10, 400) / 100;
        const rot = (P.rotation ?? 0) * DEG;
        const { c, g } = this.layer(W, H);
        for (let i = 0; i < seg; i += 1) {
          g.save();
          g.translate(W / 2, H / 2);
          g.rotate(rot + i * sector);
          if (i % 2) g.scale(1, -1);
          g.beginPath();
          g.moveTo(0, 0);
          g.arc(0, 0, Math.max(W, H) * 2, -0.01, sector + 0.01);
          g.closePath();
          g.clip();
          g.scale(1 / zoom, 1 / zoom);
          g.drawImage(l, -W / 2, -H / 2);
          g.restore();
        }
        this.blit(ctx, c);
        return;
      }
      case "Retro": {
        const l = L();
        if (!l) return;
        const px = clamp(Math.round(P.pixels ?? 4), 1, 64);
        const tw = Math.max(1, Math.floor(W / px));
        const th = Math.max(1, Math.floor(H / px));
        const { c, g } = this.layer(tw, th);
        g.drawImage(l, 0, 0, tw, th);
        const levels = clamp(Math.round(P.colors ?? 12), 2, 64);
        try {
          const image = g.getImageData(0, 0, tw, th);
          for (let i = 0; i < image.data.length; i += 4) for (let channel = 0; channel < 3; channel++) image.data[i + channel] = Math.round(Math.round(image.data[i + channel] / 255 * (levels - 1)) * 255 / (levels - 1));
          g.putImageData(image, 0, 0);
        } catch { /* Cross-origin media may disallow pixel reads. */ }
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(c, 0, 0, W, H);
        ctx.restore();
        const sl = clamp(P.scanlines ?? 0, 0, 100) / 100;
        if (sl > 0) {
          ctx.save();
          ctx.fillStyle = `rgba(0, 0, 0, ${0.45 * sl})`;
          for (let yy = 0; yy < H; yy += 3) ctx.fillRect(0, yy, W, 1);
          ctx.restore();
        }
        return;
      }
      case "Displace": {
        const l = L();
        if (!l) return;
        if (!f.auxiliary) { this.blit(ctx, l); return; }
        const map = this.renderLayer(f.auxiliary, W, H, frame);
        const result = this.layer(W, H);
        try {
          const sourceContext = l.getContext("2d")!, mapContext = map.getContext("2d")!;
          const width = l.width, height = l.height;
          const source = sourceContext.getImageData(0, 0, width, height);
          const coordinates = mapContext.getImageData(0, 0, width, height);
          const pixels = result.g.createImageData(width, height);
          pixels.data.set(displacePixels(source.data, coordinates.data, width, height, clamp(P.amountX ?? 0, -400, 400), clamp(P.amountY ?? 0, -400, 400)));
          result.g.putImageData(pixels, 0, 0);
        } catch { this.blit(ctx, l); return; }
        this.blit(ctx, result.c);
        return;
      }
      case "3D Rotate": {
        const l = L();
        if (!l) return;
        const { c, g } = this.layer(W, H);
        g.translate(W / 2, H / 2);
        const zoom = clamp(P.zoom ?? 100, 10, 400) / 100;
        g.scale(zoom, zoom);
        g.rotate(-(P.rotZ ?? 0) * DEG);
        g.transform(1, 0, -Math.sin((P.rotY ?? 0) * DEG) * 0.6, Math.max(0.08, Math.cos((P.rotX ?? 0) * DEG)), 0, 0);
        g.drawImage(l, -W / 2, -H / 2);
        this.blit(ctx, c);
        return;
      }
      case "ISF Effect": {
        const l = L();
        if (l) this.blit(ctx, l);
        return;
      }
      case "Post": {
        const l = f.child ? this.renderLayer(f.child, W, H, frame) : (() => {
          const { c, g } = this.layer(W, H);
          g.drawImage(ctx.canvas, 0, 0, W, H);
          return c;
        })();
        let entry = this.postBuffers.get(f.id);
        if (!entry) {
          entry = { a: document.createElement("canvas"), b: document.createElement("canvas"), flip: false };
          this.postBuffers.set(f.id, entry);
        }
        const prev = entry.flip ? entry.b : entry.a;
        const next = entry.flip ? entry.a : entry.b;
        entry.flip = !entry.flip;
        for (const buf of [prev, next]) {
          if (buf.width !== Math.round(W) || buf.height !== Math.round(H)) {
            buf.width = Math.max(1, Math.round(W));
            buf.height = Math.max(1, Math.round(H));
          }
        }
        const g = next.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.clearRect(0, 0, W, H);
        const scale = clamp(P.scale ?? 100, 1, 200) / 100;
        g.save();
        g.translate(W / 2, H / 2);
        g.scale(scale, scale);
        g.globalCompositeOperation = blendOf(T.blendMode);
        g.globalAlpha = clamp(P.opacity ?? 60, 0, 100) / 100;
        g.drawImage(prev, -W / 2, -H / 2);
        g.restore();
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.drawImage(l, 0, 0);
        const gain = clamp(P.gain ?? 100, 0, 200) / 100;
        if (gain > 1) {
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = gain - 1;
          g.drawImage(l, 0, 0);
        } else if (gain < 1) {
          g.globalCompositeOperation = "source-atop";
          g.fillStyle = `rgba(0, 0, 0, ${1 - gain})`;
          g.fillRect(0, 0, W, H);
        }
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        this.blit(ctx, next);
        return;
      }
      default:
        return;
    }
  }

  private shapePath(ctx: CanvasRenderingContext2D, f: ShapeFigure): void {
    ctx.beginPath();
    if (f.shape === "square") {
      const h = f.size;
      const r = Math.min(f.corner, h);
      if (r <= 0) {
        ctx.rect(-h, -h, 2 * h, 2 * h);
      } else {
        ctx.moveTo(-h + r, -h);
        ctx.lineTo(h - r, -h);
        ctx.arcTo(h, -h, h, -h + r, r);
        ctx.lineTo(h, h - r);
        ctx.arcTo(h, h, h - r, h, r);
        ctx.lineTo(-h + r, h);
        ctx.arcTo(-h, h, -h, h - r, r);
        ctx.lineTo(-h, -h + r);
        ctx.arcTo(-h, -h, -h + r, -h, r);
      }
      ctx.closePath();
    } else {
      const n = f.shape === "triangle" ? 3 : f.sides;
      for (let i = 0; i < n; i += 1) {
        const a = Math.PI / 2 + (TAU * i) / n;
        const px = Math.cos(a) * f.size;
        const py = -Math.sin(a) * f.size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
  }

  private placeholder(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, label: string, s: number): void {
    const h = (width * 9) / 16;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1.5 / s;
    ctx.strokeRect(-width / 2, -h / 2, width, h);
    ctx.beginPath();
    ctx.moveTo(-width / 2, -h / 2);
    ctx.lineTo(width / 2, h / 2);
    ctx.moveTo(width / 2, -h / 2);
    ctx.lineTo(-width / 2, h / 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    ctx.font = `${12 / s}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, h / 2 + 12 / s);
    ctx.restore();
  }

  private leaf(ctx: CanvasRenderingContext2D, f: Figure, W: number, H: number, frame: FrameContext, at: Placement): void {
    const ax = at.x;
    const ay = at.y;
    const s = at.s;
    switch (f.kind) {
      case "shape": {
        ctx.save();
        ctx.translate(W / 2 + f.x + f.origin.x + ax, H / 2 - (f.y + f.origin.y) - ay);
        ctx.rotate(-f.rot * DEG);
        ctx.scale(s, s);
        this.shapePath(ctx, f);
        const baseAlpha = ctx.globalAlpha;
        if (f.fillOpacity > 0) {
          ctx.globalAlpha = baseAlpha * f.fillOpacity;
          ctx.fillStyle = f.color;
          ctx.fill();
        }
        if (f.strokeWidth > 0 && f.strokeOpacity > 0) {
          ctx.globalAlpha = baseAlpha * f.strokeOpacity;
          ctx.strokeStyle = f.strokeColor;
          ctx.lineWidth = f.strokeWidth / s;
          ctx.lineJoin = "round";
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      case "line": {
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.rotate(-f.rot * DEG);
        ctx.scale(s, s);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.strokeWidth / s;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-f.length / 2, 0);
        ctx.lineTo(f.length / 2, 0);
        ctx.stroke();
        ctx.restore();
        return;
      }
      case "grid": {
        const r = f.rot * DEG;
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.fillStyle = f.color;
        for (let i = 0; i < f.columns; i += 1) {
          for (let j = 0; j < f.rows; j += 1) {
            const gx = (i - (f.columns - 1) / 2) * f.spacing;
            const gy = (j - (f.rows - 1) / 2) * f.spacing;
            const px = gx * Math.cos(r) - gy * Math.sin(r);
            const py = gx * Math.sin(r) + gy * Math.cos(r);
            ctx.beginPath();
            ctx.arc(px * s, -py * s, 2.5, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
        return;
      }
      case "particles": {
        if (f.radius <= 0 || !f.points.length) return;
        ctx.save();
        ctx.translate(W / 2 + ax, H / 2 - ay);
        ctx.scale(s, s);
        ctx.fillStyle = f.color;
        if (!f.colors && f.alphas.every((alpha) => alpha === 1)) {
          ctx.beginPath();
          for (const point of f.points) {
            ctx.moveTo(point.x + f.radius, -point.y);
            ctx.arc(point.x, -point.y, f.radius, 0, TAU);
          }
          ctx.fill();
        } else {
          const opacity = ctx.globalAlpha;
          f.points.forEach((point, index) => {
            const alpha = f.alphas[index] ?? 1;
            if (alpha <= 0) return;
            ctx.globalAlpha = opacity * alpha;
            if (f.colors) ctx.fillStyle = f.colors[index] ?? f.color;
            ctx.beginPath();
            ctx.arc(point.x, -point.y, f.radius, 0, TAU);
            ctx.fill();
          });
        }
        ctx.restore();
        return;
      }
      case "text": {
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.scale(s, s);
        ctx.fillStyle = f.color;
        ctx.font = `${f.size}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(f.text, 0, 0);
        ctx.restore();
        return;
      }
      case "signal": {
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.scale(s, s);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2 / s;
        ctx.beginPath();
        for (let px = -W / 2; px <= W / 2; px += 4) {
          const py = f.amplitude * Math.sin(px * 0.018 * f.frequency + frame.time * f.speed);
          if (px === -W / 2) ctx.moveTo(px, -py);
          else ctx.lineTo(px, -py);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }
      case "noise": {
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.scale(s, s);
        const width = f.fullFrame ? W : Math.max(0, f.width);
        const height = f.fullFrame ? H : Math.max(0, f.height);
        if (width && height) {
          const maxArea = f.speed === 0 ? 320 * 240 : 256 * 144;
          const halfW = Math.max(2, Math.ceil(width / 2));
          const halfH = Math.max(2, Math.ceil(height / 2));
          const area = halfW * halfH;
          const down = area > maxArea ? Math.sqrt(maxArea / area) : 1;
          const rasterWidth = Math.max(2, Math.round(halfW * down));
          const rasterHeight = Math.max(2, Math.round(halfH * down));
          const tKey = f.speed === 0 ? 0 : Math.round(frame.time * f.speed * 1000);
          const key = `${rasterWidth}|${rasterHeight}|${Math.round(width)}|${Math.round(height)}|${f.period}|${f.harmonics}|${f.roughness}|${f.amplitude}|${f.offset}|${f.exponent}|${f.seed}|${f.mode}|${f.color}|${tKey}`;
          let entry = this.noiseCache.get(f.id);
          if (!entry || entry.canvas.width !== rasterWidth || entry.canvas.height !== rasterHeight) {
            const canvas = entry?.canvas ?? document.createElement("canvas");
            canvas.width = rasterWidth;
            canvas.height = rasterHeight;
            const noise = canvas.getContext("2d", { willReadFrequently: true });
            if (!noise) { ctx.restore(); return; }
            entry = { canvas, imageData: noise.createImageData(rasterWidth, rasterHeight), key: "" };
            this.noiseCache.set(f.id, entry);
          }
          if (entry.key !== key) {
            const noise = entry.canvas.getContext("2d", { willReadFrequently: true });
            if (noise) {
              noiseField(entry.imageData.data, rasterWidth, rasterHeight, { areaWidth: width, areaHeight: height, period: f.period, harmonics: f.harmonics, roughness: f.roughness, amplitude: f.amplitude, offset: f.offset, exponent: f.exponent, seed: f.seed, mode: f.mode, time: frame.time * f.speed });
              noise.putImageData(entry.imageData, 0, 0);
              if (f.mode === "tint") {
                noise.globalCompositeOperation = "multiply";
                noise.fillStyle = f.color;
                noise.fillRect(0, 0, rasterWidth, rasterHeight);
                noise.globalCompositeOperation = "source-over";
              }
              entry.key = key;
            }
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(entry.canvas, -width / 2, -height / 2, width, height);
        }
        ctx.restore();
        return;
      }
      case "wire": {
        const pts = projectWire(f);
        ctx.save();
        ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
        ctx.scale(s, s);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = f.strokeWidth / s;
        ctx.lineCap = "round";
        for (const [i, j] of wireGeometry(f.shape, f.detail).edges) {
          ctx.beginPath();
          ctx.moveTo(pts[i].x, -pts[i].y);
          ctx.lineTo(pts[j].x, -pts[j].y);
          ctx.stroke();
        }
        ctx.restore();
        return;
      }
      case "bouncing": {
        const t = frame.time * f.speed;
        const rx = Math.max(0, W / 2 - f.radius);
        const ry = Math.max(0, H / 2 - f.radius);
        const u = t - Math.floor(t);
        const tri = Math.abs((((t * 0.5) % 2) + 2) % 2 - 1) * 2 - 1;
        const px = rx * tri;
        const py = ry * (4 * u * (1 - u) * 2 - 1);
        const nearFloor = Math.max(0, 1 - (py + ry) / (ry * 0.35 + 1));
        const squash = 1 - (f.bounce / 100) * 0.35 * nearFloor;
        ctx.save();
        ctx.translate(W / 2 + f.x + ax + px * s, H / 2 - f.y - ay - py * s);
        ctx.scale(s, s * squash);
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(0, 0, f.radius, 0, TAU);
        ctx.fill();
        ctx.restore();
        return;
      }
      case "media": {
        let el: HTMLImageElement | HTMLVideoElement | undefined;
        if (f.mediaType === "image") el = this.images.get(f.id);
        else el = this.videos.get(f.id);
        const ready =
          el && (f.mediaType === "image"
            ? (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0
            : (el as HTMLVideoElement).readyState >= 2 && (el as HTMLVideoElement).videoWidth > 0);
        if (el && ready) {
          const nw = f.mediaType === "image" ? (el as HTMLImageElement).naturalWidth : (el as HTMLVideoElement).videoWidth;
          const nh = f.mediaType === "image" ? (el as HTMLImageElement).naturalHeight : (el as HTMLVideoElement).videoHeight;
          ctx.save();
          ctx.translate(W / 2 + f.x + ax, H / 2 - f.y - ay);
          ctx.rotate(-f.rot * DEG);
          if (f.mediaType === "image") {
            const r = imagePlacement(f.fitMode, nw, nh, W * s, H * s, f.width * s, f.height * s);
            if (r.dw > 0 && r.dh > 0) ctx.drawImage(el, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
          } else {
            const w = f.width * s, h = (w * nh) / nw;
            if (w > 0 && h > 0) ctx.drawImage(el, -w / 2, -h / 2, w, h);
          }
          ctx.restore();
          return;
        }
        this.placeholder(ctx, W / 2 + f.x + ax, H / 2 - f.y - ay, f.width * s, f.src ? "Loading media…" : "Import media in Properties", s);
        return;
      }
      case "placeholder": {
        this.placeholder(ctx, W / 2 + f.x + ax, H / 2 - f.y - ay, f.width * s, f.label, s);
        return;
      }
      default:
        return;
    }
  }
}
