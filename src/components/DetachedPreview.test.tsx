// @vitest-environment happy-dom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  const originalCreateBitmap = globalThis.createImageBitmap;

  beforeEach(() => {
    MockBroadcastChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", MockBroadcastChannel);
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 320, height: 180, close: vi.fn() })),
    );
    document.documentElement.requestFullscreen = vi.fn(async () => undefined);
    document.exitFullscreen = vi.fn(async () => undefined);
  });

  afterEach(() => {
    cleanup();
    vi.stubGlobal("BroadcastChannel", originalBC);
    vi.stubGlobal("createImageBitmap", originalCreateBitmap);
    vi.restoreAllMocks();
  });

  it("handles settings and ArrayBuffer frames with ack without recreating BroadcastChannel on F11", async () => {
    const { container } = render(<DetachedPreview />);
    expect(MockBroadcastChannel.instances).toHaveLength(1);
    const channel = MockBroadcastChannel.instances[0];
    expect(channel.posted.some((m) => m.type === "ready")).toBe(true);

    channel.deliver({ type: "settings", displayMode: "fill", transparent: true });
    await waitFor(() => {
      const video = container.querySelector<HTMLVideoElement>("[data-preview-video]");
      expect(video?.style.objectFit).toBe("cover");
    });

    const buffer = new Uint8Array([1, 2, 3, 4]).buffer;
    channel.deliver({
      type: "frame",
      buffer,
      mime: "image/jpeg",
      width: 320,
      height: 180,
      displayMode: "fill",
      transparent: false,
    });

    await waitFor(() => {
      expect(channel.posted.some((m) => m.type === "ack")).toBe(true);
    });

    fireEvent.keyDown(window, { key: "F11" });
    await waitFor(() => {
      expect(document.documentElement.requestFullscreen).toHaveBeenCalledTimes(1);
    });
    expect(MockBroadcastChannel.instances).toHaveLength(1);
    expect(channel.closed).toBe(false);
  });
});
