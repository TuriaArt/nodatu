import { normalizeRenderSettings, FRAME_RATIOS, FRAME_RESOLUTIONS, DISPLAY_MODES, type FrameRatio, type FrameResolution, type DisplayMode } from "./renderSettings";
import { NODE_MAP, nodeOutputChannels } from "./nodes";
import type { Connection, Graph, GraphNode, RenderSettings } from "./types";

/** Version written by NodaTU's .nod exporter. Older/unversioned formats are not assumed compatible. */
export const PROJECT_FILE_VERSION = 2;

export interface ImportedProject {
  title: string;
  settings: RenderSettings;
  graph: Graph;
}

export type ProjectImportResult =
  | { ok: true; project: ImportedProject }
  | { ok: false; error: string };

type GraphResult =
  | { ok: true; graph: Graph; skipped: number }
  | { ok: false; error: string };

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const nonEmptyString = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const finiteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const hasOwn = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const shapes = new Set(["circle", "rounded", "triangle", "hex", "diamond"]);
const fills = new Set(["green", "purple", "orange", "grey", "white", "none"]);
const accents = new Set(["scene", "post", "data"]);

function invalid(error: string): ProjectImportResult {
  return { ok: false, error };
}

function nodeError(node: unknown, nodes: Map<string, GraphNode>): string | null {
  if (!record(node) || !nonEmptyString(node.id)) return "нужен объект с непустым id";
  if (nodes.has(node.id)) return "повторяется id узла";
  if (!nonEmptyString(node.type) || !hasOwn(NODE_MAP, node.type)) return "неизвестный тип";
  if (!finiteNumber(node.x) || !finiteNumber(node.y)) return "некорректные координаты";
  if (typeof node.shape !== "string" || !shapes.has(node.shape)) return "некорректная форма";
  if (!record(node.props)) return "свойства должны быть объектом";
  if (node.icon !== undefined && typeof node.icon !== "string") return "некорректная иконка";
  if (node.label !== undefined && typeof node.label !== "string") return "некорректная подпись";
  if (node.size !== undefined && (!finiteNumber(node.size) || node.size <= 0)) return "некорректный размер";
  if (node.fill !== undefined && (typeof node.fill !== "string" || !fills.has(node.fill))) return "некорректный цвет";
  if (node.bypassed !== undefined && typeof node.bypassed !== "boolean") return "некорректный bypass";
  if (node.bypassBeforeGroup !== undefined && typeof node.bypassBeforeGroup !== "boolean") return "некорректное прежнее состояние bypass";
  if (node.expanded !== undefined && typeof node.expanded !== "boolean") return "некорректное состояние карточки";

  const defs = NODE_MAP[node.type].props;
  for (const [name, prop] of Object.entries(node.props)) {
    if (typeof prop !== "string" && typeof prop !== "boolean" && !finiteNumber(prop)) return `некорректное свойство ${name}`;
    const def = defs.find((item) => item.name === name);
    if (def && typeof prop !== typeof def.default) return `неверный тип свойства ${name}`;
    if ((name === "_layerOpacity" || name === "_layerOrder") && !finiteNumber(prop)) return `неверный тип свойства ${name}`;
    if ((name === "_layerVisible" || name === "_audioMuted") && typeof prop !== "boolean") return `неверный тип свойства ${name}`;
    if ((name === "_layerBlend" || name === "src") && typeof prop !== "string") return `неверный тип свойства ${name}`;
  }
  return null;
}

function connectionError(
  connection: unknown,
  nodes: Map<string, GraphNode>,
  ids: Set<string>,
  inputs: Map<string, Set<string>>,
): string | null {
  if (!record(connection) || !nonEmptyString(connection.id)) return "нужен объект с непустым id";
  if (ids.has(connection.id)) return "повторяется id связи";
  if (!nonEmptyString(connection.from) || !nonEmptyString(connection.to) || !nodes.has(connection.from) || !nodes.has(connection.to)) {
    return "ссылка на отсутствующий узел";
  }
  if (!nonEmptyString(connection.property)) return "не указано свойство";
  if (connection.channel !== undefined) {
    const source = nodes.get(connection.from as string)!;
    const channels = nodeOutputChannels(source);
    if (!nonEmptyString(connection.channel) || !channels.some((channel) => channel.id === connection.channel)) return "некорректный выходной канал";
  }
  if (connection.accent !== undefined && (typeof connection.accent !== "string" || !accents.has(connection.accent))) return "некорректный тип линии";
  // Older exports (including the bundled starter graph) may contain properties
  // absent from today's node catalogue. Keep them when endpoints exist.
  if (inputs.get(connection.to)?.has(connection.property)) return "вход уже занят";
  return null;
}

