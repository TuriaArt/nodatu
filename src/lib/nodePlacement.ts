import type { Vec2 } from "./types";

export interface PlacementRect { left: number; top: number; right: number; bottom: number }
interface PlacementInput {
  width: number;
  height: number;
  scale: number;
  nodes: PlacementRect[];
  panels: PlacementRect[];
  sceneNodes?: PlacementRect[];
  nodeWidth?: number;
  nodeHeight?: number;
  labelHeight?: number;
  preferred?: Vec2;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const overlaps = (a: PlacementRect, b: PlacementRect, gap: number) =>
  a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;

/** Screen-space search: outside the scene to the right, left, above, below, then nearest free space. */
export function findNodePlacement({ width, height, scale, nodes, panels, sceneNodes, nodeWidth, nodeHeight, labelHeight = 22, preferred }: PlacementInput): Vec2 | null {
  const halfX = Math.max(56 * scale, nodeWidth ?? 0) / 2;
  const halfY = Math.max(56 * scale, nodeHeight ?? 0) / 2;
  const label = labelHeight;
  const gap = Math.max(8, 16 * scale);
  const margin = 8;
  const minX = margin + halfX, maxX = width - margin - halfX;
  const minY = margin + halfY, maxY = height - margin - halfY - label;
  if (maxX < minX || maxY < minY) return null;
  const visible = nodes.filter((r) => r.right > 0 && r.left < width && r.bottom > 0 && r.top < height);
  const sceneRects = (sceneNodes ?? visible).filter((r) => r.right > 0 && r.left < width && r.bottom > 0 && r.top < height);
  const scene = sceneRects.length ? {
    left: Math.min(...sceneRects.map((r) => r.left)), right: Math.max(...sceneRects.map((r) => r.right)),
    top: Math.min(...sceneRects.map((r) => r.top)), bottom: Math.max(...sceneRects.map((r) => r.bottom)),
  } : null;
  const cx = scene ? (scene.left + scene.right) / 2 : width / 2;
  const cy = scene ? (scene.top + scene.bottom - (sceneNodes ? 0 : label)) / 2 : height / 2;
  const obstacles = [...visible.map((rect) => ({ rect, gap: gap - 0.01 })), ...panels.map((rect) => ({ rect, gap: 8 }))];
  const isFree = (p: Vec2) => {
    const rect = { left: p.x - halfX, right: p.x + halfX, top: p.y - halfY, bottom: p.y + halfY + label };
    return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY && !obstacles.some(({ rect: obstacle, gap: clearance }) => overlaps(rect, obstacle, clearance));
  };
  if (preferred && isFree(preferred)) return preferred;
  const xs = new Set<number>([minX, maxX, clamp(cx, minX, maxX)]);
  for (const { rect: r, gap: clearance } of obstacles) {
    xs.add(clamp(r.left - halfX - clearance, minX, maxX));
    xs.add(clamp(r.right + halfX + clearance, minX, maxX));
  }
  // Include exact scene boundaries as preferred first positions.
  if (scene) {
    xs.add(clamp(scene.left - halfX - gap, minX, maxX));
    xs.add(clamp(scene.right + halfX + gap, minX, maxX));
  }
  const candidates: Vec2[] = [];
  for (const x of xs) {
    // For this x, subtract the forbidden y intervals. This avoids a quadratic
    // cross-product of x/y coordinates on crowded graphs.
    const blocked = obstacles
      .filter(({ rect: r, gap: clearance }) => x - halfX < r.right + clearance && x + halfX > r.left - clearance)
      .map(({ rect: r, gap: clearance }) => ({ lo: r.top - clearance - halfY - label, hi: r.bottom + clearance + halfY }))
      .filter((interval) => interval.hi > minY && interval.lo < maxY)
      .sort((a, b) => a.lo - b.lo);
    const ranges: { lo: number; hi: number }[] = [];
    let cursor = minY;
    for (const interval of blocked) {
      if (interval.lo > cursor) ranges.push({ lo: cursor, hi: Math.min(maxY, interval.lo) });
      cursor = Math.max(cursor, interval.hi);
      if (cursor >= maxY) break;
    }
    if (cursor <= maxY) ranges.push({ lo: cursor, hi: maxY });
    const preferredY = [cy, minY, maxY];
    if (scene) preferredY.push(scene.top - halfY - label - gap, scene.bottom + halfY + gap);
    for (const range of ranges) for (const target of preferredY) {
      const y = clamp(target, range.lo, range.hi);
      if (isFree({ x, y })) candidates.push({ x, y });
    }
  }
  if (!candidates.length) return null;
  const group = (p: Vec2) => {
    if (!scene) return 4;
    const besideScene = p.y >= scene.top && p.y <= scene.bottom;
    if (besideScene && p.x - halfX >= scene.right + gap - 0.01) return 0;
    if (besideScene && p.x + halfX <= scene.left - gap + 0.01) return 1;
    if (p.y + halfY + label <= scene.top - gap + 0.01) return 2;
    if (p.y - halfY >= scene.bottom + gap - 0.01) return 3;
    return 4;
  };
  const distance = (p: Vec2, g: number) => {
    if (!scene || g === 4) {
      const dx = scene ? Math.max(scene.left - p.x, 0, p.x - scene.right) : p.x - cx;
      const dy = scene ? Math.max(scene.top - p.y, 0, p.y - scene.bottom) : p.y - cy;
      return dx * dx + dy * dy + (scene ? 0.0001 * ((p.x - cx) ** 2 + (p.y - cy) ** 2) : 0);
    }
    const x = g === 0 ? scene.right + halfX + gap : g === 1 ? scene.left - halfX - gap : cx;
    const y = g === 2 ? scene.top - halfY - label - gap : g === 3 ? scene.bottom + halfY + gap : cy;
    return (p.x - x) ** 2 + (p.y - y) ** 2;
  };
  candidates.sort((a, b) => group(a) - group(b) || distance(a, group(a)) - distance(b, group(b)) || a.y - b.y || b.x - a.x);
  return candidates[0];
}
