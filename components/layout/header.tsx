"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { signOut, useSession } from "next-auth/react";
import { LogOut } from "lucide-react";
import { UserAvatar } from "@/components/ui/user-avatar";
import { GlobalSearch } from "@/components/layout/global-search";
import { MobileNav } from "@/components/layout/mobile-nav";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { useI18n } from "@/components/providers/i18n-provider";
import type { UserRole } from "@/lib/types";

export function Header({
  title,
  name,
  role,
}: {
  title: string;
  name?: string | null;
  role: string;
}) {
  const { data } = useSession();
  const { t } = useI18n();
  const photo = data?.user?.image || null;

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/10 bg-black/60 px-4 backdrop-blur-md sm:px-6"
    >
      <div className="flex min-w-0 items-center gap-3">
        <MobileNav role={role as UserRole} name={name} />
        <span className="h-7 w-1 shrink-0 rounded-full accent-glow-bar" />
        <div className="min-w-0">
          <h1 className="truncate text-[17px] font-bold tracking-tight text-zinc-100">{title}</h1>
          <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
            {role} workspace
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <GlobalSearch />
        <LanguageToggle />
        <div className="hidden items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/[0.07] px-3 py-1.5 md:flex">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse-dot" />
          <span className="text-xs font-medium text-emerald-300/90">Sheets live</span>
        </div>

        <Link
          href="/profile"
          title={t("header.profile")}
          className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] py-1.5 pl-1.5 pr-3 transition-colors hover:border-white/[0.14] hover:bg-white/[0.06]"
        >
          <UserAvatar src={photo} name={name} size="sm" />
          <div className="hidden text-right sm:block">
            <p className="max-w-36 truncate text-[13px] font-semibold leading-tight text-zinc-100">
              {name}
            </p>
            <p className="text-[11px] capitalize leading-tight text-zinc-500">{role}</p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          title={t("header.signOut")}
          className="btn-ghost-dark h-11 w-11"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </motion.header>
  );
}
