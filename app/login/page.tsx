import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import { APP_NAME } from "@/lib/constants";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_#14325c,_#0b1f3a_45%)] p-6">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 p-8 shadow-2xl">
        <p className="text-xs uppercase tracking-[0.3em] text-accent">Information Technology Institute</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-100">{APP_NAME}</h1>
        <p className="mt-2 mb-6 text-sm text-slate-400">
          Sign in as Admin or Coordinator to manage courses, attendance, and grades.
        </p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
