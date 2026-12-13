// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { GraphNodeCard, getWireGeometries } from "./GraphEditor";
import { NODE_MAP } from "../lib/nodes";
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
    const { container, rerender } = render(card(0.5));
    expect((container.querySelector("[data-node-label]") as HTMLElement).style.transform).toBe("scale(2) translateX(-50%)");
    rerender(card(2));
    expect((container.querySelector("[data-node-label]") as HTMLElement).style.transform).toBe("scale(0.5) translateX(-50%)");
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
});
