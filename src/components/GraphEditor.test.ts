import { describe, expect, it } from "vitest";
import { getWireGeometries, getWireGeometry } from "./GraphEditor";
import type { Connection, GraphNode } from "../lib/types";

const node = (id: string, x: number, y: number, expanded = false): GraphNode => ({ id, x, y, type: "Number", shape: "circle", expanded, props: {} });
const pair = (reverse = false, count = 2): Connection[] => Array.from({ length: count }, (_, i) => ({ id: `wire-${i}`, from: reverse && i % 2 ? "b" : "a", to: reverse && i % 2 ? "a" : "b", property: `p${i}` }));
const curve = (path: string) => {
  const values = path.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)!.map(Number);
  return [0, 2, 4, 6].map((i) => ({ x: values[i], y: values[i + 1] }));
};
const at = (p: { x: number; y: number }[], t: number) => {
  const u = 1 - t, weights = [u ** 3, 3 * u ** 2 * t, 3 * u * t ** 2, t ** 3];
  return { x: p.reduce((sum, point, i) => sum + point.x * weights[i], 0), y: p.reduce((sum, point, i) => sum + point.y * weights[i], 0) };
};

describe("wire routing", () => {
  it("anchors each analyzer cable to its actual output, including reverse order and dragging", () => {
    const analyzer = { ...node("z", 100, 100), type: "Audio Analysis" }, target = node("a", 500, 100);
    const connections: Connection[] = ["snare", "volume"].map((channel) => ({ id: channel, from: "z", to: "a", property: channel, channel }));
    const geometry = getWireGeometries(connections, new Map([["z", analyzer], ["a", target]]), new Map([["z", { x: 10, y: 20 }]]));
    for (const [index, channel] of ["snare", "volume"].entries()) {
      const start = curve(geometry.get(channel)!.path)[0];
      expect(start.x).toBe(162); expect(start.y).toBe(100 + 20 - 108 + 47 + [1, 6][index] * 24);
    }
  });
  it.each([.5, 1.5, 3])("anchors analyzer input badges correctly at zoom %s", (scale) => {
    const source = node("source", 0, 100), analyzer = { ...node("analyzer", 400, 100), type: "Audio Analysis" };
    const connection: Connection = { id: "gain", from: "source", to: "analyzer", property: "gain" };
    const geometry = getWireGeometries([connection], new Map([[source.id, source], [analyzer.id, analyzer]]), undefined, new Map([[analyzer.id, ["gain"]]]), scale).get("gain")!;
    const end = curve(geometry.path)[3];
    expect(end.x).toBe(400 - 52);
    expect(end.y).toBe(100 + 108 + 10 / Math.min(scale, 1));
  });
  it("leaves a single wire identical to the original route, including reverse flow", () => {
    const a = node("a", 100, 100), b = node("b", 400, 150, true), nodes = new Map([["a", a], ["b", b]]);
    for (const reverse of [false, true]) {
      const c = pair()[0]; if (reverse) [c.from, c.to] = [c.to, c.from];
      expect(getWireGeometries([c], nodes).get(c.id)).toEqual(getWireGeometry(reverse ? b : a, reverse ? a : b));
    }
  });
  it.each([[400, 100], [100, 400], [400, 320], [300, 400], [-200, 80], [90, -300]])("fans five wires without crossings for destination (%i,%i)", (x, y) => {
    const a = node("a", 0, 0), b = node("b", x, y, true), nodes = new Map([["a", a], ["b", b]]), connections = pair(true, 5);
    const geometries = getWireGeometries(connections, nodes);
    expect(new Set([...geometries.values()].map((g) => g.path)).size).toBe(5);
    const horizontal = Math.abs(x) >= Math.abs(y);
    const paths = connections.map((c, index) => { const points = curve(geometries.get(c.id)!.path); return index % 2 ? points.reverse() : points; });
    for (let t = 0; t <= 1; t += 0.05) {
      const positions = paths.map((points) => { const p = at(points, t); return horizontal ? p.y : p.x; });
      for (let i = 1; i < positions.length; i++) expect(positions[i]).toBeGreaterThan(positions[i - 1]);
    }
    const labels = [...geometries.values()].map((g) => g.midpoint.y).sort((a, b) => a - b);
    for (let i = 1; i < labels.length; i++) expect(labels[i] - labels[i - 1]).toBeCloseTo(32);
  });
  it("keeps vertical labels on their curves or connects overflow labels back to them", () => {
    for (const y of [500, -500, 50, -50]) {
      const nodes = new Map([["a", node("a", 0, 0)], ["b", node("b", 0, y)]]);
      const geometries = getWireGeometries(pair(true, 5), nodes);
      for (const geometry of geometries.values()) {
        const points = curve(geometry.path), anchor = geometry.labelAnchor ?? geometry.midpoint;
        const distance = Math.min(...Array.from({ length: 10001 }, (_, i) => {
          const p = at(points, i / 10000);
          return Math.hypot(p.x - anchor.x, p.y - anchor.y);
        }));
        expect(distance).toBeLessThan(0.1);
      }
      if (Math.abs(y) === 50) expect([...geometries.values()].some((g) => g.labelAnchor)).toBe(true);
    }
  });
  it("recalculates lanes immediately after removal and during node dragging", () => {
    const a = node("a", 0, 0), b = node("b", 300, 0), nodes = new Map([["a", a], ["b", b]]), connections = pair(false, 3);
    const first = getWireGeometries(connections, nodes);
    const pairOnly = getWireGeometries(connections.slice(0, 2), nodes);
    expect(pairOnly.get("wire-0")!.path).not.toBe(first.get("wire-0")!.path);
    expect(getWireGeometries(connections.slice(0, 1), nodes).get("wire-0")).toEqual(getWireGeometry(a, b));
    expect(getWireGeometries(connections, nodes, new Map([["b", { x: 80, y: 40 }]])).get("wire-0")!.path).not.toBe(first.get("wire-0")!.path);
  });
});
