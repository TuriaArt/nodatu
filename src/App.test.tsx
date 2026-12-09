// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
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
  fireEvent.click(screen.getByText(label));
}

function wireProperty(id: string): string | null {
  return document.querySelector(`[data-wire-label="${id}"] [data-wire-property]`)?.textContent ?? null;
}

/** Start a wire, release it on empty space, and finish it on a compatible node. */
function connect(fromId: string, toId: string) {
  const edge = document.querySelector(`[data-node-id="${fromId}"] [data-node-edge="right"]`);
  const target = document.querySelector(`[data-node-id="${toId}"]`);
  if (!edge || !target) throw new Error("Connection nodes are missing");
  fireEvent.pointerDown(edge, { button: 0, clientX: 100, clientY: 300 });
  fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 300 });
  fireEvent.pointerDown(target, { button: 0, clientX: 300, clientY: 300 });
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe("the actual editor", () => {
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
    expect(container.querySelectorAll('[data-wire-label="c-color-fill"] button')).toHaveLength(0);
    await waitFor(() => {
      const connections = stored().graph.connections;
      expect(connections.find((item) => item.id === "c-wave-radius")?.property).toBe("radius");
      expect(connections.find((item) => item.from === "n-counter-hue" && item.to === "n-circle")?.property).toBe("x");
    }, { timeout: 3000 });
  });

  it("uses one inspector for right click and information, pinning, selection and connection arrows", async () => {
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


  it("tracks wire hover at the cursor, clamps to the canvas, and hides immediately on leave", () => {
    const { container } = render(<App />);
    const wire = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    const root = wire.closest("svg")!.parentElement!.parentElement!;
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue({ left: 10, top: 20, right: 810, bottom: 620, width: 800, height: 600, x: 10, y: 20, toJSON: () => ({}) });
    const actions = () => container.querySelector<HTMLElement>('[data-wire-actions="c-wave-radius"]');
    fireEvent.pointerMove(wire, { pointerType: "mouse", clientX: 210, clientY: 320 });
    expect(actions()?.style.left).toBe("167px");
    expect(actions()?.style.top).toBe("301px");
    fireEvent.pointerMove(wire, { pointerType: "mouse", clientX: 310, clientY: 370 });
    expect(actions()?.style.left).toBe("267px");
    expect(actions()?.style.top).toBe("351px");
    fireEvent.pointerMove(wire, { pointerType: "mouse", clientX: 809, clientY: 21 });
    expect(actions()?.style.left).toBe("734px");
    expect(actions()?.style.top).toBe("2px");
    fireEvent.pointerLeave(wire, { relatedTarget: actions() });
    expect(actions()).not.toBeNull(); // Controls must remain clickable.
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [actions()!, wire] });
    fireEvent.pointerMove(actions()!, { pointerType: "mouse", clientX: 400, clientY: 300 });
    expect(actions()?.style.left).toBe("357px");
    expect(actions()?.style.top).toBe("281px");
    Reflect.deleteProperty(document, "elementsFromPoint");
    fireEvent.pointerLeave(actions()!, { relatedTarget: root });
    expect(actions()).toBeNull();
    fireEvent.pointerMove(wire, { pointerType: "mouse", clientX: 11, clientY: 619 });
    expect(actions()?.style.left).toBe("0px");
    expect(actions()?.style.top).toBe("562px");
    fireEvent.pointerLeave(wire, { relatedTarget: root });
    expect(actions()).toBeNull();
  });

  it("deletes a wire with one click on its hover trash button", async () => {
    const { container } = render(<App />);
    await waitForSave();
    const line = container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!;
    fireEvent.pointerMove(line, { pointerType: "mouse", clientX: 220, clientY: 500 });
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')?.getAttribute("data-highlighted")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Удалить связь" }));
    expect(container.querySelector('[data-wire-id="c-wave-radius"]')).toBeNull();
    expect(container.querySelector("[data-wire-menu]")).toBeNull();
    await waitFor(() => expect(stored().graph.connections.some((c) => c.id === "c-wave-radius")).toBe(false), { timeout: 3000 });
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
    fireEvent.pointerMove(container.querySelector(`[data-wire-id="${wireId}"] .wire-hit`)!, { pointerType: "mouse", clientX: 200, clientY: 450 });
    fireEvent.click(screen.getByRole("button", { name: "Вставить узел в связь" }));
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
      fireEvent.click(path(wire.id), { clientX: 300, clientY: 300 });
      expect(container.querySelector("[data-wire-menu]")?.getAttribute("data-wire-menu")).toBe(wire.id);
      fireEvent.keyDown(window, { key: "Escape" });
    }
    fireEvent.pointerMove(path(wires[1].id), { pointerType: "mouse", clientX: 300, clientY: 300 });
    fireEvent.click(screen.getByRole("button", { name: "Удалить связь" }));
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
    expect(view.container.querySelectorAll('[data-menu-action]')).toHaveLength(20);
    expect(view.container.querySelectorAll('[data-menu-action] button[aria-pressed]')).toHaveLength(20);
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
    fireEvent.pointerMove(line(), { pointerType: "mouse", clientX: 220, clientY: 500 });
    fireEvent.click(screen.getByRole("button", { name: "Удалить связь" }));
    expect(line()).toBeNull();
    expect(quick("undo").disabled).toBe(false);
    fireEvent.click(quick("undo"));
    expect(line()).not.toBeNull();
    fireEvent.click(quick("redo"));
    expect(line()).toBeNull();
    fireEvent.click(quick("undo"));
    fireEvent.pointerMove(line(), { pointerType: "mouse", clientX: 220, clientY: 500 });
    fireEvent.click(screen.getByRole("button", { name: "Вставить узел в связь" }));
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
      fireEvent.pointerMove(container.querySelector('[data-wire-id="c-wave-radius"] .wire-hit')!, { pointerType: "mouse", clientX: 220, clientY: 500 });
      fireEvent.click(screen.getByRole("button", { name: "Удалить связь" }));
      expect(quick("undo").disabled).toBe(false);
      fireEvent.click(quick("undo"));
      fireEvent.click(quick("redo"));
      // Create both a past and a future step so both controls would otherwise be enabled.
      fireEvent.pointerMove(container.querySelector('[data-wire-id="c-color-fill"] .wire-hit')!, { pointerType: "mouse", clientX: 220, clientY: 500 });
      fireEvent.click(screen.getByRole("button", { name: "Удалить связь" }));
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
