// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { bindAudioMeter, bindLiveValue, bindNodeColor, bindNodePreview, bindWireColor, clearInspection, inspectFrame } from "./liveInspection";
import { GraphEvaluator } from "./engine";
import * as stores from "./stores";
import { defaultProps } from "./nodes";
import type { Graph, GraphNode } from "./types";

const frame = { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true };
const node = (id: string, x: number, expanded = true): GraphNode => ({ id, type: "Wave", x, y: 0, shape: "circle", expanded, props: defaultProps("Wave") });

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

describe("live inspection", () => {
  it("writes the actual connected value directly to registered DOM without changing the graph", () => {
    const number: GraphNode = { ...node("number", 0), type: "Number", props: { value: 37 } };
    const circle: GraphNode = { ...node("circle", 0), type: "Circle", props: defaultProps("Circle") };
    const graph: Graph = { nodes: [number, circle], connections: [{ id: "link", from: "number", to: "circle", property: "radius" }] };
    const evaluator = new GraphEvaluator();
    evaluator.evaluate(graph, frame);
    const text = document.createElement("span"), slider = document.createElement("input");
    slider.type = "range"; slider.min = "0"; slider.max = "100";
    const unbind = bindLiveValue({ nodeId: "circle", property: "radius", text, slider });
    inspectFrame(evaluator, graph, frame);
    expect(text.textContent).toBe("37");
    expect(slider.value).toBe("37");
    expect(graph.nodes[1].props.radius).toBe(defaultProps("Circle").radius);
    unbind(); clearInspection(evaluator);
  });
  it("updates a color wire from the evaluated source, including connected inputs", () => {
    const number: GraphNode = { ...node("number", 0), type: "Number", props: { value: 0 } };
    const color: GraphNode = { ...node("color", 0), type: "Color", props: { ...defaultProps("Color"), saturation: 100, luminosity: 50 } };
    const graph: Graph = { nodes: [number, color], connections: [{ id: "hue", from: "number", to: "color", property: "hue" }] };
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const dot = document.createElement("span");
    const unbindDot = bindNodeColor("color", dot);
    const unbind = bindWireColor("color", path), evaluator = new GraphEvaluator();
    evaluator.evaluate(graph, frame); inspectFrame(evaluator, graph, frame);
    expect(path.getAttribute("stroke")).toBe("rgb(255, 0, 0)");
    expect(dot.style.backgroundColor).toBe("rgb(255, 0, 0)");
    number.props.value = 120;
    evaluator.evaluate(graph, frame); inspectFrame(evaluator, graph, frame);
    expect(path.getAttribute("stroke")).toBe("rgb(0, 255, 0)");
    expect(dot.style.backgroundColor).toBe("rgb(0, 255, 0)");
    unbind(); unbindDot(); clearInspection(evaluator);
  });
  it("meters the same preset and connected frequency band as the Audio evaluator", () => {
    const audio: GraphNode = { ...node("audio", 0), type: "Audio", props: { ...defaultProps("Audio"), bandPreset: "bass" } };
    const number: GraphNode = { ...node("number", 0), type: "Number", props: { value: 100 } };
    const graph: Graph = { nodes: [audio, number], connections: [{ id: "band", from: "number", to: "audio", property: "minFrequency" }] };
    const read = vi.spyOn(stores, "liveAudioLevel").mockReturnValue(0.4);
    const label = document.createElement("span"), bar = document.createElement("span");
    const unbind = bindAudioMeter("audio", label, bar), evaluator = new GraphEvaluator();
    evaluator.evaluate(graph, frame); inspectFrame(evaluator, graph, frame);
    expect(read).toHaveBeenLastCalledWith(100, 250);
    expect(label.textContent).toBe("40%");
    unbind(); clearInspection(evaluator);
  });

  it("draws only connected, expanded canvases inside the viewport", () => {
    const context = { clearRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const canvas = () => { const host = document.createElement("div"); host.dataset.nodeId = "host"; const el = document.createElement("canvas"); el.width = 128; el.height = 56; host.append(el); document.body.append(host); return el; };
    const inView = canvas(), offscreen = canvas(), collapsed = canvas(), occluded = canvas();
    inView.getBoundingClientRect = () => ({ left: 100, right: 228, top: 100, bottom: 156, width: 128, height: 56, x: 100, y: 100, toJSON() {} });
    offscreen.getBoundingClientRect = () => ({ left: 5000, right: 5128, top: 100, bottom: 156, width: 128, height: 56, x: 5000, y: 100, toJSON() {} });
    collapsed.getBoundingClientRect = inView.getBoundingClientRect;
    occluded.getBoundingClientRect = inView.getBoundingClientRect;
    const unbind = [bindNodePreview("visible", inView), bindNodePreview("offscreen", offscreen), bindNodePreview("collapsed", collapsed), bindNodePreview("occluded", occluded)];
    vi.spyOn(document, "elementFromPoint").mockReturnValue(inView.parentElement!);
    const graph: Graph = { nodes: [node("visible", 100), node("offscreen", 5000), node("collapsed", 100, false), node("occluded", 100)], connections: [] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    inspectFrame(evaluator, graph, frame);
    expect(context.clearRect).toHaveBeenCalledTimes(1);
    unbind.forEach((fn) => fn()); clearInspection(evaluator);
  });
  it("clears stale previews when a figure was not drawn in the current frame", () => {
    const context = { clearRect: vi.fn(), drawImage: vi.fn(), fillText: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const host = document.createElement("div"); host.dataset.nodeId = "circle";
    const canvas = document.createElement("canvas"); canvas.width = 128; canvas.height = 56; host.append(canvas); document.body.append(host);
    canvas.getBoundingClientRect = () => ({ left: 100, right: 228, top: 100, bottom: 156, width: 128, height: 56, x: 100, y: 100, toJSON() {} });
    vi.spyOn(document, "elementFromPoint").mockReturnValue(host);
    const circle: GraphNode = { ...node("circle", 0), type: "Circle", props: defaultProps("Circle") };
    const graph: Graph = { nodes: [circle], connections: [] };
    const evaluator = new GraphEvaluator(); evaluator.evaluate(graph, frame);
    const unbind = bindNodePreview("circle", canvas);
    inspectFrame(evaluator, graph, frame)?.finish();
    expect(context.clearRect).toHaveBeenCalledOnce();
    expect(context.fillText).toHaveBeenCalledWith("Нет превью", 64, 28, 120);
    unbind(); clearInspection(evaluator);
  });

});
