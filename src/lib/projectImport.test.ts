import { describe, expect, it } from "vitest";
import { GraphEvaluator } from "./engine";
import { DEFAULT_RENDER, INITIAL_GRAPH } from "./initialGraph";
import { defaultProps, NODE_MAP } from "./nodes";
import { parseProjectImport, readGraph, validateProjectImport } from "./projectImport";
import type { Connection, Graph, GraphNode } from "./types";

type Fixture = { app: unknown; version?: unknown; title: unknown; settings: unknown; graph: Graph };

function fixture(): Fixture {
  return { app: "NodaTU", version: 2, title: "Lens Trails", settings: structuredClone(DEFAULT_RENDER), graph: structuredClone(INITIAL_GRAPH) };
}

function modified(change: (project: Fixture) => void): string {
  const project = fixture();
  change(project);
  return JSON.stringify(project);
}

const corruptCases: [string, string, string][] = [
  ["invalid JSON", "{ invalid json", "некорректный JSON"],
  ["foreign app without graph", JSON.stringify({ app: "Other", data: 42 }), "не является проектом NodaTU"],
  ["foreign app with graph", modified((x) => { x.app = "Other"; x.graph = { nodes: [], connections: [] }; }), "не является проектом NodaTU"],
  ["unknown version", modified((x) => { x.version = 999; }), "Неподдерживаемая версия"],
  ["missing version", modified((x) => { delete x.version; }), "Неподдерживаемая версия"],
  ["string version", modified((x) => { x.version = "2"; }), "Неподдерживаемая версия"],
  ["nodes is not an array", modified((x) => { x.graph.nodes = {} as GraphNode[]; }), "массивы nodes и connections"],
  ["connections is null", modified((x) => { x.graph.connections = null as unknown as Connection[]; }), "массивы nodes и connections"],
  ["original null-node diagnostic", JSON.stringify({ app: "NodaTU", version: 2, title: "Broken", graph: { nodes: [null], connections: [] } }), "Узел 1: нужен объект с непустым id"],
  ["null node", modified((x) => { x.graph.nodes[0] = null as unknown as GraphNode; }), "Узел 1: нужен объект с непустым id"],
  ["empty node", modified((x) => { x.graph.nodes[0] = {} as GraphNode; }), "Узел 1: нужен объект с непустым id"],
  ["missing node id", modified((x) => { delete (x.graph.nodes[0] as Partial<GraphNode>).id; }), "Узел 1: нужен объект с непустым id"],
  ["duplicate node id", modified((x) => { x.graph.nodes[1].id = x.graph.nodes[0].id; }), "повторяется id узла"],
  ["unknown node type", modified((x) => { x.graph.nodes[0].type = "Unknown"; }), "неизвестный тип"],
  ["invalid coordinates", modified((x) => { x.graph.nodes[0].x = "bad" as unknown as number; }), "некорректные координаты"],
  ["null node props", modified((x) => { x.graph.nodes[0].props = null as unknown as GraphNode["props"]; }), "свойства должны быть объектом"],
  ["invalid property value", modified((x) => { x.graph.nodes[0].props.speed = [] as unknown as number; }), "некорректное свойство"],
  ["missing source", modified((x) => { x.graph.connections[0].from = "missing"; }), "ссылка на отсутствующий узел"],
  ["missing destination", modified((x) => { x.graph.connections[0].to = "missing"; }), "ссылка на отсутствующий узел"],
  ["missing connection property", modified((x) => { x.graph.connections[0].property = ""; }), "не указано свойство"],
  ["duplicate connection id", modified((x) => { x.graph.connections.push({ ...x.graph.connections[0] }); }), "повторяется id связи"],
  ["duplicate occupied input", modified((x) => { x.graph.connections.push({ ...x.graph.connections[0], id: "another" }); }), "вход уже занят"],
  ["invalid settings", modified((x) => { x.settings = { speed: "fast", transparency: false }; }), "Некорректные настройки"],
];

