import type { Connection, PropDef } from "./types";

const EXTRA_INPUT_RE = /^input([3-9]|[1-9]\d+)$/;

/** Maps Blend figure slot property names to 1-based layer order. */
export function blendInputIndex(property: string): number | null {
  if (property === "input") return 1;
  if (property === "overlay") return 2;
  const match = EXTRA_INPUT_RE.exec(property);
  return match ? Number(match[1]) : null;
}

/** Canonical property name for a 1-based Blend figure slot (preserving legacy input/overlay). */
export function blendInputName(index: number): string {
  if (index <= 1) return "input";
  if (index === 2) return "overlay";
  return `input${index}`;
}

export function isBlendInputProperty(property: string): boolean {
  return blendInputIndex(property) !== null;
}

/** True for any connection property that consumes an upstream figure into a layer/effect node. */
export function isFigureInputProperty(property: string): boolean {
  return (
    property === "input" ||
    property === "mask" ||
    property === "overlay" ||
    property === "map" ||
    isBlendInputProperty(property)
  );
}

export function blendInputLabel(property: string): string | null {
  const index = blendInputIndex(property);
  return index === null ? null : `Вход ${index}`;
}

export function blendInputPropDef(property: string): PropDef {
  return { name: property, type: "figure", default: "", hidden: true };
}

/** Incoming figure connections on a Blend node, ordered bottom-to-top by slot index. */
export function blendFigureConnections(connections: readonly Connection[], nodeId: string): Connection[] {
  return connections
    .filter((connection) => connection.to === nodeId && isBlendInputProperty(connection.property))
    .sort((a, b) => (blendInputIndex(a.property) ?? 0) - (blendInputIndex(b.property) ?? 0));
}

/** Lowest unoccupied 1-based figure slot property name for a Blend node. */
export function nextBlendInputProperty(connections: readonly Connection[], nodeId: string): string {
  const occupied = new Set<number>();
  for (const connection of connections) {
    if (connection.to !== nodeId) continue;
    const index = blendInputIndex(connection.property);
    if (index !== null) occupied.add(index);
  }
  let slot = 1;
  while (occupied.has(slot)) slot += 1;
  return blendInputName(slot);
}

/** Connected Blend figure slots plus the next free "+ Вход N" slot, ordered ascending. */
export function blendVisibleInputDefs(connections: readonly Connection[], nodeId: string): PropDef[] {
  const indices = new Set<number>();
  for (const connection of connections) {
    if (connection.to !== nodeId) continue;
    const index = blendInputIndex(connection.property);
    if (index !== null) indices.add(index);
  }
  const nextIndex = blendInputIndex(nextBlendInputProperty(connections, nodeId)) ?? 1;
  indices.add(nextIndex);
  return [...indices]
    .sort((a, b) => a - b)
    .map((index) => blendInputPropDef(blendInputName(index)));
}

/** Candidate figure slots for connecting or re-targeting a wire into a Blend node. */
export function blendCandidateInputDefs(
  connections: readonly Connection[],
  nodeId: string,
  excludeConnectionId?: string,
): PropDef[] {
  const occupied = new Set<number>();
  const all = new Set<number>();
  for (const connection of connections) {
    if (connection.to !== nodeId) continue;
    const index = blendInputIndex(connection.property);
    if (index === null) continue;
    all.add(index);
    if (connection.id !== excludeConnectionId) occupied.add(index);
  }
  const maxExisting = all.size ? Math.max(...all) : 0;
  const baseMax = Math.max(2, maxExisting);
  let allBaseOccupied = true;
  for (let i = 1; i <= baseMax; i += 1) {
    if (!occupied.has(i)) {
      allBaseOccupied = false;
      break;
    }
  }
  const upper = allBaseOccupied || (maxExisting >= 2 && occupied.has(maxExisting)) ? baseMax + 1 : baseMax;
  return Array.from({ length: upper }, (_, i) => blendInputPropDef(blendInputName(i + 1)));
}
