// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { readPrefs, savePrefs } from "./prefs";

describe("global quick action preferences", () => {
  beforeEach(() => localStorage.clear());
  it("defaults to undo and redo for new and legacy settings", () => {
    expect(readPrefs().pinnedActions).toEqual(["undo", "redo"]);
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ background: "grid", accent: "#7ee0ff" }));
    expect(readPrefs()).toMatchObject({ background: "grid", accent: "#7ee0ff", pinnedActions: ["undo", "redo"] });
  });
  it("persists and validates the preview frame with global settings", () => {
    savePrefs({ ...readPrefs(), previewFrame: { x: 20, y: 80, w: 510, h: 320 } });
    expect(readPrefs().previewFrame).toEqual({ x: 20, y: 80, w: 510, h: 320 });
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ previewFrame: { x: 0, y: 0, w: -1, h: 200 } }));
    expect(readPrefs().previewFrame).toBeNull();
  });
  it("defaults, stores and validates the base zoom", () => {
    expect(readPrefs().baseGraphZoom).toBe(1.5);
    savePrefs({ ...readPrefs(), baseGraphZoom: 0.75 });
    expect(readPrefs().baseGraphZoom).toBe(0.75);
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ baseGraphZoom: 1.3 }));
    expect(readPrefs().baseGraphZoom).toBe(1.5);
  });
  it("preserves an empty selection and filters invalid and duplicate IDs", () => {
    const prefs = readPrefs();
    savePrefs({ ...prefs, pinnedActions: [] });
    expect(readPrefs().pinnedActions).toEqual([]);
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ pinnedActions: ["snap", "undo", "snap", "invalid", null] }));
    expect(readPrefs().pinnedActions).toEqual(["snap", "undo"]);
  });
  it("defaults, persists and validates uiTextScale", () => {
    expect(readPrefs().uiTextScale).toBe("large");
    savePrefs({ ...readPrefs(), uiTextScale: "xlarge" });
    expect(readPrefs().uiTextScale).toBe("xlarge");
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ uiTextScale: "huge" }));
    expect(readPrefs().uiTextScale).toBe("large");
  });
});
