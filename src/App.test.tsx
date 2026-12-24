// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import * as audioFiles from "./lib/audioFiles";
import { DEFAULT_RENDER } from "./lib/initialGraph";
import type { Graph } from "./lib/types";

const PROJECT_KEY = "nodatu-project-v1";
const ACTIVE_KEY = "nodatu-active-project-v1";

function stored(key = PROJECT_KEY): { title: string; graph: Graph } {
  const raw = localStorage.getItem(key);
  if (raw === null) throw new Error(`No saved project in ${key}`);
  return JSON.parse(raw) as { title: string; graph: Graph };
}

async function waitForSave(key = PROJECT_KEY) {
  await waitFor(() => expect(localStorage.getItem(key)).not.toBeNull(), { timeout: 3000 });
}

function menu(label: string) {
  fireEvent.click(screen.getByTitle("Главное меню"));
  if (["Случайный граф", "Рандом параметров", "Рандом узлов"].includes(label)) fireEvent.click(screen.getByLabelText("Рандомизация"));
  fireEvent.click(screen.getByText(label));
}

function wireProperty(id: string): string | null {
  return document.querySelector(`[data-wire-label="${id}"] [data-wire-property]`)?.textContent ?? null;
}

/** Start a wire, release it on empty space, and choose the first free input. */
function connect(fromId: string, toId: string) {
  const edge = document.querySelector(`[data-node-id="${fromId}"] [data-node-edge="right"], [data-node-id="${fromId}"] [data-output-channel="kick"]`);
  const target = document.querySelector(`[data-node-id="${toId}"]`);
  if (!edge || !target) throw new Error("Connection nodes are missing");
  fireEvent.pointerDown(edge, { button: 0, clientX: 100, clientY: 300 });
  fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 300 });
  fireEvent.pointerDown(target, { button: 0, clientX: 300, clientY: 300 });
  const menu = document.querySelector("[data-target-menu]");
  const choice = menu?.querySelector<HTMLButtonElement>("button:not(:disabled)");
  if (choice) fireEvent.click(choice);
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("the actual editor", () => {
  it("uses a narrow position slider without clipping typed coordinates", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Bounds", graph: { nodes: [{ id: "circle", type: "Circle", shape: "circle", x: 200, y: 300, props: {} }], connections: [] } }));
    const { container } = render(<App />);
    fireEvent.contextMenu(container.querySelector('[data-node-id="circle"]')!, { clientX: 200, clientY: 300 });
    const field = container.querySelector<HTMLElement>('[data-property="x"]')!;
    const slider = field.querySelector<HTMLInputElement>('input[type=range]')!, input = field.querySelector<HTMLInputElement>('input[type=number]')!;
    expect([slider.min, slider.max, input.min, input.max]).toEqual(["-640", "640", "-4000", "4000"]);
    fireEvent.focus(input); fireEvent.change(input, { target: { value: "1500" } }); fireEvent.blur(input);
    await waitFor(() => expect(stored().graph.nodes[0].props.x).toBe(1500));
    expect(input.value).toBe("1500"); expect(slider.value).toBe("640");
  });

  it("toggles output mute for Audio", async () => {
    const type = "Audio";
    const status = vi.spyOn(audioFiles, "fileAudioStatus").mockReturnValue("звук воспроизводится");
    const unlock = vi.spyOn(audioFiles, "unlockFileAudio").mockImplementation(() => {});
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Audio", graph: { nodes: [
        { id: "audio", type, shape: "circle", x: 200, y: 300, props: { src: "music.wav" } },
      ], connections: [] } }));
      const { container } = render(<App />);
      fireEvent.contextMenu(container.querySelector('[data-node-id="audio"]')!, { clientX: 200, clientY: 300 });
      fireEvent.click(screen.getByRole("button", { name: "Выключить звук" }));
      await waitFor(() => expect(stored().graph.nodes[0].props._audioMuted).toBe(true));
      expect(container.querySelector('[data-property="_audioMuted"]')).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Включить звук" }));
      await waitFor(() => expect(stored().graph.nodes[0].props._audioMuted).toBe(false));
      expect(unlock).toHaveBeenCalled();
    } finally { status.mockRestore(); unlock.mockRestore(); }
  });

  it("connects each visible analyzer output and selects an Audio source without another upload", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Analyzer", graph: { nodes: [
      { id: "audio", type: "Audio", shape: "circle", x: 100, y: 300, props: {} },
      { id: "analyzer", type: "Audio Analysis", shape: "circle", x: 350, y: 300, props: {} },
      { id: "circle", type: "Circle", shape: "circle", x: 700, y: 300, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    const card = container.querySelector<HTMLElement>('[data-analyzer-card]')!;
    expect([...card.querySelectorAll<HTMLElement>('[data-output-channel]')].map((item) => item.dataset.outputChannel)).toEqual(["kick", "snare", "low", "mid", "high", "rhythm", "volume"]);
    fireEvent.pointerDown(card.querySelector('[data-output-channel="snare"]')!, { button: 0 });
    fireEvent.pointerUp(window, { button: 0, clientX: 700, clientY: 300 });
    fireEvent.pointerDown(container.querySelector('[data-node-id="circle"]')!, { button: 0, clientX: 700, clientY: 300 });
    fireEvent.click(container.querySelector<HTMLButtonElement>('[data-target-property="radius"]')!);
    await waitFor(() => expect(stored().graph.connections[0].channel).toBe("snare"));
    expect(container.querySelector('[data-wire-channel]')?.textContent).toBe("Снэйр");
    fireEvent.contextMenu(container.querySelector('[data-node-id="analyzer"]')!, { clientX: 350, clientY: 300 });
    expect(screen.queryByLabelText("Выбрать аудиофайл")).toBeNull();
    fireEvent.change(screen.getByLabelText("Источник звука анализатора"), { target: { value: "audio" } });
    await waitFor(() => expect(stored().graph.nodes.find((item) => item.id === "analyzer")?.props._audioSource).toBe("audio"));
    fireEvent.contextMenu(container.querySelector('[data-node-id="audio"]')!, { clientX: 100, clientY: 300 });
    expect(screen.getByLabelText("Выбрать аудиофайл")).toBeTruthy();
  });

  it("updates Remap labels when the source channel changes or disconnects", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Labels", graph: { nodes: [
      { id: "analyzer", type: "Audio Analysis", shape: "circle", x: 200, y: 300, props: {} },
      { id: "remap", type: "Remap", shape: "circle", x: 600, y: 300, props: {} },
      { id: "custom", type: "Remap", shape: "circle", x: 600, y: 500, label: "своя подпись", props: {} },
    ], connections: [
      { id: "wire", from: "analyzer", to: "remap", property: "input" },
      { id: "custom-wire", from: "analyzer", to: "custom", property: "input", channel: "snare" },
    ] } }));
    const { container } = render(<App />);
    const text = (id: string) => container.querySelector(`[data-node-id="${id}"] [data-node-label]`)?.textContent;
    expect(text("remap")).toBe("Диапазон · Бочка");
    expect(text("custom")).not.toContain("Снэйр");
    const wire = container.querySelector<HTMLElement>('[data-wire-label="wire"]')!;
    fireEvent.click(within(wire).getByLabelText("Следующий канал связи"));
    expect(text("remap")).toBe("Диапазон · Снэйр");
    fireEvent.click(within(wire).getByLabelText("Следующий канал связи"));
    expect(text("remap")).toBe("Диапазон · Низкие");
    fireEvent.doubleClick(wire);
    await waitFor(() => expect(text("remap")).toBe("Диапазон"));
  });

  it("shows only the four adaptive audio analyzer controls", () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Analyzer", graph: { nodes: [
      { id: "analyzer", type: "Audio Analysis", shape: "circle", x: 200, y: 300, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    fireEvent.contextMenu(container.querySelector('[data-node-id="analyzer"]')!, { clientX: 200, clientY: 300 });
    const controls = [...container.querySelectorAll<HTMLElement>('[data-property]')];
    expect(controls.map((item) => item.dataset.property)).toEqual(["gain", "smooth", "beatSensitivity", "beatDecay"]);
    expect(controls.map((item) => item.querySelector("label")?.textContent)).toEqual(["Усиление", "Плавность", "Чувствительность ударов", "Затухание ударов"]);
    expect(controls.map((item) => item.querySelector<HTMLInputElement>('input[type=number]')?.value)).toEqual(["1", "0.15", "65", "0.22"]);
  });

  it("creates and switches analyzer channels on the wire and in the target inspector", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Analyzer", graph: { nodes: [
      { id: "analyzer", type: "Audio Analysis", shape: "circle", x: 200, y: 300, props: {} },
      { id: "circle", type: "Circle", shape: "circle", x: 600, y: 300, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    connect("analyzer", "circle");
    await waitFor(() => expect(stored().graph.connections).toHaveLength(1));
    expect(stored().graph.connections[0].channel).toBe("kick");
    const wire = container.querySelector('[data-wire-label]')!;
    expect(wire.querySelector('[data-wire-channel]')?.textContent).toBe("Бочка");
    fireEvent.click(within(wire as HTMLElement).getByLabelText("Следующий канал связи"));
    await waitFor(() => expect(stored().graph.connections[0].channel).toBe("snare"));
    expect(wire.querySelector('[data-wire-channel]')?.textContent).toBe("Снэйр");
    fireEvent.contextMenu(container.querySelector('[data-node-id="circle"]')!, { clientX: 600, clientY: 300 });
    const property = stored().graph.connections[0].property;
    const field = container.querySelector<HTMLElement>(`[data-property="${property}"]`)!;
    const next = field.querySelector<HTMLButtonElement>('[aria-label^="Следующий канал"]')!;
    fireEvent.click(next);
    await waitFor(() => expect(stored().graph.connections[0].channel).toBe("low"));
    expect(field.querySelector('[data-input-channel]')?.textContent).toContain("Низкие");
    const originalProperty = stored().graph.connections[0].property;
    fireEvent.click(within(wire as HTMLElement).getByLabelText("Следующее свойство связи"));
    await waitFor(() => expect(stored().graph.connections[0].property).not.toBe(originalProperty));
    expect(stored().graph.connections[0].channel).toBe("low");
  });

  it("updates Audio preset boundaries atomically and switches to custom on manual frequency edits", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Audio", graph: { nodes: [{ id: "audio", type: "Audio", shape: "circle", x: 500, y: 250, props: {} }], connections: [] } }));
    const { container } = render(<App />);
    fireEvent.contextMenu(container.querySelector('[data-node-id="audio"]')!, { clientX: 500, clientY: 250 });
    const preset = container.querySelector<HTMLSelectElement>('[data-property="bandPreset"] select')!;
    expect(preset.options[2].textContent).toBe("Бас (60–250 Гц)");
    fireEvent.change(preset, { target: { value: "bass" } });
    await waitFor(() => expect(stored().graph.nodes[0].props).toMatchObject({ bandPreset: "bass", minFrequency: 60, maxFrequency: 250 }));
    const min = container.querySelector<HTMLInputElement>('[data-property="minFrequency"] input[type=number]')!;
    expect(min.value).toBe("60");
    fireEvent.change(min, { target: { value: "90" } });
    await waitFor(() => expect(stored().graph.nodes[0].props).toMatchObject({ bandPreset: "custom", minFrequency: 90, maxFrequency: 250 }));
    expect(preset.value).toBe("custom");
  });

  it("opens a new project at the configured base zoom instead of the previous view", async () => {
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ baseGraphZoom: 0.75 }));
    const { container } = render(<App />);
    expect(container.querySelector("[data-graph-zoom]")?.textContent).toBe("75%");
    fireEvent.click(screen.getByTitle("Приблизить"));
    fireEvent.click(screen.getByTitle("Приблизить"));
    expect(container.querySelector("[data-graph-zoom]")?.textContent).not.toBe("75%");
    menu("Новый проект");
    expect(container.querySelector("[data-graph-zoom]")?.textContent).toBe("75%");
  });

  it("centers a stored graph that is far outside the initial view", () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Far", graph: { nodes: [
      { id: "far", type: "Circle", shape: "circle", x: 9000, y: 8000, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    const transform = (container.querySelector('[data-node-id="far"]')!.parentElement as HTMLElement).style.transform;
    const [, x, y, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    expect(9000 * scale + x).toBeGreaterThan(0);
    expect(9000 * scale + x).toBeLessThan(window.innerWidth);
    expect(8000 * scale + y).toBeGreaterThan(0);
    expect(8000 * scale + y).toBeLessThan(window.innerHeight);
  });

  it("converts a transient library to persistent mode with Tab", () => {
    const { container } = render(<App />);
    fireEvent.doubleClick(container.querySelector("[data-graph-canvas]")!, { button: 0, clientX: 900, clientY: 180 });
    const search = screen.getByLabelText("Поиск узлов по названию и описанию");
    fireEvent.keyDown(search, { key: "Tab" });
    const tile = [...container.querySelectorAll("[data-node-tile]")].find((element) => element.textContent?.trim() === "Число")!;
    fireEvent.click(tile);
    expect(container.querySelector("[data-node-library]")).not.toBeNull();
    fireEvent.click(tile);
    expect(container.querySelector("[data-node-library]")).not.toBeNull();
  });

  it("groups random actions into a clickable submenu and exposes a pinnable library", () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByTitle("Главное меню"));
    const random = screen.getByLabelText("Рандомизация");
    expect(random.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(random);
    expect(random.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-menu-action="randomParameters"]')).not.toBeNull();
    expect(container.querySelector('[data-menu-action="randomNodes"]')).not.toBeNull();
    expect(container.querySelector('[data-menu-action="randomize"]')).not.toBeNull();
    fireEvent.click(screen.getByLabelText("Закрепить: Библиотека узлов"));
    expect(container.querySelector('[data-quick-action="library"]')).not.toBeNull();
  });

  it("toggles a frame's nodes while preserving earlier bypass, deletes nested contents with undo, and cancels only the frame", async () => {
    const nodes = Array.from({ length: 11 }, (_, i) => ({ id: `g${i}`, type: "Circle", shape: "circle", x: i === 10 ? 3000 : 200 + (i % 5) * 100, y: 200 + Math.floor(i / 5) * 100, props: {}, bypassed: i === 3 }));
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Group", graph: { nodes, connections: [{ id: "link", from: "g0", to: "g1", property: "x" }], frames: [{ id: "outer", label: "Внешняя", nodeIds: ["g0", "g4", "g5", "g9"] }, { id: "inner", label: "Внутренняя", nodeIds: ["g1", "g2", "g6", "g7"] }] } }));
    const { container } = render(<App />);
    const frame = () => container.querySelector<HTMLElement>('[data-graph-frame="outer"]')!;
    fireEvent.click(within(frame()).getByLabelText("Выключить узлы рамки"));
    await waitFor(() => expect(stored().graph.nodes.slice(0, 10).every((node) => node.bypassed)).toBe(true));
    expect(stored().graph.nodes[10].bypassed).toBe(false);
    fireEvent.click(within(frame()).getByLabelText("Восстановить узлы рамки"));
    await waitFor(() => expect(stored().graph.nodes.filter((node) => node.bypassed).map((node) => node.id)).toEqual(["g3"]));
    fireEvent.click(within(frame()).getByLabelText("Удалить узлы рамки"));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-graph-frame]")).toHaveLength(0);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(11);
    expect(container.querySelectorAll("[data-graph-frame]")).toHaveLength(2);
    expect(container.querySelector('[data-wire-id="link"]')).not.toBeNull();
    fireEvent.click(within(frame()).getByLabelText("Отменить рамку"));
    expect(container.querySelector('[data-graph-frame="outer"]')).toBeNull();
    expect(container.querySelector('[data-graph-frame="inner"]')).not.toBeNull();
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(11);
  });

  it("closes a temporary selection with × without removing nodes or wires", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Selection", graph: { nodes: [
      { id: "a", type: "Wave", shape: "circle", x: 400, y: 190, props: {} },
      { id: "b", type: "Circle", shape: "circle", x: 500, y: 190, props: {} },
      { id: "other", type: "Circle", shape: "circle", x: 800, y: 300, props: {} },
    ], connections: [{ id: "wire", from: "a", to: "b", property: "radius" }] } }));
    const { container } = render(<App />);
    const canvas = container.querySelector("[data-graph-canvas]")!;
    const transform = (container.querySelector('[data-node-id="a"]')!.parentElement as HTMLElement).style.transform;
    const [, x, y, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    const select = () => { fireEvent.pointerDown(canvas, { button: 0, clientX: 350 * scale + x, clientY: 140 * scale + y }); fireEvent.pointerUp(window, { button: 0, clientX: 550 * scale + x, clientY: 240 * scale + y }); };
    select();
    expect(container.querySelectorAll('[data-node-id].selected')).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Снять выделение области"));
    expect(container.querySelector('[data-group-box]')).toBeNull();
    expect(container.querySelectorAll('[data-node-id].selected')).toHaveLength(0);
    expect(container.querySelectorAll('[data-node-id]')).toHaveLength(3);
    expect(container.querySelector('[data-wire-id="wire"]')).not.toBeNull();
    select();
    fireEvent.pointerDown(container.querySelector('[data-node-id="other"]')!, { button: 0 }); fireEvent.pointerUp(window, { button: 0 });
    expect(container.querySelector('[data-group-box][data-frame-active="false"]')).not.toBeNull();
    fireEvent.click(screen.getByLabelText("Снять выделение области"));
    expect(container.querySelector('[data-group-box]')).toBeNull();
    expect(container.querySelector('[data-node-id="other"].selected')).not.toBeNull();
    await waitFor(() => expect(stored().graph.connections).toHaveLength(1));
  });

  it("offers bypass and deletion for a plain multiple selection", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Selection", graph: { nodes: [
      { id: "a", type: "Circle", shape: "circle", x: 400, y: 190, props: {} },
      { id: "b", type: "Circle", shape: "circle", x: 500, y: 190, props: {}, bypassed: true },
      { id: "outside", type: "Circle", shape: "circle", x: 800, y: 300, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    const canvas = container.querySelector("[data-graph-canvas]")!;
    const transform = (container.querySelector('[data-node-id="a"]')!.parentElement as HTMLElement).style.transform;
    const [, x, y, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    fireEvent.pointerDown(canvas, { button: 0, clientX: 350 * scale + x, clientY: 140 * scale + y });
    fireEvent.pointerUp(window, { button: 0, clientX: 550 * scale + x, clientY: 240 * scale + y });
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Выключить узлы области"));
    await waitFor(() => expect(stored().graph.nodes.slice(0, 2).every((node) => node.bypassed)).toBe(true));
    fireEvent.click(screen.getByLabelText("Восстановить узлы области"));
    await waitFor(() => expect(stored().graph.nodes.filter((node) => node.bypassed).map((node) => node.id)).toEqual(["b"]));
    fireEvent.click(screen.getByLabelText("Удалить узлы области"));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(3);
  });

  it("restores group-disabled nodes via a new frame or individual eye after cancelling or undoing trash", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "ReFrame", graph: {
      nodes: [
        { id: "a", type: "Circle", shape: "circle", x: 380, y: 200, props: {}, bypassed: false },
        { id: "b", type: "Circle", shape: "circle", x: 500, y: 200, props: {}, bypassed: false },
        { id: "c", type: "Circle", shape: "circle", x: 620, y: 200, props: {}, bypassed: true },
      ],
      connections: [],
      frames: [{ id: "f1", label: "Первая", nodeIds: ["a", "b", "c"] }],
    } }));
    const { container } = render(<App />);
    const frameById = (id: string) => container.querySelector<HTMLElement>(`[data-graph-frame="${id}"]`)!;

    // 1) Disable all via Frame 1 eye, then cancel Frame 1 with ×.
    fireEvent.click(within(frameById("f1")).getByLabelText("Выключить узлы рамки"));
    await waitFor(() => expect(stored().graph.nodes.every((n: { bypassed?: boolean }) => n.bypassed)).toBe(true));
    fireEvent.click(within(frameById("f1")).getByLabelText("Отменить рамку"));
    expect(container.querySelector('[data-graph-frame="f1"]')).toBeNull();
    expect(stored().graph.nodes.every((n: { bypassed?: boolean }) => n.bypassed)).toBe(true);

    // 2) Marquee-select the same disabled nodes and wrap them in a brand-new frame.
    const canvas = container.querySelector("[data-graph-canvas]")!;
    const transform = (container.querySelector('[data-node-id="a"]')!.parentElement as HTMLElement).style.transform;
    const [, vx, vy, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    fireEvent.pointerDown(canvas, { button: 0, clientX: 330 * scale + vx, clientY: 140 * scale + vy });
    fireEvent.pointerUp(window, { button: 0, clientX: 670 * scale + vx, clientY: 260 * scale + vy });
    fireEvent.click(container.querySelector("[data-create-frame]")!);

    const newFrame = container.querySelector<HTMLElement>("[data-graph-frame]")!;
    expect(newFrame).not.toBeNull();
    // New frame immediately offers restore and turns a, b back on while keeping c bypassed.
    fireEvent.click(within(newFrame).getByLabelText("Восстановить узлы рамки"));
    await waitFor(() => expect(stored().graph.nodes.filter((n: { bypassed?: boolean }) => n.bypassed).map((n: { id: string }) => n.id)).toEqual(["c"]));

    // 3) Disable via new frame → Trash → Undo → cancel frame → individual eye still works immediately.
    fireEvent.click(within(newFrame).getByLabelText("Выключить узлы рамки"));
    await waitFor(() => expect(stored().graph.nodes.every((n: { bypassed?: boolean }) => n.bypassed)).toBe(true));
    fireEvent.click(within(newFrame).getByLabelText("Удалить узлы рамки"));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(0);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(3);
    const restoredFrame = container.querySelector<HTMLElement>("[data-graph-frame]")!;
    fireEvent.click(within(restoredFrame).getByLabelText("Отменить рамку"));

    // Individual eye on node "a" turns "a" back on immediately.
    const nodeA = container.querySelector<HTMLElement>('[data-node-id="a"]')!;
    fireEvent.pointerEnter(nodeA);
    fireEvent.click(within(nodeA).getByLabelText("Включить узел"));
    await waitFor(() => expect(stored().graph.nodes.filter((n: { bypassed?: boolean }) => n.bypassed).map((n: { id: string }) => n.id)).toEqual(["b", "c"]));
  });

  it("duplicates a marquee selection with its internal wires and reselects it from the remembered frame", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Frame", graph: { nodes: [
      { id: "wave", type: "Wave", shape: "circle", x: 400, y: 190, props: {} },
      { id: "circle", type: "Circle", shape: "circle", x: 520, y: 250, props: {} },
      { id: "bloom", type: "Bloom", shape: "circle", x: 640, y: 310, props: {} },
    ], connections: [{ id: "one", from: "wave", to: "circle", property: "radius" }, { id: "two", from: "circle", to: "bloom", property: "input" }] } }));
    const { container } = render(<App />);
    const canvas = container.querySelector("[data-graph-canvas]")!;
    const transform = (container.querySelector('[data-node-id="wave"]')!.parentElement as HTMLElement).style.transform;
    const [, vx, vy, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    fireEvent.pointerDown(canvas, { button: 0, clientX: 350 * scale + vx, clientY: 140 * scale + vy });
    fireEvent.pointerUp(window, { button: 0, clientX: 690 * scale + vx, clientY: 360 * scale + vy });
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(3);
    expect(container.querySelector("[data-selection-frame-header]")?.textContent).toContain("Область выделения");
    fireEvent.click(screen.getByLabelText("Дублировать область"));
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(3);
    await waitFor(() => expect(stored().graph.nodes).toHaveLength(6), { timeout: 3000 });
    const graph = stored().graph, copies = graph.nodes.slice(3);
    const offsets = copies.map((n, i) => [n.x - graph.nodes[i].x, n.y - graph.nodes[i].y]);
    expect(offsets.every(([x, y]) => x === 0 && y === offsets[0][1])).toBe(true);
    const originalBottom = Math.max(...graph.nodes.slice(0, 3).map((node) => node.y + 28 + 28));
    const copiedFrameTop = Math.min(...copies.map((node) => node.y - 28 - 28));
    expect(copiedFrameTop).toBeGreaterThan(originalBottom);
    expect(graph.connections).toHaveLength(4);
    expect(graph.connections.some((c) => c.from === copies[0].id && c.to === copies[1].id)).toBe(true);
    expect(graph.connections.some((c) => c.from === copies[1].id && c.to === copies[2].id)).toBe(true);
    fireEvent.pointerDown(canvas, { button: 0, clientX: 4000, clientY: 4000 });
    fireEvent.pointerUp(window, { button: 0, clientX: 4000, clientY: 4000 });
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(0);
    const header = container.querySelector('[data-group-box][data-frame-active="false"] [data-selection-frame-header]')!;
    fireEvent.pointerDown(header, { button: 0, clientX: 600, clientY: 300 });
    fireEvent.pointerUp(window, { button: 0, clientX: 600, clientY: 300 });
    expect([...container.querySelectorAll("[data-node-id].selected")].map((n) => n.getAttribute("data-node-id"))).toEqual(["wave", "circle", "bloom"]);
  });

  it("selects and duplicates a persisted frame through its header", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Frame", graph: { nodes: [
      { id: "circle", type: "Circle", shape: "circle", x: 450, y: 240, props: {} },
      { id: "bloom", type: "Bloom", shape: "circle", x: 650, y: 240, props: {} },
    ], connections: [{ id: "wire", from: "circle", to: "bloom", property: "input" }], frames: [{ id: "frame", label: "Группа", nodeIds: ["circle", "bloom"] }] } }));
    const { container } = render(<App />);
    const title = container.querySelector("[data-frame-title]")!;
    fireEvent.pointerDown(title, { button: 0, clientX: 500, clientY: 280 });
    fireEvent.pointerUp(window, { button: 0, clientX: 500, clientY: 280 });
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(2);
    fireEvent.click(screen.getByLabelText("Дублировать рамку"));
    await waitFor(() => expect(stored().graph.nodes).toHaveLength(4), { timeout: 3000 });
    expect(stored().graph.connections).toHaveLength(2);
    expect(container.querySelectorAll("[data-node-id].selected")).toHaveLength(2);
  });

  it("creates a centered random source without wiring position or rotation", async () => {
    render(<App />);
    menu("Случайный граф");
    await waitFor(() => {
      const graph = stored().graph;
      const source = graph.nodes[2];
      expect(source.props.x).toBe(0);
      expect(source.props.y).toBe(0);
      for (const name of ["z", "rot", "rotX", "rotY", "rotZ"]) if (name in source.props) expect(source.props[name]).toBe(0);
      expect(graph.connections.filter((wire) => wire.to === source.id).map((wire) => wire.property)).not.toContain("x");
      expect(graph.connections.filter((wire) => wire.to === source.id).map((wire) => wire.property)).not.toContain("y");
    }, { timeout: 3000 });
  });

  it("places a library node at the exact double-click position, even when another node is nearby", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Manual", graph: { nodes: [
      { id: "old", type: "Circle", shape: "circle", x: 600, y: 138, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    const transform = (container.querySelector('[data-node-id="old"]')!.parentElement as HTMLElement).style.transform;
    const [, vx, vy, scale] = transform.match(/translate\(([-.\d]+)px, ([-.\d]+)px\) scale\(([-.\d]+)\)/)!.map(Number);
    fireEvent.doubleClick(container.querySelector("[data-graph-canvas]")!, { button: 0, clientX: 901, clientY: 241 });
    const tile = [...container.querySelectorAll("[data-node-tile]")].find((element) => element.textContent?.trim() === "Число");
    expect(tile).toBeDefined();
    fireEvent.click(tile!);
    await waitFor(() => {
      const added = stored().graph.nodes.find((node) => node.type === "Number");
      expect(added?.x).toBeCloseTo((901 - vx) / scale, 8);
      expect(added?.y).toBeCloseTo((241 - vy) / scale, 8);
    }, { timeout: 3000 });
    expect(container.querySelector("[data-node-library]")).toBeNull();
  });

  it("adds the particle emitter from the library and edits its controls", async () => {
    const { container } = render(<App />);
    const tile = [...container.querySelectorAll("[data-node-tile]")].find((item) => item.textContent?.trim() === "Частицы");
    expect(tile).toBeDefined(); fireEvent.click(tile!);
    await waitFor(() => expect(stored().graph.nodes.some((item) => item.type === "Particles")).toBe(true));
    const id = stored().graph.nodes.find((item) => item.type === "Particles")!.id;
    fireEvent.contextMenu(container.querySelector(`[data-node-id="${id}"]`)!, { clientX: 200, clientY: 300 });
    for (const name of ["rate", "lifetime", "speed", "angle", "spread", "gravity", "drag", "turbulence", "fadeOut", "radius", "color", "imageWidth", "imageDepth", "imageThickness", "cloudRotX", "cloudRotY"]) expect(container.querySelector(`[data-property="${name}"]`)).not.toBeNull();
    const rate = container.querySelector<HTMLInputElement>('[data-property="rate"] input[type=number]')!;
    fireEvent.focus(rate); fireEvent.change(rate, { target: { value: "80" } }); fireEvent.blur(rate);
    await waitFor(() => expect(stored().graph.nodes.find((item) => item.id === id)?.props.rate).toBe(80));
  });

  it("connects an Image source to the particle image input", async () => {
    localStorage.setItem(PROJECT_KEY, JSON.stringify({ title: "Cloud", graph: { nodes: [
      { id: "img", type: "Image", shape: "circle", x: 100, y: 300, props: {} },
      { id: "p", type: "Particles", shape: "circle", x: 500, y: 300, props: {} },
    ], connections: [] } }));
    const { container } = render(<App />);
    connect("img", "p");
    await waitFor(() => expect(stored().graph.connections).toEqual([expect.objectContaining({ from: "img", to: "p", property: "input" })]));
    fireEvent.contextMenu(container.querySelector('[data-node-id="p"]')!, { clientX: 500, clientY: 300 });
    expect(screen.queryByText(/Для облака подключите узел/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Справка по узлу" }));
    expect(screen.getByText(/Для облака подключите узел/)).toBeTruthy();
  });

  it("creates and deletes a node and removes connections attached to a deleted node", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const originalIds = new Set([...container.querySelectorAll<HTMLElement>("[data-node-id]")].map((node) => node.dataset.nodeId));
    const tile = [...container.querySelectorAll("[data-node-tile]")].find((node) => node.textContent?.trim() === "Число");
    if (!tile) throw new Error("Number node is missing from the library");
    fireEvent.click(tile);
    const added = [...container.querySelectorAll<HTMLElement>("[data-node-id]")].find((node) => !originalIds.has(node.dataset.nodeId));
    expect(added).toBeDefined();
    await waitFor(() => expect(stored().graph.nodes.some((node) => node.id === added!.dataset.nodeId && node.type === "Number")).toBe(true), { timeout: 3000 });
    fireEvent.keyDown(window, { key: "Delete" });
    expect(container.querySelector(`[data-node-id="${added!.dataset.nodeId}"]`)).toBeNull();

    const wave = container.querySelector('[data-node-id="n-wave"]');
    if (!wave) throw new Error("Wave node is missing");
    fireEvent.pointerDown(wave, { button: 0, clientX: 90, clientY: 600 });
    fireEvent.pointerUp(window, { button: 0, clientX: 90, clientY: 600 });
    fireEvent.keyDown(window, { key: "Delete" });
    expect(container.querySelector('[data-node-id="n-wave"]')).toBeNull();
    expect(container.querySelector('[data-wire-label="c-wave-radius"]')).toBeNull();
    await waitFor(() => {
      expect(stored().graph.nodes.some((node) => node.id === "n-wave")).toBe(false);
      expect(stored().graph.connections.some((connection) => connection.from === "n-wave" || connection.to === "n-wave")).toBe(false);
    }, { timeout: 3000 });
  });

  it("connects nodes through the editor and assigns the first free compatible input", async () => {
    const { container } = render(<App />);
    await waitForSave();
    connect("n-counter-hue", "n-circle");
    await waitFor(() => {
      const connection = stored().graph.connections.find((item) => item.from === "n-counter-hue" && item.to === "n-circle");
      expect(connection?.property).toBe("x"); // radius is already occupied by Wave
      expect(container.querySelector(`[data-wire-label="${connection?.id}"]`)).not.toBeNull();
    }, { timeout: 3000 });
  });

  it("asks for a target input and keeps only the connected numeric ports on the card", async () => {
    const { container } = render(<App />);
    const circle = container.querySelector('[data-node-id="n-circle"]')!;
    expect(circle.querySelectorAll('[data-param-port][data-connected="true"]')).toHaveLength(1);
    const edge = container.querySelector('[data-node-id="n-counter-hue"] [data-node-edge="right"]')!;
    fireEvent.pointerDown(edge, { button: 0, clientX: 100, clientY: 300 });
    fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerDown(circle, { button: 0, clientX: 300, clientY: 300 });
    const menu = container.querySelector('[data-target-menu]')!;
    expect(menu).not.toBeNull();
    expect(menu.querySelector<HTMLButtonElement>('[data-target-property="radius"]')?.disabled).toBe(true);
    fireEvent.click(menu.querySelector('[data-target-property="x"]')!);
    expect(circle.querySelectorAll('[data-param-port][data-connected="true"]')).toHaveLength(2);
    expect(circle.querySelector('[data-param-port="x"]')).not.toBeNull();
    fireEvent.doubleClick(container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!, { button: 0 });
    expect(circle.querySelector('[data-param-port="radius"]')).toBeNull();
    expect(circle.querySelector('[data-param-port="x"]')).not.toBeNull();
  });

  it("resets manual and connected numeric values without disconnecting their wires", async () => {
    const { container } = render(<App />);
    await waitForSave();
    fireEvent.contextMenu(container.querySelector('[data-node-id="n-circle"]')!);
    const y = container.querySelector('[data-property="y"]')!;
    const number = y.querySelector<HTMLInputElement>('input[type="number"]')!;
    fireEvent.change(number, { target: { value: "234" } });
    fireEvent.doubleClick(number);
    expect(number.value).toBe("0");
    fireEvent.change(number, { target: { value: "123" } });
    fireEvent.doubleClick(y.querySelector('input[type="range"]')!);
    expect(number.value).toBe("123");
    const radius = container.querySelector('[data-property="radius"]')!;
    expect(radius.querySelector<HTMLInputElement>('input[type="range"]')!.disabled).toBe(true);
    fireEvent.doubleClick(radius.querySelector('[data-live-value="radius"]')!);
    await waitFor(() => {
      const graph = stored().graph;
      expect(graph.nodes.find((n) => n.id === "n-circle")!.props.radius).toBe(0);
      expect(graph.connections.some((c) => c.id === "c-wave-radius")).toBe(true);
    }, { timeout: 3000 });
    expect(radius.querySelector('[data-live-value="radius"]')).not.toBeNull();
  });

  it("uses the numeric step on wheel without scrolling the canvas or breaking typing", async () => {
    const { container } = render(<App />);
    await waitForSave();
    fireEvent.contextMenu(container.querySelector('[data-node-id="n-wave"]')!);
    const field = container.querySelector<HTMLInputElement>('[data-property="frequency"] input[type="number"]')!;
    const world = container.querySelector('[data-wire-id="c-wave-radius"]')!.closest("svg")!.parentElement!;
    const before = world.style.transform;
    fireEvent.change(field, { target: { value: "0.4" } });
    const wheel = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
    fireEvent(field, wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(field.value).toBe("0.41");
    fireEvent.wheel(field, { deltaY: 100 });
    expect(field.value).toBe("0.4");
    expect(world.style.transform).toBe(before);
    fireEvent.change(field, { target: { value: "1.23" } });
    expect(field.value).toBe("1.23");
    fireEvent.change(field, { target: { value: "20" } });
    fireEvent.wheel(field, { deltaY: -100 });
    expect(field.value).toBe("20");
  });

  it("adjusts a connected numeric base with the wheel without changing its connection", async () => {
    const { container } = render(<App />);
    await waitForSave();
    fireEvent.contextMenu(container.querySelector('[data-node-id="n-circle"]')!);
    const live = container.querySelector('[data-live-value="radius"]')!;
    const wheel = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
    fireEvent(live, wheel);
    expect(wheel.defaultPrevented).toBe(true);
    await waitFor(() => {
      const graph = stored().graph;
      expect(graph.nodes.find((node) => node.id === "n-circle")?.props.radius).toBe(7);
      expect(graph.connections.some((connection) => connection.id === "c-wave-radius")).toBe(true);
    }, { timeout: 3000 });
  });

  it("copies three selected nodes with internal links using a Cyrillic keyboard layout", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const ids = ["n-wave", "n-circle", "n-color"];
    for (const id of ids) {
      fireEvent.pointerDown(container.querySelector(`[data-node-id="${id}"]`)!, { button: 0, shiftKey: true, clientX: 100, clientY: 200 });
      fireEvent.pointerUp(window, { button: 0, clientX: 100, clientY: 200 });
    }
    fireEvent.keyDown(window, { ctrlKey: true, key: "с", code: "KeyC" });
    fireEvent.keyDown(window, { ctrlKey: true, key: "м", code: "KeyV" });
    await waitFor(() => {
      const graph = stored().graph;
      const copies = graph.nodes.filter((n) => !["n-counter", "n-color", "n-counter-hue", "n-wave", "n-mouse", "n-sphere", "n-circle", "n-bloom", "n-post"].includes(n.id));
      expect(copies).toHaveLength(3);
      const copyIds = new Set(copies.map((n) => n.id));
      expect(graph.connections.filter((c) => copyIds.has(c.from) && copyIds.has(c.to))).toHaveLength(2);
      expect(graph.connections.filter((c) => copyIds.has(c.from) && !copyIds.has(c.to))).toHaveLength(0);
      expect(container.querySelectorAll('[data-node-id].selected')).toHaveLength(3);
    }, { timeout: 3000 });
  });

  it("saves copies in distinct slots and reopens the original and copy", async () => {
    const view = render(<App />);
    await waitForSave();
    const original = localStorage.getItem(PROJECT_KEY);
    menu("Сохранить копию");
    const key = localStorage.getItem(ACTIVE_KEY);
    expect(key).toMatch(/^nodatu-project-v1:slot:/);
    expect(key).not.toBe(PROJECT_KEY);
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);
    expect(stored(key!).title).toBe("Lens Trails copy");
    fireEvent.change(screen.getByLabelText("Название проекта"), { target: { value: "Моя копия" } });
    await waitFor(() => expect(stored(key!).title).toBe("Моя копия"), { timeout: 3000 });
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);

    view.unmount();
    render(<App />);
    expect((screen.getByLabelText("Название проекта") as HTMLInputElement).value).toBe("Моя копия");
    fireEvent.click(screen.getByTitle("NodaTU · Проекты"));
    const list = screen.getByLabelText("Сохранённые проекты");
    fireEvent.click(within(list).getByText("Lens Trails", { selector: "span" }));
    expect((screen.getByLabelText("Название проекта") as HTMLInputElement).value).toBe("Lens Trails");
    fireEvent.click(screen.getByTitle("NodaTU · Проекты"));
    fireEvent.click(within(screen.getByLabelText("Сохранённые проекты")).getByText("Моя копия", { selector: "span" }));
    expect((screen.getByLabelText("Название проекта") as HTMLInputElement).value).toBe("Моя копия");
    menu("Сохранить копию");
    const secondKey = localStorage.getItem(ACTIVE_KEY);
    expect(secondKey).not.toBe(key);
    expect(stored(key!).title).toBe("Моя копия");
    expect(stored(secondKey!).title).toBe("Моя копия copy");
  });

  it("rejects a corrupt import without changing the current slot, then loads a valid file", async () => {
    const { container } = render(<App />);
    await waitForSave();
    menu("Сохранить копию");
    await new Promise((resolve) => setTimeout(resolve, 850)); // Let the copy's pending autosave finish.
    const active = localStorage.getItem(ACTIVE_KEY)!;
    const original = localStorage.getItem(PROJECT_KEY);
    const before = localStorage.getItem(active);
    const snapshot = stored(active);
    const input = container.querySelector<HTMLInputElement>("[data-project-import]");
    if (!input) throw new Error("Import input is missing");
    const bad = new File([JSON.stringify({ app: "Other", version: 999, title: "Foreign", settings: DEFAULT_RENDER, graph: { nodes: [], connections: [] } })], "foreign.json", { type: "application/json" });
    fireEvent.change(input, { target: { files: [bad] } });
    expect((await screen.findByText(/Импорт отклонён: Файл не является проектом NodaTU/)).textContent).toContain("Импорт отклонён");
    await new Promise((resolve) => setTimeout(resolve, 850));
    expect(localStorage.getItem(active)).toBe(before);
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(9);
    expect((screen.getByLabelText("Название проекта") as HTMLInputElement).value).toBe("Lens Trails copy");

    const removed = snapshot.graph.nodes[0].id;
    const graph: Graph = {
      nodes: snapshot.graph.nodes.filter((node) => node.id !== removed),
      connections: snapshot.graph.connections.filter((connection) => connection.from !== removed && connection.to !== removed),
    };
    const valid = new File([JSON.stringify({ app: "NodaTU", version: 2, title: "Imported", settings: DEFAULT_RENDER, graph })], "valid.nod", { type: "application/json" });
    fireEvent.change(input, { target: { files: [valid] } });
    await screen.findByText("Импортирован valid.nod");
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(8);
    await waitFor(() => {
      expect(stored(active).title).toBe("Imported");
      expect(stored(active).graph.nodes).toHaveLength(8);
    }, { timeout: 3000 });
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);
  });

  it("recovers a damaged saved graph without overwriting it automatically", async () => {
    const first = render(<App />);
    await waitForSave();
    first.unmount();
    const damaged = stored();
    damaged.graph.nodes[0] = null as unknown as Graph["nodes"][number];
    const original = JSON.stringify(damaged);
    localStorage.setItem(PROJECT_KEY, original);
    const { container } = render(<App />);
    expect(screen.getByRole("alert").textContent).toContain("Пропущено 2 повреждённых элементов");
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(8);
    expect(container.querySelectorAll("[data-wire]")).toHaveLength(7);
    // A genuine timer, longer than the editor's 700 ms autosave delay.
    await new Promise((resolve) => setTimeout(resolve, 850));
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);
    fireEvent.click(within(screen.getByRole("alert")).getByText("Сохранить копию"));
    expect(localStorage.getItem(PROJECT_KEY)).toBe(original);
    const key = localStorage.getItem(ACTIVE_KEY);
    expect(stored(key!).graph.nodes).toHaveLength(8);
    expect(stored(key!).graph.connections).toHaveLength(7);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("switches real wire controls in both directions, skipping occupied inputs", async () => {
    const { container } = render(<App />);
    await waitForSave();
    connect("n-counter-hue", "n-circle"); // occupies x; Wave already controls radius
    const label = container.querySelector('[data-wire-label="c-wave-radius"]');
    if (!label) throw new Error("Wave connection is missing");
    const arrows = within(label as HTMLElement);
    expect(wireProperty("c-wave-radius")).toBe("радиус");
    fireEvent.click(arrows.getByRole("button", { name: "Следующее свойство связи" }));
    expect(wireProperty("c-wave-radius")).toBe("Y");
    fireEvent.click(arrows.getByRole("button", { name: "Предыдущее свойство связи" }));
    expect(wireProperty("c-wave-radius")).toBe("радиус");
    fireEvent.click(arrows.getByRole("button", { name: "Предыдущее свойство связи" }));
    expect(wireProperty("c-wave-radius")).toBe("стороны");
    fireEvent.click(arrows.getByRole("button", { name: "Следующее свойство связи" }));
    expect(wireProperty("c-wave-radius")).toBe("радиус");
    const colorArrows = within(container.querySelector<HTMLElement>('[data-wire-label="c-color-fill"]')!);
    fireEvent.click(colorArrows.getByRole("button", { name: "Следующее свойство связи" }));
    expect(wireProperty("c-color-fill")).toBe("цвет обводки");
    fireEvent.click(colorArrows.getByRole("button", { name: "Предыдущее свойство связи" }));
    expect(wireProperty("c-color-fill")).toBe("цвет");
    await waitFor(() => {
      const connections = stored().graph.connections;
      expect(connections.find((item) => item.id === "c-wave-radius")?.property).toBe("radius");
      expect(connections.find((item) => item.from === "n-counter-hue" && item.to === "n-circle")?.property).toBe("x");
    }, { timeout: 3000 });
  });

  it("uses one inspector for right click, pinning, selection and connection arrows", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const circle = container.querySelector('[data-node-id="n-circle"]')!;
    fireEvent.contextMenu(circle, { clientX: 490, clientY: 420 });
    expect(screen.getByRole("dialog", { name: "Параметры узла «Круг»" })).toBeTruthy();
    expect(container.querySelector("[data-node-info]")).toBeNull();
    expect(container.querySelector('[data-live-value="radius"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Следующее свойство связи Радиус" }));
    expect(wireProperty("c-wave-radius")).toBe("X");
    expect(container.querySelector('[data-live-value="x"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Закрепить инспектор" }));
    const wave = container.querySelector('[data-node-id="n-wave"]')!;
    fireEvent.pointerDown(wave, { button: 0, clientX: 90, clientY: 600 });
    fireEvent.pointerUp(window, { button: 0, clientX: 90, clientY: 600 });
    expect(screen.getByRole("dialog", { name: "Параметры узла «Волна»" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Закрыть параметры" }));
    expect(screen.getByRole("button", { name: "Открыть инспектор" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Открыть инспектор" }));
    const selector = container.querySelector('[data-property="waveform"] select')!;
    fireEvent.change(selector, { target: { value: "triangle" } });
    await waitFor(() => expect(stored().graph.nodes.find((n) => n.id === "n-wave")?.props.waveform).toBe("triangle"), { timeout: 3000 });
  });


  it("keeps bypass, duplicate and replace in node tools, while properties remain available by right click", () => {
    const { container } = render(<App />);
    const wave = container.querySelector('[data-node-id="n-wave"]')!;
    fireEvent.pointerEnter(wave, { pointerType: "mouse" });
    const tools = wave.querySelector<HTMLElement>('[data-node-tools]')!;
    expect(tools.querySelectorAll("button")).toHaveLength(3);
    expect(within(tools).getByLabelText("Заменить узел")).toBeTruthy();
    expect(within(tools).queryByLabelText("Информация об узле")).toBeNull();
    expect(within(tools).queryByLabelText(/Удалить/)).toBeNull();
    fireEvent.click(within(tools).getByLabelText("Отключить узел (байпас)"));
    expect(within(tools).getByLabelText("Включить узел")).toBeTruthy();
    const count = container.querySelectorAll('[data-node-id]').length;
    fireEvent.click(within(tools).getByLabelText("Дублировать узел"));
    expect(container.querySelectorAll('[data-node-id]')).toHaveLength(count + 1);
    fireEvent.contextMenu(wave, { clientX: 90, clientY: 600 });
    expect(screen.getByRole("dialog", { name: "Параметры узла «Волна»" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Закрепить инспектор" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Удалить узел/ })).toBeTruthy();
  });

  it("replaces a node using the searchable library and supports undo", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const old = container.querySelector('[data-node-id="n-circle"]')!;
    fireEvent.pointerEnter(old, { pointerType: "mouse" });
    fireEvent.click(within(old as HTMLElement).getByLabelText("Заменить узел"));
    const library = container.querySelector('[data-node-library]')!;
    const search = within(library as HTMLElement).getByLabelText("Поиск узлов по названию и описанию");
    fireEvent.change(search, { target: { value: "Квадрат" } });
    const tile = [...library.querySelectorAll('[data-node-tile]')].find((item) => item.textContent?.includes("Квадрат"));
    expect(tile).toBeTruthy();
    fireEvent.click(tile!);
    expect(container.querySelector('[data-node-id="n-circle"]')).toBeNull();
    await waitFor(() => {
      const graph = stored().graph;
      const square = graph.nodes.find((node) => node.type === "Square")!;
      expect(square).toMatchObject({ x: 490, y: 420 });
      expect(graph.connections.find((c) => c.id === "c-wave-radius")).toBeUndefined();
      expect(graph.connections.find((c) => c.id === "c-color-fill")?.to).toBe(square.id);
      expect(graph.connections.find((c) => c.id === "c-circle-bloom")?.from).toBe(square.id);
    }, { timeout: 3000 });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(container.querySelector('[data-node-id="n-circle"]')).not.toBeNull();
  });

  it("cancels replacement on Escape or outside click without editing the graph", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const old = container.querySelector('[data-node-id="n-circle"]')!;
    const before = stored().graph;
    const open = () => { fireEvent.pointerEnter(old, { pointerType: "mouse" }); fireEvent.click(within(old as HTMLElement).getByLabelText("Заменить узел")); };
    open();
    fireEvent.keyDown(within(container.querySelector('[data-node-library]') as HTMLElement).getByLabelText("Поиск узлов по названию и описанию"), { key: "Escape" });
    expect(container.querySelector('[data-node-library]')).toBeNull();
    expect(container.querySelector('[data-node-id="n-circle"]')).not.toBeNull();
    open();
    fireEvent.pointerDown(container.querySelector('[data-app]')!, { button: 0 });
    expect(container.querySelector('[data-node-library]')).toBeNull();
    expect(stored().graph).toEqual(before);
  });

  it("saves independent frame and display settings and provides one recording control", async () => {
    const { container } = render(<App />);
    await waitForSave();
    expect(container.querySelectorAll("[data-render-record]")).toHaveLength(1);
    fireEvent.click(screen.getByTitle("Настройки рендера"));
    fireEvent.change(screen.getByLabelText("Соотношение кадра"), { target: { value: "9:16" } });
    fireEvent.change(screen.getByLabelText("Разрешение кадра"), { target: { value: "540" } });
    fireEvent.change(screen.getByLabelText("Показ сцены"), { target: { value: "fill" } });
    await waitFor(() => {
      const saved = JSON.parse(localStorage.getItem(PROJECT_KEY)!);
      expect(saved.settings).toMatchObject({ aspectRatio: "9:16", resolution: 540, displayMode: "fill" });
    }, { timeout: 3000 });
    expect((container.querySelector("[data-render-canvas]") as HTMLCanvasElement).style.objectFit).toBe("cover");
  });


  it("highlights on hover, leaves single clicks inert and deletes only on double click", () => {
    const { container } = render(<App />);
    const wire = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    fireEvent.pointerMove(wire, { pointerType: "mouse" });
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')?.getAttribute("data-highlighted")).toBe("true");
    expect(container.querySelector('[data-wire-actions]')).toBeNull();
    fireEvent.click(wire, { detail: 1 });
    fireEvent.click(wire, { detail: 1 });
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).not.toBeNull();
    expect(container.querySelector('[data-wire-menu], [data-wire-insert-menu]')).toBeNull();
    fireEvent.doubleClick(wire, { button: 0 });
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-quick-action="undo"]')!);
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-quick-action="redo"]')!);
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).toBeNull();
  });

  it("shows all compatible nodes without scrolling near the canvas edge and dismisses on outside click or Escape", () => {
    const { container } = render(<App />);
    const line = container.querySelector('[data-wire-id="c-circle-bloom"] .wire-hit')!;
    const root = line.closest("svg")!.parentElement!.parentElement!;
    vi.spyOn(root, "clientWidth", "get").mockReturnValue(800);
    vi.spyOn(root, "clientHeight", "get").mockReturnValue(300);
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, right: 800, bottom: 300, width: 800, height: 300, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.contextMenu(line, { clientX: 790, clientY: 290 });
    const menu = container.querySelector<HTMLElement>('[data-wire-insert-menu]')!;
    expect(menu.querySelectorAll('[data-wire-insert-type]').length).toBeGreaterThan(10);
    expect(menu.className).not.toContain("overflow-y-auto");
    expect(parseFloat(menu.style.left) + parseFloat(menu.style.width)).toBeLessThanOrEqual(800);
    expect(parseFloat(menu.style.top)).toBeGreaterThanOrEqual(0);
    fireEvent.pointerDown(root, { button: 0 });
    expect(container.querySelector('[data-wire-insert-menu]')).toBeNull();
    fireEvent.contextMenu(line, { clientX: 790, clientY: 290 });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(container.querySelector('[data-wire-insert-menu]')).toBeNull();
  });

  it("allows middle-button panning from a wire", () => {
    const { container } = render(<App />);
    const line = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    const world = line.closest("svg")!.parentElement!;
    const before = world.style.transform;
    fireEvent.pointerDown(line, { button: 1, pointerType: "mouse", clientX: 200, clientY: 300 });
    fireEvent.pointerMove(window, { buttons: 4, clientX: 250, clientY: 320 });
    fireEvent.pointerUp(window, { button: 1 });
    expect(world.style.transform).not.toBe(before);
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).not.toBeNull();
  });

  it.each([
    ["c-wave-radius", "Number", "value", "radius", "Число"],
    ["c-color-fill", "Color Adjust", "inputColor", "color", "Коррекция цвета"],
  ])("inserts into %s and selects its properties", async (wireId, type, input, targetProperty, label) => {
    const { container } = render(<App />);
    await waitForSave();
    const before = stored().graph;
    const wire = before.connections.find((c) => c.id === wireId)!;
    const from = before.nodes.find((n) => n.id === wire.from)!, to = before.nodes.find((n) => n.id === wire.to)!;
    fireEvent.contextMenu(container.querySelector(`[data-wire-id="${wireId}"] .wire-hit`)!, { clientX: 200, clientY: 450 });
    const menu = screen.getByRole("dialog", { name: "Вставить узел в связь" });
    fireEvent.click(within(menu).getByRole("button", { name: label }));
    expect(screen.getByRole("dialog", { name: `Параметры узла «${label}»` })).toBeTruthy();
    await waitFor(() => {
      const graph = stored().graph;
      const middle = graph.nodes.find((n) => n.type === type && !before.nodes.some((old) => old.id === n.id))!;
      expect(middle).toBeTruthy();
      expect(middle.x).toBe((from.x + to.x) / 2); expect(middle.y).toBe((from.y + to.y) / 2);
      expect(graph.connections.some((c) => c.from === wire.from && c.to === middle.id && c.property === input)).toBe(true);
      expect(graph.connections.some((c) => c.id === wireId && c.from === middle.id && c.to === wire.to && c.property === targetProperty)).toBe(true);
      expect(container.querySelector(`[data-node-id="${middle.id}"]`)?.className).toContain("selected");
    }, { timeout: 3000 });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => expect(stored().graph.connections.find((c) => c.id === wireId)?.from).toBe(wire.from), { timeout: 3000 });
  });


  it("keeps the connection menu and disconnect action for touch", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const line = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    fireEvent.pointerMove(line, { pointerType: "touch", clientX: 200, clientY: 500 });
    fireEvent.pointerDown(line, { pointerType: "touch", clientX: 200, clientY: 500 });
    expect(container.querySelector("[data-wire-actions]")).toBeNull();
    fireEvent.click(line, { clientX: 200, clientY: 500 });
    const menu = container.querySelector('[data-wire-menu]')!;
    expect(menu).not.toBeNull();
    fireEvent.click(within(menu as HTMLElement).getByText("Отключить"));
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).toBeNull();
  });


  it("routes two wires between the same nodes separately and clicks each before restoring the single route", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const original = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!.getAttribute("d");
    connect("n-wave", "n-circle");
    await waitFor(() => expect(stored().graph.connections.filter((c) => c.from === "n-wave" && c.to === "n-circle")).toHaveLength(2), { timeout: 3000 });
    const wires = stored().graph.connections.filter((c) => c.from === "n-wave" && c.to === "n-circle");
    const path = (id: string) => container.querySelector(`[data-wire-id="${id}"] .wire-hit`)!;
    expect(path(wires[0].id).getAttribute("d")).not.toBe(path(wires[1].id).getAttribute("d"));
    const labels = wires.map((wire) => container.querySelector<HTMLElement>(`[data-wire-label="${wire.id}"]`)!);
    expect(labels[0].style.top).not.toBe(labels[1].style.top);
    for (const wire of wires) {
      fireEvent.contextMenu(path(wire.id), { clientX: 300, clientY: 300 });
      expect(container.querySelector("[data-wire-insert-menu]")).not.toBeNull();
      fireEvent.keyDown(window, { key: "Escape" });
    }
    fireEvent.doubleClick(path(wires[1].id), { button: 0 });
    expect(container.querySelector(`[data-wire-id="${wires[1].id}"]`)).toBeNull();
    expect(path(wires[0].id).getAttribute("d")).toBe(original);
  });


  it("pins every main-menu action, persists globally across projects and reloads, and unpins immediately", async () => {
    const view = render(<App />);
    await waitForSave();
    const quick = () => view.container.querySelector('[data-quick-actions]')!;
    expect([...quick().querySelectorAll('[data-quick-action]')].map((e) => e.getAttribute('data-quick-action'))).toEqual(["undo", "redo"]);
    expect((quick().querySelector('[data-quick-action="undo"]') as HTMLButtonElement).disabled).toBe(true);
    expect((quick().querySelector('[data-quick-action="redo"]') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTitle("Главное меню"));
    expect(view.container.querySelectorAll('[data-menu-action]')).toHaveLength(24);
    expect(view.container.querySelectorAll('[data-menu-action] button[aria-pressed]')).toHaveLength(24);
    fireEvent.click(screen.getByLabelText("Закрепить: Включить привязку к сетке"));
    fireEvent.click(screen.getByLabelText("Открепить: Отменить"));
    expect(quick().querySelector('[data-quick-action="undo"]')).toBeNull();
    expect(quick().querySelector('[data-quick-action="snap"]')).not.toBeNull();
    fireEvent.click(screen.getByTitle("Главное меню"));
    fireEvent.click(quick().querySelector('[data-quick-action="snap"]')!);
    expect(quick().querySelector('[data-quick-action="snap"]')?.getAttribute("title")).toBe("Отключить привязку к сетке");
    menu("Сохранить копию");
    expect(quick().querySelector('[data-quick-action="snap"]')).not.toBeNull();
    const saved = JSON.parse(localStorage.getItem("nodatu-ui-prefs-v1")!);
    expect(saved.pinnedActions).toEqual(["redo", "snap"]);
    expect(localStorage.getItem(localStorage.getItem(ACTIVE_KEY)!)!).not.toContain("pinnedActions");
    view.unmount();
    const restored = render(<App />);
    expect([...restored.container.querySelectorAll('[data-quick-action]')].map((e) => e.getAttribute('data-quick-action'))).toEqual(["redo", "snap"]);
    fireEvent.click(screen.getByTitle("Главное меню"));
    fireEvent.click(screen.getByLabelText("Открепить: Повторить"));
    fireEvent.click(screen.getByLabelText("Открепить: Включить привязку к сетке"));
    expect(restored.container.querySelector('[data-quick-actions]')).toBeNull();
    restored.unmount();
    const empty = render(<App />);
    expect(empty.container.querySelector('[data-quick-actions]')).toBeNull();
  });

  it("undoes and redoes wire deletion and insertion as individual steps via the toolbar", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const quick = (id: string) => container.querySelector<HTMLButtonElement>(`[data-quick-action="${id}"]`)!;
    const line = () => container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    fireEvent.doubleClick(line(), { button: 0 });
    expect(line()).toBeNull();
    expect(quick("undo").disabled).toBe(false);
    fireEvent.click(quick("undo"));
    expect(line()).not.toBeNull();
    fireEvent.click(quick("redo"));
    expect(line()).toBeNull();
    fireEvent.click(quick("undo"));
    fireEvent.contextMenu(line(), { clientX: 220, clientY: 500 });
    fireEvent.click(within(screen.getByRole("dialog", { name: "Вставить узел в связь" })).getByRole("button", { name: "Число" }));
    const addedId = container.querySelector<HTMLElement>('[data-node-id].selected')!.dataset.nodeId!;
    expect(container.querySelector(`[data-node-id="${addedId}"]`)).not.toBeNull();
    fireEvent.click(quick("undo"));
    expect(container.querySelector(`[data-node-id="${addedId}"]`)).toBeNull();
    expect(line()).not.toBeNull();
    fireEvent.click(quick("redo"));
    expect(container.querySelector(`[data-node-id="${addedId}"]`)).not.toBeNull();
    await waitFor(() => expect(stored().graph.nodes.some((node) => node.id === addedId)).toBe(true), { timeout: 3000 });
  });

  it("locks both history controls and keyboard shortcuts until recording stops", async () => {
    class Recorder {
      static isTypeSupported() { return true; }
      state = "inactive";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.onstop?.(); }
    }
    vi.stubGlobal("MediaRecorder", Recorder);
    const capture = vi.spyOn(HTMLCanvasElement.prototype, "captureStream").mockReturnValue({ getTracks: () => [] } as unknown as MediaStream);
    try {
      const { container } = render(<App />);
      await waitForSave();
      const quick = (id: string) => container.querySelector<HTMLButtonElement>(`[data-quick-action="${id}"]`)!;
      fireEvent.doubleClick(container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!, { button: 0 });
      expect(quick("undo").disabled).toBe(false);
      fireEvent.click(quick("undo"));
      fireEvent.click(quick("redo"));
      // Create both a past and a future step so both controls would otherwise be enabled.
      fireEvent.doubleClick(container.querySelector('[data-wire-id="c-color-fill"] .wire-hit')!, { button: 0 });
      fireEvent.click(quick("undo"));
      expect(quick("undo").disabled).toBe(false);
      expect(quick("redo").disabled).toBe(false);
      fireEvent.click(screen.getByLabelText("Записать окно вывода"));
      expect(quick("undo").disabled).toBe(true);
      expect(quick("redo").disabled).toBe(true);
      fireEvent.keyDown(window, { key: "z", ctrlKey: true });
      fireEvent.keyDown(window, { key: "y", ctrlKey: true });
      fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
      expect(container.querySelector('[data-wire-id="c-wave-radius"]')).toBeNull();
      expect(container.querySelector('[data-wire-id="c-color-fill"]')).not.toBeNull();
      fireEvent.click(screen.getByTitle("Главное меню"));
      expect((container.querySelector('[data-menu-action="undo"] button') as HTMLButtonElement).disabled).toBe(true);
      expect((container.querySelector('[data-menu-action="redo"] button') as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getByTitle("Главное меню"));
      fireEvent.click(screen.getByLabelText("Остановить запись окна вывода"));
      expect(quick("undo").disabled).toBe(false);
      fireEvent.click(quick("undo"));
      expect(container.querySelector('[data-wire-id="c-wave-radius"]')).not.toBeNull();
    } finally { capture.mockRestore(); vi.unstubAllGlobals(); }
  });

});
