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
  it("preserves an empty selection and filters invalid and duplicate IDs", () => {
    const prefs = readPrefs();
    savePrefs({ ...prefs, pinnedActions: [] });
    expect(readPrefs().pinnedActions).toEqual([]);
    localStorage.setItem("nodatu-ui-prefs-v1", JSON.stringify({ pinnedActions: ["snap", "undo", "snap", "invalid", null] }));
    expect(readPrefs().pinnedActions).toEqual(["snap", "undo"]);
  });
});
