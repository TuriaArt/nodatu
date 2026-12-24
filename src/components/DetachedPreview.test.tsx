// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProps } from "../lib/nodes";
import { midiStore, readOscValue } from "../lib/stores";
import type { Graph } from "../lib/types";
import { DetachedPreview, type PreviewChannelMessage } from "./DetachedPreview";

class MockBroadcastChannel {
  static instances: MockBroadcastChannel[] = [];
  name: string;
  onmessage: ((event: MessageEvent<PreviewChannelMessage>) => void) | null = null;
  posted: PreviewChannelMessage[] = [];
  closed = false;

  constructor(name: string) {
    this.name = name;
    MockBroadcastChannel.instances.push(this);
  }

  postMessage(message: PreviewChannelMessage) {
    this.posted.push(message);
  }

  close() {
    this.closed = true;
  }

  deliver(message: PreviewChannelMessage) {
    this.onmessage?.({ data: message } as MessageEvent<PreviewChannelMessage>);
  }
}

describe("DetachedPreview", () => {
  const originalBC = globalThis.BroadcastChannel;

  beforeEach(() => {
    MockBroadcastChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", MockBroadcastChannel);
    document.documentElement.requestFullscreen = vi.fn(async () => undefined);
    document.exitFullscreen = vi.fn(async () => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.stubGlobal("BroadcastChannel", originalBC);
    vi.restoreAllMocks();
  });

  it("renders native lossless GraphRenderer from state, mirrors live inputs, and keeps channel on F11", async () => {
    const { container, unmount } = render(<DetachedPreview />);
    expect(MockBroadcastChannel.instances).toHaveLength(1);
    const channel = MockBroadcastChannel.instances[0];
    expect(channel.posted.some((m) => m.type === "ready")).toBe(true);

    const graph: Graph = {
      nodes: [{ id: "c1", type: "Circle", shape: "circle", x: 0, y: 0, props: defaultProps("Circle") }],
      connections: [],
    };
    channel.deliver({
      type: "state",
      graph,
      settings: { speed: 1, transparency: true, aspectRatio: "16:9", resolution: 1080, displayMode: "fill" },
      playing: true,
      targetFps: 60,
    });

    await waitFor(() => {
      const canvas = container.querySelector<HTMLCanvasElement>("[data-render-canvas]");
      expect(canvas).not.toBeNull();
      expect(canvas?.width).toBe(1920);
      expect(canvas?.height).toBe(1080);
      expect(canvas?.style.objectFit).toBe("cover");
      expect(container.querySelector("[data-preview-root]")?.getAttribute("data-transparent")).toBe("true");
    });

    channel.deliver({
      type: "live",
      stores: {
        nativeSources: [],
        legacyActiveNativeId: null,
        webAudio: null,
        oscEntries: [
          {
            address: "/macro/1",
            value: 0.75,
            values: [0.75],
            updatedMs: Date.now(),
            count: 3,
          },
        ],
        midiValues: [["1:7", 99]],
      },
      fileAudio: [],
    });

    await waitFor(() => {
      expect(readOscValue("/macro/1")).toBe(0.75);
      expect(midiStore.values.get("1:7")).toBe(99);
    });

    fireEvent.keyDown(window, { key: "F11" });
    await waitFor(() => {
      expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    });
    expect(MockBroadcastChannel.instances).toHaveLength(1);
    expect(channel.closed).toBe(false);

    unmount();
    expect(channel.posted.some((m) => m.type === "closing")).toBe(true);
    expect(channel.closed).toBe(true);
  });
});