/** Strict import rejects the first error; storage recovery skips invalid items and dangling links. */
export function readGraph(value: unknown, recover: boolean): GraphResult {
  if (!record(value) || !Array.isArray(value.nodes) || !Array.isArray(value.connections)) {
    return { ok: false, error: "Граф должен содержать массивы nodes и connections" };
  }
  const nodes = new Map<string, GraphNode>();
  let skipped = 0;
  for (const [index, node] of value.nodes.entries()) {
    const error = nodeError(node, nodes);
    if (error) {
      if (!recover) return { ok: false, error: `Узел ${index + 1}: ${error}` };
      skipped += 1;
      continue;
    }
    const valid = node as GraphNode;
    nodes.set(valid.id, valid);
  }

  const connections: Connection[] = [];
  const ids = new Set<string>();
  const inputs = new Map<string, Set<string>>();
  for (const [index, connection] of value.connections.entries()) {
    const error = connectionError(connection, nodes, ids, inputs);
    if (error) {
      if (!recover) return { ok: false, error: `Связь ${index + 1}: ${error}` };
      skipped += 1;
      continue;
    }
    const valid = connection as Connection;
    ids.add(valid.id);
    const occupied = inputs.get(valid.to) ?? new Set<string>();
    occupied.add(valid.property);
    inputs.set(valid.to, occupied);
    connections.push(valid);
  }
  const frames: NonNullable<Graph["frames"]> = [];
  const frameIds = new Set<string>();
  if (value.frames !== undefined && !Array.isArray(value.frames)) return { ok: false, error: "Рамки должны быть массивом" };
  for (const [index, frame] of (value.frames ?? []).entries()) {
    if (!record(frame) || !nonEmptyString(frame.id) || frameIds.has(frame.id) || typeof frame.label !== "string" || !Array.isArray(frame.nodeIds) || frame.nodeIds.some((id: unknown) => !nonEmptyString(id) || !nodes.has(id)) || new Set(frame.nodeIds).size !== frame.nodeIds.length || !frame.nodeIds.length) {
      if (!recover) return { ok: false, error: `Рамка ${index + 1}: некорректные данные или узлы` };
      skipped += 1;
      continue;
    }
    frameIds.add(frame.id);
    frames.push({ id: frame.id, label: frame.label, nodeIds: frame.nodeIds as string[] });
  }
  const groupBypasses: NonNullable<Graph["groupBypasses"]> = [];
  const groupKeys = new Set<string>();
  if (value.groupBypasses !== undefined && !Array.isArray(value.groupBypasses)) return { ok: false, error: "Групповые состояния должны быть массивом" };
  for (const [index, group] of (value.groupBypasses ?? []).entries()) {
    if (!record(group) || !nonEmptyString(group.key) || groupKeys.has(group.key) || !Array.isArray(group.nodeIds) || !group.nodeIds.length || group.nodeIds.some((id: unknown) => !nonEmptyString(id) || !nodes.has(id)) || new Set(group.nodeIds).size !== group.nodeIds.length || !Array.isArray(group.restoreIds) || group.restoreIds.some((id: unknown) => !nonEmptyString(id) || !(group.nodeIds as unknown[]).includes(id)) || new Set(group.restoreIds).size !== group.restoreIds.length) {
      if (!recover) return { ok: false, error: `Групповое состояние ${index + 1}: некорректные данные` };
      skipped += 1;
      continue;
    }
    groupKeys.add(group.key);
    groupBypasses.push({ key: group.key, nodeIds: group.nodeIds as string[], restoreIds: group.restoreIds as string[] });
  }
  // Hydrate per-node bypassBeforeGroup for legacy saves that stored restore state only on groupBypasses.
  if (groupBypasses.length) {
    const legacyRestore = new Set(groupBypasses.flatMap((g) => g.restoreIds));
    const legacyHeld = new Set(groupBypasses.flatMap((g) => g.nodeIds));
    for (const [id, node] of nodes) {
      if (node.bypassBeforeGroup === undefined && node.bypassed && legacyHeld.has(id)) {
        nodes.set(id, { ...node, bypassBeforeGroup: !legacyRestore.has(id) });
      }
    }
  }
  return { ok: true, graph: { nodes: [...nodes.values()], connections, ...(value.frames !== undefined ? { frames } : {}), ...(value.groupBypasses !== undefined ? { groupBypasses } : {}) }, skipped };
}

/** Validate the complete file before any application state or storage is changed. */
export function validateProjectImport(value: unknown): ProjectImportResult {
  if (!record(value)) return invalid("Файл проекта должен содержать JSON-объект");
  if (value.app !== "NodaTU") return invalid("Файл не является проектом NodaTU");
  if (value.version !== PROJECT_FILE_VERSION) return invalid(`Неподдерживаемая версия проекта (нужна ${PROJECT_FILE_VERSION})`);
  const graph = readGraph(value.graph, false);
  if (!graph.ok) return invalid(graph.error);
  if (typeof value.title !== "string") return invalid("Некорректное название проекта");
  if (!record(value.settings) || !finiteNumber(value.settings.speed) || typeof value.settings.transparency !== "boolean") {
    return invalid("Некорректные настройки проекта");
  }
  if ((value.settings.aspectRatio !== undefined && !FRAME_RATIOS.includes(value.settings.aspectRatio as FrameRatio)) ||
      (value.settings.resolution !== undefined && !FRAME_RESOLUTIONS.includes(value.settings.resolution as FrameResolution)) ||
      (value.settings.displayMode !== undefined && !DISPLAY_MODES.includes(value.settings.displayMode as DisplayMode))) return invalid("Некорректные настройки проекта");
  return {
    ok: true,
    project: {
      title: value.title,
      settings: normalizeRenderSettings(value.settings as Partial<RenderSettings>),
      graph: graph.graph,
    },
  };
}

export function parseProjectImport(text: string): ProjectImportResult {
  try {
    return validateProjectImport(JSON.parse(text) as unknown);
  } catch {
    return invalid("Файл содержит некорректный JSON");
  }
}
