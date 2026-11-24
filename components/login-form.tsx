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
      <div className="animate-rise" style={{ animationDelay: "60ms" }}>
        <label className="mb-1.5 block text-[13px] font-medium text-zinc-300" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          placeholder="user@iti.local"
          className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
        />
      </div>
      <div className="animate-rise" style={{ animationDelay: "120ms" }}>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="block text-[13px] font-medium text-zinc-300" htmlFor="password">
            Password
          </label>
          <Link href="/forgot-password" className="text-xs font-medium text-itiAccent transition-colors hover:brightness-125">
            Forgot Password?
          </Link>
        </div>
        <input
          id="password"
          name="password"
          type="password"
          required
          placeholder="Enter your password"
          className="field-dark focus:field-dark-focus py-2.5 placeholder:text-zinc-600"
        />
      </div>
      {error ? (
        <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-300 animate-pop">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn-blood w-full py-2.5 animate-rise"
        style={{ animationDelay: "180ms" }}
      >
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p className="text-center text-xs text-zinc-600 animate-rise" style={{ animationDelay: "240ms" }}>
        {APP_NAME}
      </p>
    </form>
  );
}
