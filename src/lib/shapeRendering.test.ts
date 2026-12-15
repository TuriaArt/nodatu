// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { GraphEvaluator, SceneRenderer } from "./engine";
import { defaultProps } from "./nodes";
import type { GraphNode } from "./types";

const frame = { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true };
function draw(props: GraphNode["props"]) {
  const node: GraphNode = { id: "circle", type: "Circle", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Circle"), ...props } };
  const fig = new GraphEvaluator().evaluate({ nodes: [node], connections: [] }, frame)[0];
  const log: { op: string; alpha: number; color: string; width?: number; join?: CanvasLineJoin }[] = [];
  const state = { globalAlpha: 1, globalCompositeOperation: "source-over", fillStyle: "", strokeStyle: "", lineWidth: 1, lineJoin: "miter" as CanvasLineJoin };
  const stack: (typeof state)[] = [];
  const context = Object.assign(state, {
    canvas: document.createElement("canvas"),
    save: () => { stack.push({ globalAlpha: state.globalAlpha, globalCompositeOperation: state.globalCompositeOperation, fillStyle: state.fillStyle, strokeStyle: state.strokeStyle, lineWidth: state.lineWidth, lineJoin: state.lineJoin }); },
    restore: () => { Object.assign(state, stack.pop()); },
    translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
    fill: () => { log.push({ op: "fill", alpha: state.globalAlpha, color: state.fillStyle }); },
    stroke: () => { log.push({ op: "stroke", alpha: state.globalAlpha, color: state.strokeStyle, width: state.lineWidth, join: state.lineJoin }); },
  });
  new SceneRenderer().draw(context as unknown as CanvasRenderingContext2D, fig, 800, 600, frame);
  return { log, context };
}
describe("2D shape rendering", () => {
  it("uses independent colors and alpha multiplied by the figure opacity", () => {
    const { log, context } = draw({ color: "#ff0000", strokeColor: "#0000ff", opacity: 50, fillOpacity: 40, strokeOpacity: 60, strokeWidth: 6 });
    expect(log).toEqual([{ op: "fill", alpha: 0.2, color: "rgb(255, 0, 0)" }, { op: "stroke", alpha: 0.3, color: "rgb(0, 0, 255)", width: 6, join: "round" }]);
    expect(context.globalAlpha).toBe(1);
  });
  it("draws a hollow outline without fill", () => {
    const { log } = draw({ fillOpacity: 0, strokeWidth: 4 });
    expect(log.map((item) => item.op)).toEqual(["stroke"]);
  });
  it.each([[0, 100], [4, 0]])("skips invisible outlines with width %s and opacity %s", (strokeWidth, strokeOpacity) => {
    const { log } = draw({ strokeWidth, strokeOpacity });
    expect(log.map((item) => item.op)).toEqual(["fill"]);
  });
});
