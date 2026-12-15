import { colorCss, type GraphEvaluator, type FrameContext } from "./engine";
import type { Graph } from "./types";
import { waveSample } from "./wave";
import { NODE_MAP } from "./nodes";
import { liveAudioLevel } from "./stores";
import { fileAudioLevel } from "./audioFiles";

type Binding = { nodeId: string; property: string; text: HTMLElement; slider?: HTMLInputElement | null; figure?: boolean };
const bindings = new Set<Binding>();
const wireColors = new Set<{ nodeId: string; path: SVGPathElement }>();
const nodeColors = new Set<{ nodeId: string; element: HTMLElement }>();
const previews = new Map<string, HTMLCanvasElement>();
const histories = new Map<string, number[]>();
const analyzerMeters = new Set<{ nodeId: string; canvas: HTMLCanvasElement; root: HTMLElement }>();
const audioMeters = new Set<{ nodeId: string; label: HTMLElement; bar: HTMLElement }>();
let lastEvaluator: GraphEvaluator | null = null;

function format(value: unknown): string {
  if (typeof value === "number") return Number.isFinite(value) ? String(Math.round(value * 1000) / 1000) : "—";
  if (typeof value === "boolean") return value ? "Да" : "Нет";
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    if ("h" in value && "s" in value && "l" in value) {
      const c = value as { h: number; s: number; l: number };
      return `hsl(${Math.round(c.h)} ${Math.round(c.s)}% ${Math.round(c.l)}%)`;
    }
    if ("x" in value && "y" in value) {
      const p = value as { x: number; y: number };
      return `${Math.round(p.x * 100) / 100}, ${Math.round(p.y * 100) / 100}`;
    }
  }
  return "—";
}

function updateBinding(binding: Binding, evaluator: GraphEvaluator) {
  const value = evaluator.inspectProps(binding.nodeId)[binding.property];
  binding.text.textContent = binding.figure ? "фигура" : format(value);
  if (binding.slider && typeof value === "number") binding.slider.value = String(value);
}
export function bindLiveValue(binding: Binding): () => void {
  bindings.add(binding);
  if (lastEvaluator) updateBinding(binding, lastEvaluator);
  return () => { bindings.delete(binding); };
}

export function bindWireColor(nodeId: string, path: SVGPathElement): () => void {
  const binding = { nodeId, path };
  wireColors.add(binding);
  return () => { wireColors.delete(binding); };
}

export function bindNodeColor(nodeId: string, element: HTMLElement): () => void {
  const binding = { nodeId, element };
  nodeColors.add(binding);
  return () => { nodeColors.delete(binding); };
}

export function bindAudioMeter(nodeId: string, label: HTMLElement, bar: HTMLElement): () => void {
  const binding = { nodeId, label, bar };
  audioMeters.add(binding);
  return () => { audioMeters.delete(binding); };
}

export function bindAudioAnalyzer(nodeId: string, canvas: HTMLCanvasElement, root: HTMLElement): () => void {
  const binding = { nodeId, canvas, root };
  analyzerMeters.add(binding);
  return () => { analyzerMeters.delete(binding); };
}

export function bindNodePreview(id: string, canvas: HTMLCanvasElement): () => void {
  previews.set(id, canvas);
  return () => { if (previews.get(id) === canvas) { previews.delete(id); histories.delete(id); } };
}

function visible(canvas: HTMLCanvasElement): boolean {
  if (!canvas.isConnected) return false;
  const r = canvas.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight)) return false;
  const host = canvas.closest("[data-node-id]");
  if (!host || typeof document.elementFromPoint !== "function") return false;
  // The render window and panels can cover cards even while their bounds are on-screen.
  return [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]].some(([x, y]) => {
    const px = r.left + r.width * x, py = r.top + r.height * y;
    if (px < 0 || py < 0 || px >= window.innerWidth || py >= window.innerHeight) return false;
    const top = document.elementFromPoint(px, py);
    return top === host || (top !== null && host.contains(top));
  });
}

/** Prepare only visible expanded cards; called at most 15 times/sec by the existing renderer. */
export type FigureInspection = ((id: string, canvas: HTMLCanvasElement) => void) & { finish: () => void };

