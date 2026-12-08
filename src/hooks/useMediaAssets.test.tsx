// @vitest-environment happy-dom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Graph, GraphNode } from "../lib/types";
import { useMediaAssets } from "./useMediaAssets";

vi.mock("../lib/mediaAssets", () => ({
  isLocalMedia: (src: unknown) => typeof src === "string" && src.startsWith("nodatu-media:"),
  loadMedia: vi.fn(),
}));
import { loadMedia } from "../lib/mediaAssets";

const node = (id: string, src: string): GraphNode => ({ id, type: "Image", x: 0, y: 0, shape: "circle", fill: "none", props: { src } });
const graph = (src: string): Graph => ({ nodes: [node("a", src)], connections: [] });

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("resolving local media", () => {
  it("resolves URLs for rendering without changing the saved graph, then revokes them", async () => {
    vi.mocked(loadMedia).mockResolvedValue(new Blob(["image"]));
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:temporary");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const original = graph("nodatu-media:one");
    const view = renderHook(() => useMediaAssets(original));
    await waitFor(() => expect(view.result.current.statuses["nodatu-media:one"]).toBe("ready"));
    expect(view.result.current.graph.nodes[0].props.src).toBe("blob:temporary");
    expect(original.nodes[0].props.src).toBe("nodatu-media:one");
    expect(create).toHaveBeenCalledOnce();
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:temporary");
  });

  it("keeps existing URLs stable when another asset is added", async () => {
    vi.mocked(loadMedia).mockResolvedValue(new Blob(["asset"]));
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValueOnce("blob:one").mockReturnValueOnce("blob:two");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const view = renderHook(({ extra }) => useMediaAssets({ nodes: extra ? [node("a", "nodatu-media:one"), node("b", "nodatu-media:two")] : [node("a", "nodatu-media:one")], connections: [] }), { initialProps: { extra: false } });
    await waitFor(() => expect(view.result.current.statuses["nodatu-media:one"]).toBe("ready"));
    view.rerender({ extra: true });
    await waitFor(() => expect(view.result.current.statuses["nodatu-media:two"]).toBe("ready"));
    expect(view.result.current.graph.nodes[0].props.src).toBe("blob:one");
    expect(create).toHaveBeenCalledTimes(2);
    expect(revoke).not.toHaveBeenCalled();
    view.unmount();
    expect(revoke).toHaveBeenCalledTimes(2);
  });

  it("ignores a stale load after switching graphs and reports unavailable assets", async () => {
    let finish!: (blob: Blob | null) => void;
    vi.mocked(loadMedia).mockImplementation((id) => id.endsWith("old")
      ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve(null));
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:old");
    const view = renderHook(({ src }) => useMediaAssets(graph(src)), { initialProps: { src: "nodatu-media:old" } });
    view.rerender({ src: "nodatu-media:new" });
    await waitFor(() => expect(view.result.current.statuses["nodatu-media:new"]).toBe("missing"));
    await act(async () => finish(new Blob(["old"])));
    expect(create).not.toHaveBeenCalled();
    expect(view.result.current.graph.nodes[0].props.src).toBe("");
    expect(view.result.current.statuses["nodatu-media:old"]).toBeUndefined();
  });
});
