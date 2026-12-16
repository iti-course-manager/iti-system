/**
 * Theme primitives (light | dark | system) with localStorage persistence.
 * Import-clean: pure helpers are testable; DOM helpers accept an optional
 * document/storage so callers (provider) and tests stay decoupled.
 */

export type Theme = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "iti-theme";
export const DEFAULT_THEME: Theme = "system";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function normalizeTheme(value: unknown): Theme {
  return value === "light" || value === "dark" || value === "system" ? value : DEFAULT_THEME;
}

/** Reads `iti-theme`; SSR/missing storage -> "system". */
export function getThemeFromLocalStorage(storage?: StorageLike | null): Theme {
  try {
    if (!storage) return DEFAULT_THEME;
    return normalizeTheme(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

/** Persists `iti-theme`; failures (private mode/quota) are ignored. */
export function saveThemeToLocalStorage(theme: Theme, storage?: StorageLike | null): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, normalizeTheme(theme));
  } catch {
    /* ignore */
  }
}

/** Resolves "system" against the OS preference. */
export function resolveTheme(theme: Theme, prefersDark: boolean): "light" | "dark" {
  if (theme === "system") return prefersDark ? "dark" : "light";
  return theme;
}

/** Applies `data-theme` + `color-scheme` to <html>. */
export function applyThemeToDocument(
  theme: Theme,
  doc?: Document | null,
  prefersDark?: boolean,
): "light" | "dark" {
  const systemDark =
    prefersDark ?? (typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true);
  const resolved = resolveTheme(theme, systemDark);
  if (doc) {
    doc.documentElement.setAttribute("data-theme", resolved);
    doc.documentElement.style.colorScheme = resolved;
  }
  return resolved;
}
