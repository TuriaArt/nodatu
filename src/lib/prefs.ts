export type EditorBackground = "dots" | "grid" | "image" | "animated";

export interface UiPrefs {
  background: EditorBackground;
  /** Data URL of a user-uploaded background image (local only). */
  bgImage: string | null;
  accent: string;
}

export const ACCENT_PRESETS = [
  "#a3f0b0", // фирменная мята
  "#7ee0ff",
  "#b49aff",
  "#ffd47e",
  "#ff8fa3",
  "#7effd4",
  "#9db8ff",
  "#f0a3ff",
] as const;

export const DEFAULT_PREFS: UiPrefs = {
  background: "dots",
  bgImage: null,
  accent: ACCENT_PRESETS[0],
};

const PREFS_KEY = "nodatu-ui-prefs-v1";

export function readPrefs(): UiPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      background: ["dots", "grid", "image", "animated"].includes(String(parsed.background))
        ? (parsed.background as EditorBackground)
        : "dots",
      bgImage: typeof parsed.bgImage === "string" ? parsed.bgImage : null,
      accent: typeof parsed.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.accent) ? parsed.accent : DEFAULT_PREFS.accent,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: UiPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* preference is optional */
  }
}

/** A darkened, readable variant of the accent colour for large fills. */
export function accentTint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
