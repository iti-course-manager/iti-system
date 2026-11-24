import { Suspense } from "react";
import Image from "next/image";
import { LoginForm } from "@/components/login-form";
import { APP_NAME } from "@/lib/constants";

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-void p-6">
      {/* Ambient background (slow drift — decorative only) */}
      <div className="pointer-events-none absolute inset-0 animate-drift" aria-hidden>
        <div className="absolute left-1/2 top-[-12rem] h-[28rem] w-[46rem] -translate-x-1/2 rounded-full bg-itiAccent/[0.12] blur-[130px]" />
        <div className="absolute bottom-[-10rem] right-[-6rem] h-96 w-96 rounded-full bg-itiAccent/[0.1] blur-[110px]" />
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage:
              "linear-gradient(rgb(255 255 255 / 0.03) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.03) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
            maskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, black 20%, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 70% 60% at 50% 40%, black 20%, transparent 75%)",
          }}
        />
      </div>

      <div className="glass-panel relative w-full max-w-md animate-pop p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="relative">
            <div className="absolute -inset-1.5 rounded-2xl bg-itiAccent/30 blur-md" />
            <Image
              src="/ITI.png"
              alt="ITI Logo"
              width={44}
              height={44}
              style={{ width: "auto", height: "auto" }}
              className="relative object-contain"
            />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-itiAccent">
              Information Technology Institute
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50">{APP_NAME}</h1>
          </div>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </div>
  );
}
