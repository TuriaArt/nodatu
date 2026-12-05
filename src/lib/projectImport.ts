import { NODE_MAP } from "./nodes";
import type { Graph, GraphNode, RenderSettings } from "./types";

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

/** Validate the complete file before any application state or storage is changed. */
export function validateProjectImport(value: unknown): ProjectImportResult {
  if (!record(value)) return invalid("Файл проекта должен содержать JSON-объект");
  if (value.app !== "NodaTU") return invalid("Файл не является проектом NodaTU");
  if (value.version !== PROJECT_FILE_VERSION) return invalid(`Неподдерживаемая версия проекта (нужна ${PROJECT_FILE_VERSION})`);
  if (!record(value.graph) || !Array.isArray(value.graph.nodes) || !Array.isArray(value.graph.connections)) {
    return invalid("Граф должен содержать массивы nodes и connections");
  }

  const nodes = new Map<string, GraphNode>();
  for (const [index, node] of value.graph.nodes.entries()) {
    const where = `Узел ${index + 1}`;
    if (!record(node) || !nonEmptyString(node.id)) return invalid(`${where}: нужен объект с непустым id`);
    if (nodes.has(node.id)) return invalid(`${where}: повторяется id узла`);
    if (!nonEmptyString(node.type) || !hasOwn(NODE_MAP, node.type)) return invalid(`${where}: неизвестный тип`);
    if (!finiteNumber(node.x) || !finiteNumber(node.y)) return invalid(`${where}: некорректные координаты`);
    if (typeof node.shape !== "string" || !shapes.has(node.shape)) return invalid(`${where}: некорректная форма`);
    if (!record(node.props)) return invalid(`${where}: свойства должны быть объектом`);
    if (node.icon !== undefined && typeof node.icon !== "string") return invalid(`${where}: некорректная иконка`);
    if (node.label !== undefined && typeof node.label !== "string") return invalid(`${where}: некорректная подпись`);
    if (node.size !== undefined && (!finiteNumber(node.size) || node.size <= 0)) return invalid(`${where}: некорректный размер`);
    if (node.fill !== undefined && (typeof node.fill !== "string" || !fills.has(node.fill))) return invalid(`${where}: некорректный цвет`);
    if (node.bypassed !== undefined && typeof node.bypassed !== "boolean") return invalid(`${where}: некорректный bypass`);
    if (node.expanded !== undefined && typeof node.expanded !== "boolean") return invalid(`${where}: некорректное состояние карточки`);

    const defs = NODE_MAP[node.type].props;
    for (const [name, prop] of Object.entries(node.props)) {
      if ((typeof prop !== "string" && typeof prop !== "boolean" && !finiteNumber(prop))) {
        return invalid(`${where}: некорректное свойство ${name}`);
      }
      const def = defs.find((item) => item.name === name);
      if (def && typeof prop !== typeof def.default) return invalid(`${where}: неверный тип свойства ${name}`);
      if ((name === "_layerOpacity" || name === "_layerOrder") && !finiteNumber(prop)) return invalid(`${where}: неверный тип свойства ${name}`);
      if (name === "_layerVisible" && typeof prop !== "boolean") return invalid(`${where}: неверный тип свойства ${name}`);
      if ((name === "_layerBlend" || name === "src") && typeof prop !== "string") return invalid(`${where}: неверный тип свойства ${name}`);
    }
    nodes.set(node.id, node as unknown as GraphNode);
  }

  const connectionIds = new Set<string>();
  const inputs = new Map<string, Set<string>>();
  for (const [index, connection] of value.graph.connections.entries()) {
    const where = `Связь ${index + 1}`;
    if (!record(connection) || !nonEmptyString(connection.id)) return invalid(`${where}: нужен объект с непустым id`);
    if (connectionIds.has(connection.id)) return invalid(`${where}: повторяется id связи`);
    connectionIds.add(connection.id);
    if (!nonEmptyString(connection.from) || !nonEmptyString(connection.to) || !nodes.has(connection.from) || !nodes.has(connection.to)) {
      return invalid(`${where}: ссылка на отсутствующий узел`);
    }
    if (!nonEmptyString(connection.property)) return invalid(`${where}: не указано свойство`);
    if (connection.accent !== undefined && (typeof connection.accent !== "string" || !accents.has(connection.accent))) {
      return invalid(`${where}: некорректный тип линии`);
    }
    // Older exports (including the bundled starter graph) may contain properties
    // absent from today's node catalogue. Preserve them rather than rejecting
    // our own files; endpoint existence and connection structure remain required.
    const occupied = inputs.get(connection.to) ?? new Set<string>();
    if (occupied.has(connection.property)) return invalid(`${where}: вход уже занят`);
    occupied.add(connection.property);
    inputs.set(connection.to, occupied);
  }

  if (typeof value.title !== "string") return invalid("Некорректное название проекта");
  if (!record(value.settings) || !finiteNumber(value.settings.speed) || typeof value.settings.transparency !== "boolean") {
    return invalid("Некорректные настройки проекта");
  }

  return {
    ok: true,
    project: {
      title: value.title,
      settings: { speed: value.settings.speed, transparency: value.settings.transparency },
      graph: value.graph as unknown as Graph,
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
