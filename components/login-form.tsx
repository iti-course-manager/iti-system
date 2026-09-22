"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { APP_NAME } from "@/lib/constants";
import Link from "next/link";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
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

    const callbackUrl = searchParams.get("callbackUrl");
    router.push(callbackUrl || "/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-slate-300" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          defaultValue="admin@iti.local"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 text-slate-100 px-3 py-2.5 text-sm outline-none ring-accent/30 focus:ring-2"
        />
      </div>
      <div>
        <div className="flex justify-between items-center mb-1">
          <label className="block text-sm font-medium text-slate-300" htmlFor="password">
            Password
          </label>
          <Link href="/forgot-password" className="text-xs text-accent hover:text-red-400 transition-colors">
            Forgot Password?
          </Link>
        </div>
        <input
          id="password"
          name="password"
          type="password"
          required
          defaultValue="admin123"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 text-slate-100 px-3 py-2.5 text-sm outline-none ring-accent/30 focus:ring-2"
        />
      </div>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-accent py-2.5 text-sm font-medium text-white hover:bg-red-800 transition-colors disabled:opacity-60"
      >
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p className="text-center text-xs text-slate-500">
        {APP_NAME} · Admin: admin@iti.local / admin123 · Coordinator:
        coordinator@iti.local / coord123
      </p>
    </form>
  );
}
