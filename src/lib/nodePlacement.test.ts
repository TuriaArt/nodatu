import { describe, expect, it } from "vitest";
import { findNodePlacement, type PlacementRect } from "./nodePlacement";

const rect = (x: number, y: number, w = 56, h = 78): PlacementRect => ({ left: x - w / 2, right: x + w / 2, top: y - 28, bottom: y - 28 + h });
const intersects = (p: { x: number; y: number }, r: PlacementRect) => p.x + 28 > r.left && p.x - 28 < r.right && p.y + 50 > r.top && p.y - 28 < r.bottom;

describe("placement near the visible scene", () => {
  it("extends right horizontally, then uses the left when the right is unavailable", () => {
    const nodes = [rect(300, 250), rect(400, 250)];
    const right = findNodePlacement({ width: 1000, height: 600, scale: 1, nodes, panels: [] })!;
    expect(right.x).toBeGreaterThan(428); expect(right.y).toBe(250);
    const left = findNodePlacement({ width: 530, height: 600, scale: 1, nodes, panels: [{ left: 470, top: 0, right: 530, bottom: 600 }] })!;
    expect(left.x).toBeLessThan(272); expect(left.y).toBe(250);
  });
  it("starts at the exact right boundary of the visible scene at different zoom levels", () => {
    for (const scale of [0.5, 1.5, 3]) {
      const half = 28 * scale, cx = 1000, cy = 500, gap = Math.max(8, 16 * scale);
      const body = { left: cx - half, right: cx + half, top: cy - half, bottom: cy + half };
      const p = findNodePlacement({ width: 4000, height: 1800, scale, nodes: [body], sceneNodes: [body], panels: [], nodeWidth: 56 * scale, labelHeight: 26 })!;
      expect(p.x).toBeCloseTo(body.right + half + gap);
      expect(p.y).toBe(cy);
    }
  });
  it("uses the left before an off-row spot to the right, avoiding a vertical staircase", () => {
    const node = rect(400, 250);
    const panel = { left: 460, right: 800, top: 140, bottom: 360 };
    const p = findNodePlacement({ width: 800, height: 600, scale: 1, nodes: [node], panels: [panel] })!;
    expect(p.x).toBeLessThan(node.left);
    expect(p.y).toBe(250);
  });
  it("avoids the library and stays visible when falling back inside the scene", () => {
    const nodes = [rect(70, 180), rect(530, 400)];
    const library = { left: 170, top: 150, right: 370, bottom: 420 };
    const p = findNodePlacement({ width: 600, height: 600, scale: 1, nodes, panels: [library] })!;
    expect(p.x).toBeGreaterThanOrEqual(36); expect(p.x).toBeLessThanOrEqual(564);
    expect(p.y).toBeGreaterThanOrEqual(36); expect(p.y).toBeLessThanOrEqual(542);
    expect(intersects(p, library)).toBe(false);
    for (const node of nodes) expect(intersects(p, node)).toBe(false);
  });
  it("keeps an explicitly suggested link point only when it is unobstructed", () => {
    const nodes = [rect(300, 250)];
    const base = { width: 900, height: 600, scale: 1, nodes, panels: [] };
    expect(findNodePlacement({ ...base, preferred: { x: 600, y: 250 } })).toEqual({ x: 600, y: 250 });
    const fallback = findNodePlacement({ ...base, preferred: { x: 300, y: 250 } })!;
    expect(intersects(fallback, nodes[0])).toBe(false);
    expect(fallback.y).toBe(250);
  });
  it("accounts for a wide node label near panels", () => {
    const panel = { left: 500, right: 700, top: 0, bottom: 600 };
    const p = findNodePlacement({ width: 900, height: 600, scale: 1, nodes: [rect(350, 250)], panels: [panel], nodeWidth: 220 })!;
    expect(p.x + 110 <= panel.left || p.x - 110 >= panel.right).toBe(true);
  });
  it("uses visible nodes when the rest of a scene is offscreen", () => {
    const p = findNodePlacement({ width: 900, height: 600, scale: 1, nodes: [rect(-500, 250), rect(300, 250)], panels: [] })!;
    expect(p.x).toBeGreaterThan(328); expect(p.y).toBe(250);
  });
  it("prefers the right of center when equal free placements flank an obstacle", () => {
    const p = findNodePlacement({ width: 800, height: 600, scale: 1, nodes: [], panels: [{ left: 390, right: 410, top: 0, bottom: 600 }] })!;
    expect(p.x).toBeGreaterThan(400);
    expect(p.y).toBe(300);
  });
  it("places an empty project near the center and reports a completely blocked viewport", () => {
    expect(findNodePlacement({ width: 800, height: 600, scale: 1, nodes: [], panels: [] })).toEqual({ x: 400, y: 300 });
    expect(findNodePlacement({ width: 800, height: 600, scale: 1, nodes: [], panels: [{ left: 0, right: 800, top: 0, bottom: 600 }] })).toBeNull();
  });
});
