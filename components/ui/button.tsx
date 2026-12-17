"use client";

import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "ghost" | "destructive" | "outline";

const BASE =
  "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-itiAccent/60 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-itiAccent text-white hover:bg-itiAccent/85 active:scale-[0.99] shadow-[0_0_15px_color-mix(in_srgb,var(--theme-accent)_50%,transparent)]",
  ghost:
    "border border-[var(--border-subtle)] bg-white/[0.03] text-[var(--text)] hover:bg-white/[0.08] active:scale-[0.99]",
  destructive:
    "border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 active:scale-[0.99]",
  outline:
    "border border-[var(--border-subtle)] bg-white/[0.03] text-[var(--text)] hover:bg-white/[0.06] active:scale-[0.99]",
};

/** Shared button: primary / ghost / destructive / outline + loading state (44px touch). */
export function Button({
  variant = "primary",
  loading = false,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
}) {
  return (
    <button
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        children
      )}
    </button>
  );
}