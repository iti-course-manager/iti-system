"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Loader2, X } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Magnetic } from "@/components/ui/magnetic";

export type ButtonVariant = "primary" | "ghost" | "destructive" | "outline";
export type ButtonStatus = "idle" | "loading" | "success" | "error";

const BASE =
  "relative inline-flex min-h-[44px] items-center justify-center gap-2 overflow-hidden rounded-xl px-4 text-sm font-semibold transition-[background-color,border-color,color,box-shadow,opacity,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-itiAccent/60 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed";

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

function StatusIcon({ status }: { status: Exclude<ButtonStatus, "idle"> }) {
  if (status === "loading") return <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />;
  if (status === "success") return <Check className="h-4 w-4" aria-hidden="true" />;
  return <X className="h-4 w-4" aria-hidden="true" />;
}

/**
 * Shared button with consistent interaction states.
 * - `loading` (legacy) or `status="loading"` shows an in-place progress/spinner morph.
 * - `status="success"|"error"` gives a brief result handoff without layout jump.
 */
export function Button({
  variant = "primary",
  loading = false,
  status,
  magnetic = false,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
  status?: ButtonStatus;
  magnetic?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const resolved: ButtonStatus = status ?? (loading ? "loading" : "idle");
  const busy = resolved === "loading";
  const showStatus = resolved !== "idle";

  const btn = (
    <button
      className={`${BASE} ${VARIANTS[variant]} ${className}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-status={resolved}
      {...rest}
    >
      {/* Progress fill (button-to-progress morph) */}
      <AnimatePresence>
        {busy ? (
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-current/35"
            initial={{ scaleX: 0, opacity: 0.4 }}
            animate={{ scaleX: 1, opacity: 1 }}
            exit={{ scaleX: 1, opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 1.4, ease: "easeInOut" }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence mode="popLayout" initial={false}>
        {showStatus ? (
          <motion.span
            key={resolved}
            className="inline-flex items-center gap-2"
            initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            <StatusIcon status={resolved as Exclude<ButtonStatus, "idle">} />
            <span>{children as ReactNode}</span>
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            className="inline-flex items-center gap-2"
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            {children as ReactNode}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );

  return magnetic ? <Magnetic className="inline-flex">{btn}</Magnetic> : btn;
}