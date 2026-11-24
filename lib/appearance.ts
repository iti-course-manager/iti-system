// Client-safe appearance primitives (no server imports — safe for providers).

export const DEFAULT_ACCENT = "#E30613";

export type AppearancePrefs = {
  theme: "dark" | "light";
  animationsEnabled: boolean;
  accentColor: string;
};

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  theme: "dark",
  animationsEnabled: true,
  accentColor: DEFAULT_ACCENT,
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/** Parse SystemUsers K/L/M cells with safe defaults. */
export function parseAppearancePrefs(cells: {
  theme?: unknown;
  animations?: unknown;
  accent?: unknown;
}): AppearancePrefs {
  const themeRaw = String(cells.theme ?? "").trim().toLowerCase();
  const animRaw = String(cells.animations ?? "").trim().toLowerCase();
  const accentRaw = String(cells.accent ?? "").trim();
  return {
    theme: themeRaw === "light" ? "light" : "dark",
    animationsEnabled: animRaw === "" ? true : animRaw === "true",
    accentColor: HEX_RE.test(accentRaw) ? accentRaw : DEFAULT_ACCENT,
  };
}

export type AppearanceValidation =
  | { valid: true; prefs: AppearancePrefs }
  | { valid: false; error: string };

/** Validate + normalize an appearance save payload. */
export function validateAppearancePrefs(input: unknown): AppearanceValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, error: "Invalid appearance settings" };
  }
  const raw = input as Record<string, unknown>;
  const theme = String(raw.theme ?? "").trim().toLowerCase();
  if (theme !== "dark" && theme !== "light") {
    return { valid: false, error: "Theme must be dark or light" };
  }
  const animationsEnabled =
    raw.animationsEnabled === true || String(raw.animationsEnabled ?? "").toLowerCase() === "true";
  const animationsDisabled =
    raw.animationsEnabled === false || String(raw.animationsEnabled ?? "").toLowerCase() === "false";
  if (!animationsEnabled && !animationsDisabled) {
    return { valid: false, error: "Animations flag must be boolean" };
  }
  const accentColor = String(raw.accentColor ?? "").trim();
  if (!HEX_RE.test(accentColor)) {
    return { valid: false, error: "Accent must be a #RRGGBB hex color" };
  }
  return { valid: true, prefs: { theme: theme as "dark" | "light", animationsEnabled, accentColor } };
}

/** Sheets serialization: K=theme, L=TRUE/FALSE, M=accent. */
export function appearanceCells(prefs: { theme: string; animationsEnabled: boolean; accentColor: string }): [string, string, string] {
  return [prefs.theme, prefs.animationsEnabled ? "TRUE" : "FALSE", prefs.accentColor];
}