export function inspectFrame(evaluator: GraphEvaluator, graph: Graph, frame: FrameContext): FigureInspection | null {
  lastEvaluator = evaluator;
  for (const binding of bindings) updateBinding(binding, evaluator);
  for (const { nodeId, path } of wireColors) {
    const value = evaluator.inspectValue(nodeId);
    if (value.type === "color") path.setAttribute("stroke", colorCss(value.value));
  }
  for (const { nodeId, element } of nodeColors) {
    const value = evaluator.inspectValue(nodeId);
    if (value.type === "color") element.style.backgroundColor = colorCss(value.value);
  }
  for (const meter of audioMeters) {
    const node = graph.nodes.find((item) => item.id === meter.nodeId);
    if (!node) continue;
    const { minHz: min, maxHz: max } = evaluator.inspectAudioBand(meter.nodeId);
    const level = node.props._localAudio ? fileAudioLevel(node.id, min, max) : liveAudioLevel(min, max);
    meter.label.textContent = `${Math.round(level * 100)}%`;
    meter.bar.style.width = `${level * 100}%`;
  }
  for (const meter of analyzerMeters) {
    const { values, snapshot } = evaluator.inspectAudioAnalysis(meter.nodeId);
    if (!values) continue;
    for (const channel of NODE_MAP["Audio Analysis"].outputChannels ?? []) {
      const row = meter.root.querySelector<HTMLElement>(`[data-analyzer-channel="${channel.id}"]`);
      if (!row) continue;
      const value = Math.max(0, Math.min(100, values[channel.id as keyof typeof values]));
      const bar = row.querySelector<HTMLElement>("[data-channel-bar]"), text = row.querySelector<HTMLElement>("[data-channel-value]");
      if (bar) bar.style.width = `${value}%`;
      if (text) text.textContent = `${Math.round(value)}%`;
    }
    const ctx = meter.canvas.getContext("2d");
    if (!ctx) continue;
    const w = meter.canvas.width, h = meter.canvas.height;
    const xOf = (hz: number) => Math.max(0, Math.min(w, w * Math.log(hz / 20) / Math.log(12000 / 20)));
    ctx.clearRect(0, 0, w, h);
    const zones = [[20, 250, "rgba(122,222,153,.12)", "Низкие", "lowThresh"], [250, 2000, "rgba(162,181,246,.12)", "Середина", "midThresh"], [2000, 12000, "rgba(245,189,111,.12)", "Верха", "highThresh"]] as const;
    const props = evaluator.inspectProps(meter.nodeId);
    for (const [lo, hi, color, label, threshold] of zones) {
      const x = xOf(lo), width = xOf(hi) - x;
      ctx.fillStyle = color; ctx.fillRect(x, 0, width, h);
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.font = "9px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText(label, x + 3, 2);
      const y = h * (1 - Math.max(0, Math.min(100, Number(props[threshold]) || 0)) / 100);
      ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + width, y); ctx.stroke();
    }
    if (snapshot) {
      ctx.strokeStyle = "#a3f0b0"; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const hz = 20 * Math.pow(12000 / 20, x / w);
        const index = Math.min(snapshot.frequencyData.length - 1, Math.max(0, Math.round(hz * snapshot.fftSize / snapshot.sampleRate)));
        const y = h * (1 - (snapshot.frequencyData[index] ?? 0) / 255);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const active = new Map<string, HTMLCanvasElement>();
  for (const [id, canvas] of previews) {
    if (!visible(canvas)) continue;
    const node = graph.nodes.find((item) => item.id === id);
    if (!node || !node.expanded) continue;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    if (node.type === "Wave") {
      const p = evaluator.inspectProps(id);
      const amplitude = Number(p.amplitude) || 0;
      const frequency = Number(p.frequency) || 0;
      const phase = Number(p.phase) || 0;
      const offset = Number(p.offset) || 0;
      const shape = String(p.waveform ?? "sine");
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,.2)";
      ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
      ctx.strokeStyle = "#a3f0b0"; ctx.lineWidth = 2; ctx.beginPath();
      const scale = Math.max(1, Math.abs(amplitude) + Math.abs(offset));
      for (let x = 0; x < w; x++) {
        const angle = Math.PI * 2 * (x / w * 2 + frame.time * frequency) + phase * Math.PI / 180;
        const value = offset + amplitude * waveSample(angle, shape);
        const y = h / 2 - value / scale * (h * 0.42);
        if (!x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (NODE_MAP[node.type]?.outputs === "figure") {
      active.set(id, canvas);
    } else {
      const v = evaluator.inspectValue(id);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (v.type === "number" && typeof v.value === "number" && Number.isFinite(v.value) && node.type !== "Number") {
        const samples = histories.get(id) ?? [];
        samples.push(v.value);
        if (samples.length > 90) samples.shift();
        histories.set(id, samples);
        const lo = Math.min(...samples), hi = Math.max(...samples);
        const range = Math.max(1, hi - lo);
        ctx.strokeStyle = "#a3f0b0"; ctx.lineWidth = 1.5; ctx.beginPath();
        samples.forEach((sample, index) => {
          const x = samples.length === 1 ? 0 : index * canvas.width / (samples.length - 1);
          const y = canvas.height * 0.82 - (sample - lo) / range * canvas.height * 0.65;
          if (!index) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.fillStyle = "#c8ebcf"; ctx.font = "10px sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "top";
        ctx.fillText(format(v.value), canvas.width - 4, 3, canvas.width - 8);
      } else {
        ctx.fillStyle = "#c8ebcf"; ctx.font = "13px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(format(v.value), canvas.width / 2, canvas.height / 2, canvas.width - 8);
      }
    }
  }
  if (!active.size) return null;
  const capture = (id: string, source: HTMLCanvasElement) => {
    const target = active.get(id);
    if (!target || !source.width || !source.height) return;
    const ctx = target.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.drawImage(source, 0, 0, target.width, target.height);
    active.delete(id);
  };
  capture.finish = () => {
    // A hidden/bypassed layer or an unrendered input has no canvas in this frame.
    // Never leave an old frame looking like the current output.
    for (const target of active.values()) {
      const ctx = target.getContext("2d");
      if (!ctx) continue;
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.font = "11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("Нет превью", target.width / 2, target.height / 2, target.width - 8);
    }
  };
  return capture;
}

export function clearInspection(evaluator: GraphEvaluator) { if (lastEvaluator === evaluator) lastEvaluator = null; }