describe("strict project import", () => {
  it.each(corruptCases)("rejects %s", (_name, file, reason) => {
    const result = parseProjectImport(file);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Invalid project was accepted");
    expect(result.error).toContain(reason);
  });

  it("accepts the actual version 2 starter graph without changing the input", () => {
    const input = fixture();
    const before = structuredClone(input);
    const result = validateProjectImport(input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.project.graph).toEqual(INITIAL_GRAPH);
    expect(result.project.settings).toEqual(DEFAULT_RENDER);
    expect(input).toEqual(before);
  });

  it("round-trips Audio 2.0 and Remap properties with their actual types", () => {
    const file = fixture();
    file.graph = { nodes: [
      { id: "audio", type: "Audio", x: 0, y: 0, shape: "circle", props: { ...defaultProps("Audio"), bandPreset: "bass", attack: 0.02, release: 0.35 } },
      { id: "remap", type: "Remap", x: 100, y: 0, shape: "circle", props: { ...defaultProps("Remap"), invert: true, clamp: false } },
    ], connections: [{ id: "c", from: "audio", to: "remap", property: "input" }] };
    const result = parseProjectImport(JSON.stringify(file));
    expect(result).toMatchObject({ ok: true, project: { graph: file.graph } });
    file.graph.nodes[1].props.clamp = "true";
    expect(validateProjectImport(file).ok).toBe(false);
  });

  it("round-trips independent fill and stroke properties", () => {
    const file = fixture();
    file.graph = { nodes: [{ id: "shape", type: "Triangle", shape: "triangle", x: 0, y: 0, props: { ...defaultProps("Triangle"), color: "#ff0000", fillOpacity: 20, strokeColor: "#0000ff", strokeOpacity: 80, strokeWidth: 5.5 } }], connections: [] };
    expect(parseProjectImport(JSON.stringify(file))).toMatchObject({ ok: true, project: { graph: file.graph } });
    file.graph.nodes[0].props.strokeColor = false;
    expect(validateProjectImport(file).ok).toBe(false);
  });

  it("accepts only boolean audio output mute flags", () => {
    const file = fixture();
    file.graph.nodes[0] = { id: "audio", type: "Audio Analysis", shape: "circle", x: 0, y: 0, props: { ...defaultProps("Audio Analysis"), _audioMuted: true } };
    file.graph.connections = [];
    expect(parseProjectImport(JSON.stringify(file))).toMatchObject({ ok: true, project: { graph: file.graph } });
    file.graph.nodes[0].props._audioMuted = false; expect(validateProjectImport(file).ok).toBe(true);
    file.graph.nodes[0].props._audioMuted = "yes"; expect(validateProjectImport(file).ok).toBe(false);
  });

  it("round-trips analyzer channels and rejects unknown or single-output channels", () => {
    const file = fixture();
    file.graph = { nodes: [
      { id: "a", type: "Audio Analysis", shape: "circle", x: 0, y: 0, props: defaultProps("Audio Analysis") },
      { id: "c", type: "Circle", shape: "circle", x: 100, y: 0, props: defaultProps("Circle") },
    ], connections: [{ id: "wire", from: "a", to: "c", property: "radius", channel: "snare" }] };
    expect(file.graph.nodes[0].props).toEqual({ gain: 1, smooth: 0.15, beatSensitivity: 65, beatDecay: 0.22 });
    file.graph.nodes[0].props.beatSensitivity = 80;
    expect(parseProjectImport(JSON.stringify(file))).toMatchObject({ ok: true, project: { graph: file.graph } });
    file.graph.nodes[0].props.beatSensitivity = "bad";
    expect(validateProjectImport(file).ok).toBe(false);
    file.graph.nodes[0].props.beatSensitivity = 80;
    file.graph.connections[0].channel = "missing"; expect(validateProjectImport(file).ok).toBe(false);
    file.graph.nodes[0].type = "Number"; file.graph.nodes[0].props = defaultProps("Number"); file.graph.connections[0].channel = "kick";
    expect(validateProjectImport(file).ok).toBe(false);
    delete file.graph.connections[0].channel; expect(validateProjectImport(file).ok).toBe(true);
  });

  it("rejects invalid types in otherwise valid nodes and connections", () => {
    const file = modified((x) => { x.graph.nodes[0].props.speed = "wrong"; });
    const result = parseProjectImport(file);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("неверный тип свойства speed");
    const badConnection = modified((x) => { x.graph.connections[0] = null as unknown as Connection; });
    expect(parseProjectImport(badConnection).ok).toBe(false);
  });
});

describe("saved graph recovery and evaluation", () => {
  it("round-trips frames and rejects dangling members", () => {
    const graph = structuredClone(INITIAL_GRAPH);
    graph.frames = [{ id: "frame", label: "Группа", nodeIds: [graph.nodes[0].id, graph.nodes[1].id] }];
    expect(readGraph(graph, false)).toMatchObject({ ok: true, graph });
    graph.frames[0].nodeIds.push("missing");
    expect(readGraph(graph, false).ok).toBe(false);
    expect(readGraph(graph, true)).toMatchObject({ ok: true, skipped: 1, graph: { frames: [] } });
  });

  it("skips a broken node and its dangling connection while preserving valid elements", () => {
    const graph = structuredClone(INITIAL_GRAPH);
    graph.nodes[0] = null as unknown as GraphNode;
    const result = readGraph(graph, true);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.skipped).toBe(2);
    expect(result.graph.nodes).toHaveLength(8);
    expect(result.graph.connections).toHaveLength(7);
    expect(result.graph.connections.some((connection) => connection.from === "n-counter")).toBe(false);
    expect(readGraph(graph, false).ok).toBe(false);
  });

  it("evaluates an actual Number to Circle connection", () => {
    const number: GraphNode = { id: "number", type: "Number", x: 0, y: 0, shape: NODE_MAP.Number.shape, props: { ...defaultProps("Number"), value: 35 } };
    const circle: GraphNode = { id: "circle", type: "Circle", x: 100, y: 0, shape: NODE_MAP.Circle.shape, props: defaultProps("Circle") };
    const graph: Graph = { nodes: [number, circle], connections: [{ id: "wire", from: "number", to: "circle", property: "radius" }] };
    const result = new GraphEvaluator().evaluate(graph, { time: 0, width: 800, height: 600, pointer: { x: 0, y: 0 }, playing: true });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: "circle", kind: "shape", shape: "circle", size: 35 });
  });
});
