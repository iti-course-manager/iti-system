"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { setLocaleAction } from "@/app/actions/locale";

export function LanguageToggle() {
  const { locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = locale === "ar" ? "en" : "ar";

  return (
    <button
      type="button"
      title={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          await setLocaleAction(next);
          router.refresh();
        });
      }}
      className="btn-ghost-dark flex h-11 items-center gap-2 px-3 text-xs font-semibold"
    >
      <Languages className="h-4 w-4" />
      <span>{locale === "ar" ? "EN" : "AR"}</span>
    </button>
  );
}
