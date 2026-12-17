"use client";

import { useState } from "react";
import { requestPasswordReset } from "./actions";
import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { ArrowLeft, Mail } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setErrorMessage("");

    try {
      const res = await requestPasswordReset(email);
      if (res.success) {
        setStatus("success");
      } else {
        setStatus("error");
        setErrorMessage(res.error || "Something went wrong.");
      }
    } catch {
      setStatus("error");
      setErrorMessage("Network error. Please try again.");
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--bg)] p-6 text-[var(--text)]">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="bg-ambient-grid absolute inset-0 opacity-70" />
        <div className="absolute -left-24 top-[-10rem] h-[34rem] w-[34rem] rounded-full bg-[var(--theme-accent)]/[0.11] blur-[140px]" />
        <div className="absolute bottom-[-10rem] right-[-6rem] h-[30rem] w-[30rem] rounded-full bg-[var(--telemetry)]/[0.08] blur-[140px]" />
      </div>

      <div className="glass-panel hud-brackets relative w-full max-w-md animate-pop p-7 sm:p-8">
        <div className="mb-6">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            OPERATOR ACCESS // RECOVERY
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
            Reset your password
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">{APP_NAME}</p>
        </div>

        {status === "success" ? (
          <div className="space-y-4 text-center">
            <div className="flex flex-col items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-300 animate-pop">
              <Mail className="h-6 w-6" />
              <p>If an account exists with that email, a password reset link has been sent.</p>
            </div>
            <Link href="/login" className="btn-ghost h-10 w-full text-xs">
              <ArrowLeft className="h-3.5 w-3.5" /> Return to Login
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {status === "error" && (
              <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center text-xs font-medium text-rose-300 animate-pop">
                {errorMessage}
              </div>
            )}

            <div>
              <label htmlFor="forgot-email" className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field-dark focus:field-dark-focus pl-10 py-2.5"
                  placeholder="operator@iti.local"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={status === "loading"}
              className="btn-blood h-11 w-full text-sm disabled:opacity-50"
            >
              {status === "loading" ? "Sending…" : "Send Reset Link"}
            </button>

            <div className="pt-1 text-center">
              <Link href="/login" className="btn-ghost h-9 w-full text-xs">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
