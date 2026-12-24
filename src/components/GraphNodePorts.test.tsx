// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { GraphEditor, GraphNodeCard, getWireGeometries } from "./GraphEditor";
import { NODE_MAP } from "../lib/nodes";
import { oscStore } from "../lib/stores";
import type { Connection, GraphNode } from "../lib/types";

const target: GraphNode = { id: "target", type: "3D Rotate", x: 400, y: 300, shape: "circle", props: {} };
const source: GraphNode = { id: "z-source", type: "Number", x: 100, y: 300, shape: "circle", props: {} };
const handlers = { onPointerDown: vi.fn(), onDuplicate: vi.fn(), onReplace: vi.fn(), onToggleBypass: vi.fn(), onToggleExpand: vi.fn(), onNodeContext: vi.fn(), onStartLink: vi.fn(), onRequestLibrary: vi.fn(), onHoverNode: vi.fn() };
const wire = (id: string, property: string): Connection => ({ id, from: source.id, to: target.id, property });
afterEach(cleanup);

describe("dynamic numeric ports", () => {
  it("shows a permanent label and reveals numeric ports for a compatible drag or connection", () => {
    const make = (connections: Connection[], isTarget = false) => <GraphNodeCard node={target} selected={false} linkFrom={isTarget ? source : null} isTarget={isTarget} connections={connections} {...handlers} />;
    const { container, rerender } = render(make([]));
    const numeric = NODE_MAP[target.type].props.filter((prop) => prop.type === "number");
    expect(container.querySelector("[data-node-label]")?.textContent).toBe(NODE_MAP[target.type].label);
    expect(container.querySelector("[data-node-label]")?.getAttribute("title")).toContain("поворот X");
    expect(container.querySelectorAll("[data-param-port]")).toHaveLength(0);
    rerender(make([], true));
    expect([...container.querySelectorAll<HTMLElement>("[data-param-port]")].map((el) => el.dataset.paramPort)).toEqual(numeric.map((prop) => prop.name));
    rerender(make([wire("a", "rotX"), wire("b", "rotY")]));
    expect([...container.querySelectorAll<HTMLElement>("[data-param-port]")].map((el) => el.dataset.paramPort)).toEqual(["rotX", "rotY"]);
    expect(container.querySelectorAll('[data-param-port][data-connected="true"]')).toHaveLength(2);
    rerender(make([wire("a", "rotX")]));
    expect(container.querySelector('[data-param-port="rotY"]')).toBeNull();
    rerender(make([]));
    expect(container.querySelector("[data-node-label]" )?.textContent).toBe(NODE_MAP[target.type].label);
  });

  it("keeps the name visible when bypassed without overlaying the glyph", () => {
    const { container } = render(<GraphNodeCard node={{ ...target, bypassed: true }} selected={false} linkFrom={null} isTarget={false} connections={[]} {...handlers} />);
    expect(container.querySelector("[data-node-label]")?.textContent).toBe(NODE_MAP[target.type].label);
    expect(container.querySelector("[data-node-id]")?.textContent).not.toContain("ø");
    expect(container.querySelector("[data-node-glyph] svg")?.getAttribute("width")).toBe("50.4");
  });

  it("counter-scales the label independently of graph zoom", () => {
    const card = (viewScale: number) => <GraphNodeCard viewScale={viewScale} node={target} selected={false} linkFrom={null} isTarget={false} connections={[]} {...handlers} />;
    const { container, rerender } = render(card(0.8));
    expect((container.querySelector("[data-node-label]") as HTMLElement).style.transform).toBe("scale(1.25) translateX(-50%)");
    rerender(card(2));
    expect((container.querySelector("[data-node-label]") as HTMLElement).style.transform).toBe("scale(0.5) translateX(-50%)");
  });

  it("keeps parameter badges and their wire anchors in screen coordinates and clears the bottom output", () => {
    for (const scale of [0.8, 2.5, 3]) {
      const { container, unmount } = render(<GraphNodeCard viewScale={scale} node={target} selected={false} linkFrom={null} isTarget={false} connections={[wire("a", "rotX")]} {...handlers} />);
      const badges = container.querySelector<HTMLElement>("[data-param-ports]")!;
      const label = container.querySelector<HTMLElement>("[data-node-label]")!;
      expect(badges.style.transform).toBe(`scale(${1 / scale})`);
      expect((parseFloat(label.style.top) - 56) * scale).toBeGreaterThanOrEqual(23);
      const ports = new Map([[target.id, ["rotX"]]]);
      const path = getWireGeometries([wire("a", "rotX")], new Map([[source.id, source], [target.id, target]]), undefined, ports, scale).get("a")!.path;
      const end = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number).slice(-2);
      expect((end[1] - target.y - 28) * scale).toBeCloseTo(10);
      unmount();
    }
  });

  it("keeps the bottom output clear when no parameter badges are shown", () => {
    for (const scale of [0.8, 2.5, 3]) {
      const { container, unmount } = render(<GraphNodeCard viewScale={scale} node={target} selected={false} linkFrom={null} isTarget={false} connections={[]} {...handlers} />);
      const top = parseFloat(container.querySelector<HTMLElement>("[data-node-label]")!.style.top);
      expect(top).toBeGreaterThan(56 + 7);
      unmount();
    }
  });

  it("separates bundle captions in screen space at every zoom", () => {
    const wires = [wire("a", "rotX"), wire("b", "rotY")];
    const nodes = new Map([[source.id, source], [target.id, target]]);
    for (const scale of [0.5, 2.5, 3]) {
      const geometry = getWireGeometries(wires, nodes, undefined, new Map([[target.id, ["rotX", "rotY"]]]), scale);
      expect((geometry.get("b")!.midpoint.y - geometry.get("a")!.midpoint.y) * scale).toBeCloseTo(32);
      expect([...geometry.values()].some((item) => item.labelAnchor)).toBe(true);
    }
  });

  it("routes the wire endpoint to its port, including reverse-id lanes and moving the target", () => {
    const nodes = new Map([[source.id, source], [target.id, target]]);
    const wires = [wire("a", "rotX"), wire("b", "rotY")];
    const ports = new Map([[target.id, ["rotX", "rotY"]]]);
    const geometries = getWireGeometries(wires, nodes, new Map([[target.id, { x: 30, y: 40 }]]), ports);
    const end = (path: string) => path.match(/-?\d+(?:\.\d+)?/g)!.map(Number).slice(-2);
    expect(end(geometries.get("a")!.path)).toEqual([402, 378]);
    expect(end(geometries.get("b")!.path)).toEqual([402, 398]);
  });

  it("grows Blend figure input ports dynamically and anchors each wire to its own slot", () => {
    const blend: GraphNode = { id: "blend", type: "Blend", x: 500, y: 300, shape: "circle", props: {} };
    const fig: GraphNode = { id: "fig", type: "Circle", x: 100, y: 300, shape: "circle", props: {} };
    const make = (connections: Connection[], isTarget = false) => (
      <GraphNodeCard node={blend} selected={false} linkFrom={isTarget ? fig : null} isTarget={isTarget} connections={connections} {...handlers} />
    );
    const w = (id: string, property: string): Connection => ({ id, from: fig.id, to: blend.id, property, accent: "scene" });
    const portsOf = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>("[data-param-port]")].map((el) => [
      el.dataset.paramPort,
      el.dataset.connected,
      el.dataset.blendAddPort ?? "false",
    ]);

    const { container, rerender } = render(make([]));
    expect(portsOf(container)).toEqual([["input", "false", "true"]]);

    rerender(make([w("c1", "input")], true));
    expect(portsOf(container)).toEqual([
      ["input", "true", "false"],
      ["overlay", "false", "true"],
    ]);

    rerender(make([w("c1", "input"), w("c2", "overlay")]));
    expect(portsOf(container)).toEqual([
      ["input", "true", "false"],
      ["overlay", "true", "false"],
      ["input3", "false", "true"],
    ]);

    const wires = [w("c1", "input"), w("c2", "overlay"), w("c3", "input3")];
    rerender(make(wires));
    expect(portsOf(container)).toEqual([
      ["input", "true", "false"],
      ["overlay", "true", "false"],
      ["input3", "true", "false"],
      ["input4", "false", "true"],
    ]);

    const geometries = getWireGeometries(wires, new Map([[fig.id, fig], [blend.id, blend]]), undefined, new Map([[blend.id, ["input", "overlay", "input3", "input4"]]]));
    const endY = (path: string) => path.match(/-?\d+(?:\.\d+)?/g)!.map(Number).slice(-1)[0];
    expect(wires.map((item) => endY(geometries.get(item.id)!.path))).toEqual([338, 358, 378]);
  });

  it("auto-routes dropping onto an occupied Blend port to the next free slot", () => {
    const blend: GraphNode = { id: "blend", type: "Blend", x: 500, y: 300, shape: "circle", props: {} };
    const a: GraphNode = { id: "a", type: "Circle", x: 100, y: 200, shape: "circle", props: {} };
    const b: GraphNode = { id: "b", type: "Square", x: 100, y: 300, shape: "circle", props: {} };
    const c: GraphNode = { id: "c", type: "Triangle", x: 100, y: 400, shape: "circle", props: {} };
    const graph = {
      nodes: [a, b, c, blend],
      connections: [
        { id: "c1", from: "a", to: "blend", property: "input", accent: "scene" as const },
        { id: "c2", from: "b", to: "blend", property: "overlay", accent: "scene" as const },
      ],
    };
    const onAddConnection = vi.fn();
    const { container } = render(
      <GraphEditor
        graph={graph}
        view={{ x: 0, y: 0, scale: 1 }}
        onViewChange={vi.fn()}
        onFitView={vi.fn()}
        selectedIds={[]}
        onSelect={vi.fn()}
        onMoveNodes={vi.fn()}
        onCreateFrame={vi.fn()}
        onRenameFrame={vi.fn()}
        onDeleteFrame={vi.fn()}
        onToggleGroup={vi.fn()}
        onDeleteGroup={vi.fn()}
        onAddConnection={onAddConnection}
        onSetConnectionProperty={vi.fn()}
        onSetConnectionChannel={vi.fn()}
        onDisconnect={vi.fn()}
        onInsertWireNode={vi.fn()}
        onOpenProperties={vi.fn()}
        onToggleBypass={vi.fn()}
        onToggleExpand={vi.fn()}
        onDuplicate={vi.fn()}
        onDuplicateGroup={vi.fn()}
        onReplace={vi.fn()}
        onOpenLibraryAt={vi.fn()}
        onRequestLibrary={vi.fn()}
        pendingLink={{ from: "c", point: { x: 500, y: 300 } }}
        onPendingLinkChange={vi.fn()}
        snap={false}
        onToast={vi.fn()}
      />,
    );
    const occupiedPort = container.querySelector<HTMLElement>('[data-node-id="blend"] [data-param-port="input"]')!;
    fireEvent.pointerDown(occupiedPort, { button: 0 });
    expect(onAddConnection).toHaveBeenCalledWith("c", "blend", "input3", undefined);
  });

  it("hides captions in far overview zooms while keeping icons and hover-revealed wire labels", () => {
    const graph = {
      nodes: [source, target],
      connections: [wire("a", "rotX")],
    };
    const make = (scale: number) => (
      <GraphEditor
        graph={graph}
        view={{ x: 0, y: 0, scale }}
        onViewChange={vi.fn()}
        onFitView={vi.fn()}
        selectedIds={[]}
        onSelect={vi.fn()}
        onMoveNodes={vi.fn()}
        onCreateFrame={vi.fn()}
        onRenameFrame={vi.fn()}
        onDeleteFrame={vi.fn()}
        onToggleGroup={vi.fn()}
        onDeleteGroup={vi.fn()}
        onAddConnection={vi.fn()}
        onSetConnectionProperty={vi.fn()}
        onSetConnectionChannel={vi.fn()}
        onDisconnect={vi.fn()}
        onInsertWireNode={vi.fn()}
        onOpenProperties={vi.fn()}
        onToggleBypass={vi.fn()}
        onToggleExpand={vi.fn()}
        onDuplicate={vi.fn()}
        onDuplicateGroup={vi.fn()}
        onReplace={vi.fn()}
        onOpenLibraryAt={vi.fn()}
        onRequestLibrary={vi.fn()}
        pendingLink={null}
        onPendingLinkChange={vi.fn()}
        snap={false}
        onToast={vi.fn()}
      />
    );
    const { container, rerender } = render(make(0.33));
    expect(container.querySelectorAll("[data-node-id]")).toHaveLength(2);
    expect(container.querySelector("[data-node-glyph]")).not.toBeNull();
    expect(container.querySelector("[data-node-label]")).toBeNull();
    expect(container.querySelector("[data-param-port]")).toBeNull();
    expect(container.querySelector("[data-wire-label]")).toBeNull();
    expect(container.querySelector("[data-toggle-labels]")?.getAttribute("aria-pressed")).toBe("false");

    fireEvent.pointerMove(container.querySelector('[data-wire-id="a"] .wire-hit')!, { pointerType: "mouse" });
    expect(container.querySelector('[data-wire-label="a"] [data-wire-property]')?.textContent).toBe("поворот X");
    fireEvent.pointerLeave(container.querySelector('[data-wire-id="a"] .wire-hit')!, { pointerType: "mouse", relatedTarget: document.body });
    expect(container.querySelector('[data-wire-label="a"]')).toBeNull();

    fireEvent.click(container.querySelector("[data-toggle-labels]")!);
    expect(container.querySelector("[data-node-label]")).not.toBeNull();
    expect(container.querySelector("[data-param-port]")).not.toBeNull();
    expect(container.querySelector("[data-wire-label]")).not.toBeNull();
    fireEvent.click(container.querySelector("[data-toggle-labels]")!);
    expect(container.querySelector("[data-node-label]")).toBeNull();
    expect(container.querySelector("[data-wire-label]")).toBeNull();

    rerender(make(0.75));
    expect(container.querySelector("[data-node-label]")).not.toBeNull();
    expect(container.querySelector("[data-wire-label]")).not.toBeNull();
  });

  it("shows live value bars for OSC Hub channels on the card", () => {
    const hub: GraphNode = { id: "hub", type: "OSC Hub", x: 200, y: 200, shape: "circle", props: { channels: "/track/1/volume\n/tempo" } };
    oscStore.entries.set("/track/1/volume", { address: "/track/1/volume", value: 0.4, values: [0.4], updatedMs: Date.now(), count: 1 });
    oscStore.entries.set("/tempo", { address: "/tempo", value: 120, values: [120], updatedMs: Date.now(), count: 1 });
    const make = () => <GraphNodeCard node={hub} selected={false} linkFrom={null} isTarget={false} connections={[]} {...handlers} />;
    const { container, rerender } = render(make());
    expect(container.querySelector('[data-osc-hub-channel="/track/1/volume"] [data-osc-hub-fill]')?.getAttribute("style")).toContain("width: 40%");
    expect(container.querySelector('[data-osc-hub-channel="/tempo"] [data-osc-hub-value]')?.textContent).toBe("120");
    oscStore.entries.set("/track/1/volume", { address: "/track/1/volume", value: 0.85, values: [0.85], updatedMs: Date.now(), count: 2 });
    rerender(make());
    expect(container.querySelector('[data-osc-hub-channel="/track/1/volume"] [data-osc-hub-fill]')?.getAttribute("style")).toContain("width: 85%");
    oscStore.entries.clear();
  });
});
