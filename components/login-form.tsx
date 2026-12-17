"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const formData = new FormData(event.currentTarget);
      const email = String(formData.get("email") ?? "");
      const password = String(formData.get("password") ?? "");
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("Invalid email or password.");
        setPending(false);
        return;
      }

      const rawCallback = searchParams.get("callbackUrl") || "";
      const safeCallback =
        rawCallback.startsWith("/") && !rawCallback.startsWith("//") && !rawCallback.startsWith("/\\")
          ? rawCallback
          : "/";
      router.push(safeCallback);
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="animate-rise" style={{ animationDelay: "50ms" }}>
        <label
          className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"
          htmlFor="email"
        >
          Email Address
        </label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="operator@iti.local"
            className="field-dark focus:field-dark-focus pl-10 py-2.5"
          />
        </div>
      </div>

      <div className="animate-rise" style={{ animationDelay: "100ms" }}>
        <div className="mb-1.5 flex items-center justify-between">
          <label
            className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]"
            htmlFor="password"
          >
            Password
          </label>
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-[var(--theme-accent)] transition-colors hover:brightness-125"
          >
            Forgot password?
          </Link>
        </div>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            autoComplete="current-password"
            placeholder="Enter your password"
            className="field-dark focus:field-dark-focus pl-10 pr-10 py-2.5"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--muted)] transition-colors hover:text-[var(--text)]"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300 animate-pop">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="btn-blood h-11 w-full text-sm animate-rise"
        style={{ animationDelay: "150ms" }}
      >
        <span>{pending ? "Authenticating…" : "Enter Command Center"}</span>
        {!pending && <ArrowRight className="h-4 w-4" />}
      </button>
    </form>
  );
}
