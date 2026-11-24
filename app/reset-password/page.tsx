"use client";

import { useState, use } from "react";
import { resetPasswordAction } from "./actions";
import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { CheckCircle2 } from "lucide-react";

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = use(searchParams);
  const token = params.token;

  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState("");

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-red-200 bg-red-900/20 shadow-xl">
          <p>Invalid or missing reset token.</p>
          <Link
            href="/forgot-password"
            className="text-sm underline mt-4 inline-block"
          >
            Request a new one
          </Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setErrorMessage("");

    const res = await resetPasswordAction(token, password);
    if (res.success) {
      setStatus("success");
    } else {
      setStatus("error");
      setErrorMessage(res.error || "Something went wrong.");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-xl">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-white mb-2">{APP_NAME}</h1>
          <p className="text-slate-400">Set a new password</p>
        </div>

        {status === "success" ? (
          <div className="text-center space-y-4">
            <div className="bg-green-900/50 border border-green-800 text-green-200 p-4 rounded-lg flex flex-col items-center gap-2">
              <CheckCircle2 className="h-6 w-6" />
              <p>Your password has been successfully reset.</p>
            </div>
            <Link
              href="/login"
              className="block w-full py-2 bg-itiAccent text-white rounded-lg hover:brightness-110 transition"
            >
              Login to your account
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {status === "error" && (
              <div className="bg-red-900/50 border border-red-800 text-red-200 p-3 rounded-lg text-sm text-center">
                {errorMessage}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-1">
                New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg py-2 px-3 focus:ring-2 focus:ring-accent focus:outline-none"
                placeholder="Enter new password"
              />
            </div>

            <button
              type="submit"
              disabled={status === "loading"}
              className="w-full bg-itiAccent text-white rounded-lg py-2.5 font-medium hover:brightness-110 transition-colors disabled:opacity-50"
            >
              {status === "loading" ? "Saving..." : "Reset Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
