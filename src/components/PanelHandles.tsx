import type { PointerEvent as ReactPointerEvent } from "react";
import type { ResizeDirection } from "../hooks/useFloatingPanel";

interface ResizeHandlesProps {
  /** Test-id prefix, e.g. "library-resize" renders data-library-resize="nw". */
  testPrefix: string;
  onBegin: (direction: ResizeDirection, event: ReactPointerEvent<HTMLDivElement>) => void;
  onMove?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onEnd?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  disabled?: boolean;
}

const EDGES: { dir: ResizeDirection; className: string; cursor: string }[] = [
  { dir: "n", className: "left-4 right-4 -top-1 h-2.5", cursor: "ns-resize" },
  { dir: "s", className: "left-4 right-4 -bottom-1 h-2.5", cursor: "ns-resize" },
  { dir: "e", className: "top-4 bottom-4 -right-1 w-2.5", cursor: "ew-resize" },
  { dir: "w", className: "top-4 bottom-4 -left-1 w-2.5", cursor: "ew-resize" },
];

const CORNERS: { dir: ResizeDirection; pos: { left?: number; right?: number; top?: number; bottom?: number }; cursor: string }[] = [
  { dir: "nw", pos: { left: -5, top: -5 }, cursor: "nwse-resize" },
  { dir: "ne", pos: { right: -5, top: -5 }, cursor: "nesw-resize" },
  { dir: "sw", pos: { left: -5, bottom: -5 }, cursor: "nesw-resize" },
  { dir: "se", pos: { right: -5, bottom: -5 }, cursor: "nwse-resize" },
];

/** Accent-coloured rounded corner bracket — the signature resize affordance. */
export function CornerBracket({ dir, hover }: { dir: ResizeDirection; hover?: boolean }) {
  const accent = hover ? "var(--accent)" : "color-mix(in srgb, var(--accent) 62%, transparent)";
  const style: React.CSSProperties = {
    width: 10,
    height: 10,
    borderColor: accent,
    borderStyle: "solid",
    borderWidth: 0,
    transition: "border-color 140ms ease, transform 140ms ease",
  };
  if (dir.includes("n")) style.borderTopWidth = 2;
  if (dir.includes("s")) style.borderBottomWidth = 2;
  if (dir.includes("w")) style.borderLeftWidth = 2;
  if (dir.includes("e")) style.borderRightWidth = 2;
  if (dir === "nw") style.borderTopLeftRadius = 5;
  if (dir === "ne") style.borderTopRightRadius = 5;
  if (dir === "sw") style.borderBottomLeftRadius = 5;
  if (dir === "se") style.borderBottomRightRadius = 5;
  return <span aria-hidden="true" className="pointer-events-none block" style={style} />;
}

/**
 * Uniform 8-edge resize handles for every floating panel.
 * Invisible edge strips provide the hit area; accent brackets on the corners
 * make resizing discoverable without visual noise.
 */
export function ResizeHandles({ testPrefix, onBegin, onMove, onEnd, disabled }: ResizeHandlesProps) {
  if (disabled) return null;
  const forwardMove = (event: ReactPointerEvent<HTMLDivElement>) => onMove?.(event);
  const forwardEnd = (event: ReactPointerEvent<HTMLDivElement>) => onEnd?.(event);
  return (
    <>
      {EDGES.map(({ dir, className, cursor }) => (
        <div
          key={dir}
          data-testid={`${testPrefix}-${dir}`}
          {...{ [`data-${testPrefix}`]: dir } as Record<string, string>}
          role="presentation"
          title="Потяните, чтобы изменить размер"
          onPointerDown={(event) => onBegin(dir, event)}
          onPointerMove={forwardMove}
          onPointerUp={forwardEnd}
          onPointerCancel={forwardEnd}
          className={`absolute z-40 touch-none rounded-sm transition-colors hover:bg-[var(--accent)]/15 ${className}`}
          style={{ cursor }}
        />
      ))}
      {CORNERS.map(({ dir, pos, cursor }) => (
        <div
          key={`hit-${dir}`}
          data-testid={`${testPrefix}-${dir}`}
          {...{ [`data-${testPrefix}`]: dir } as Record<string, string>}
          role="presentation"
          title="Потяните, чтобы изменить размер"
          onPointerDown={(event) => onBegin(dir, event)}
          onPointerMove={forwardMove}
          onPointerUp={forwardEnd}
          onPointerCancel={forwardEnd}
          className="group/corner absolute z-40 grid h-4 w-4 touch-none place-items-center"
          style={{ cursor, ...pos }}
        >
          <CornerBracket dir={dir} />
        </div>
      ))}
    </>
  );
}
