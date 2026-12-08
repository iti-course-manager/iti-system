"use server";

import { cookies } from "next/headers";
import { LOCALE_COOKIE, normalizeLocale } from "@/lib/i18n";

export async function setLocaleAction(locale: string) {
  const next = normalizeLocale(locale);
  const store = await cookies();
  store.set(LOCALE_COOKIE, next, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { ok: true, locale: next };
}
