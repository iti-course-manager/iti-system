"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { MotionConfig } from "framer-motion";
import {
  applyThemeToDocument,
  getThemeFromLocalStorage,
  resolveTheme,
  saveThemeToLocalStorage,
  type Theme,
} from "@/lib/theme";

type ThemeContextValue = {
  theme: Theme;
  resolved: "light" | "dark";
  setTheme: (theme: Theme) => void;
  /** light -> dark -> system -> light */
  cycleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Same-tab change signal (the `storage` event only fires cross-tab).
const THEME_EVENT = "iti-theme-change";

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia?.("(prefers-color-scheme: dark)");
  media?.addEventListener?.("change", callback);
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    media?.removeEventListener?.("change", callback);
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

const getTheme = (): Theme => getThemeFromLocalStorage(window.localStorage);
const getServerTheme = (): Theme => "system";
const getSystemDark = (): boolean =>
  window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : true;
const getServerSystemDark = (): boolean => true;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // External-store subscription: hydration-safe (server snapshot first),
  // no setState-in-effect, updates on storage / OS-preference changes.
  const theme = useSyncExternalStore(subscribe, getTheme, getServerTheme);
  const systemDark = useSyncExternalStore(subscribe, getSystemDark, getServerSystemDark);
  const resolved = resolveTheme(theme, systemDark);

  useEffect(() => {
    applyThemeToDocument(theme, document, systemDark);
  }, [theme, systemDark]);

  const setTheme = useCallback((next: Theme) => {
    saveThemeToLocalStorage(next, window.localStorage);
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const cycleTheme = useCallback(() => {
    setTheme(theme === "light" ? "dark" : theme === "dark" ? "system" : "light");
  }, [theme, setTheme]);

  const value = useMemo(
    () => ({ theme, resolved, setTheme, cycleTheme }),
    [theme, resolved, setTheme, cycleTheme],
  );

  return (
    <MotionConfig reducedMotion="user">
      <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
    </MotionConfig>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
