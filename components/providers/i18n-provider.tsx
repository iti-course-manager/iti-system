"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, getMessages, normalizeLocale, type Locale } from "@/lib/i18n";

type I18nContextValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  messages: Record<string, string>;
  t: (key: string) => string;
};

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  dir: "ltr",
  messages: getMessages(DEFAULT_LOCALE),
  t: (key: string) => key,
});

export function I18nProvider({
  locale,
  children,
}: {
  locale: string;
  children: React.ReactNode;
}) {
  const value = useMemo<I18nContextValue>(() => {
    const l = normalizeLocale(locale);
    const messages = getMessages(l);
    return {
      locale: l,
      dir: l === "ar" ? "rtl" : "ltr",
      messages,
      t: (key: string) => messages[key] ?? key,
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
