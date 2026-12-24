// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RENDER_SETTINGS } from "../lib/renderSettings";
import { GraphEditor } from "./GraphEditor";
import { NodeLibrary } from "./NodeLibrary";
import { RenderView } from "./RenderView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("workspace layout", () => {
  it("renders an infinite dot/grid background that scales with zoom without a fixed 6000px clip", () => {
    const { container, rerender } = render(
      <GraphEditor
        graph={{ nodes: [], connections: [] }}
        view={{ x: 20, y: 10, scale: 0.5 }}
        onViewChange={vi.fn()}
        onFitView={vi.fn()}
        selectedIds={[]}
        onSelect={vi.fn()}
        editorBackground="dots"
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
      />,
    );
    const bg = container.querySelector<HTMLElement>("[data-canvas-bg='dots']")!;
    expect(bg.className).not.toContain("6000px");
    expect(bg.style.backgroundSize).toBe("13px 13px");

    rerender(
      <GraphEditor
        graph={{ nodes: [], connections: [] }}
        view={{ x: 20, y: 10, scale: 2 }}
        onViewChange={vi.fn()}
        onFitView={vi.fn()}
        selectedIds={[]}
        onSelect={vi.fn()}
        editorBackground="grid"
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
      />,
    );
    const gridBg = container.querySelector<HTMLElement>("[data-canvas-bg='grid']")!;
    expect(gridBg.style.backgroundSize).toBe("52px 52px");
  });

  it("anchors RenderView to bottom-right and shifts left when its container shrinks", () => {
    let observerCallback: (() => void) | null = null;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          observerCallback = cb;
        }
        observe() {}
        disconnect() {}
      },
    );

    const { container } = render(
      <RenderView
        graph={{ nodes: [], connections: [] }}
        previewFrame={null}
        onPreviewFrameChange={vi.fn()}
        visible
        inspectionActive={false}
        settings={DEFAULT_RENDER_SETTINGS}
        onSettingsChange={vi.fn()}
        playing={false}
        onTogglePlay={vi.fn()}
        title="Test"
        renderRef={{ current: null }}
        onSnapshot={vi.fn()}
        onToast={vi.fn()}
        presenting={false}
        onTogglePresenting={vi.fn()}
        onRecordingChange={vi.fn()}
      />,
    );
    const host = container.querySelector<HTMLElement>("[data-render-view]")!;
    const win = container.querySelector<HTMLElement>(".render-window")!;
    Object.defineProperty(host, "clientWidth", { configurable: true, value: 1200 });
    Object.defineProperty(host, "clientHeight", { configurable: true, value: 800 });
    act(() => {
      observerCallback?.();
    });
    expect(parseFloat(win.style.left)).toBe(784);
    expect(parseFloat(win.style.top)).toBe(484);

    // Simulate docking the right Inspector shrinking the center workspace.
    Object.defineProperty(host, "clientWidth", { configurable: true, value: 840 });
    act(() => {
      observerCallback?.();
    });
    expect(parseFloat(win.style.left)).toBe(424);
    expect(parseFloat(win.style.top)).toBe(484);
    expect(container.querySelector("[data-render-drag-bar]")).not.toBeNull();
  });

  it("toggles NodeLibrary between docked sidebar and floating window", () => {
    const onToggleDocked = vi.fn();
    const { container, rerender } = render(
      <NodeLibrary open docked onToggleDocked={onToggleDocked} onClose={vi.fn()} onAdd={vi.fn()} />,
    );
    const lib = () => container.querySelector<HTMLElement>("[data-node-library]")!;
    expect(lib().dataset.docked).toBe("true");
    fireEvent.click(container.querySelector<HTMLButtonElement>('button[aria-label="Открепить библиотеку"]')!);
    expect(onToggleDocked).toHaveBeenCalledTimes(1);

    rerender(<NodeLibrary open docked={false} onToggleDocked={onToggleDocked} onClose={vi.fn()} onAdd={vi.fn()} />);
    expect(lib().dataset.docked).toBe("false");
    expect(container.querySelector('button[aria-label="Закрепить библиотеку слева"]')).not.toBeNull();
  });
});
