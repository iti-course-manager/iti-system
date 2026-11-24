"use client";

import { useState } from "react";
import { requestPasswordReset } from "./actions";
import Link from "next/link";
import { APP_NAME } from "@/lib/constants";
import { Mail } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setErrorMessage("");

    const res = await requestPasswordReset(email);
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
          <p className="text-slate-400">Reset your password</p>
        </div>

        {status === "success" ? (
          <div className="text-center space-y-4">
            <div className="bg-green-900/50 border border-green-800 text-green-200 p-4 rounded-lg flex flex-col items-center gap-2">
              <Mail className="h-6 w-6" />
              <p>If an account exists with that email, a password reset link has been sent.</p>
            </div>
            <Link href="/login" className="block w-full py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition">
              Return to Login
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
              <label className="block text-sm font-medium text-slate-300 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-white rounded-lg py-2 px-3 focus:ring-2 focus:ring-accent focus:outline-none"
                placeholder="user@iti.local"
              />
            </div>

            <button
              type="submit"
              disabled={status === "loading"}
              className="w-full bg-itiAccent text-white rounded-lg py-2.5 font-medium hover:brightness-110 transition disabled:opacity-50"
            >
              {status === "loading" ? "Sending..." : "Send Reset Link"}
            </button>
            
            <div className="text-center mt-4">
              <Link href="/login" className="text-sm text-slate-400 hover:text-white transition">
                Back to Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
