import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { Activity, BookMarked, GraduationCap, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/login-form";
import { APP_NAME } from "@/lib/constants";

export default function LoginPage() {
  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Ambient Blueprint Grid & Orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="bg-ambient-grid absolute inset-0 opacity-75" />
        <div className="absolute -left-24 top-[-10rem] h-[36rem] w-[36rem] rounded-full bg-[var(--theme-accent)]/[0.11] blur-[140px]" />
        <div className="absolute bottom-[-12rem] right-[-6rem] h-[34rem] w-[34rem] rounded-full bg-[var(--telemetry)]/[0.08] blur-[140px]" />
      </div>

      {/* Left Command Telemetry Showcase */}
      <div className="relative hidden flex-1 flex-col justify-between border-r border-[var(--border-subtle)] p-10 lg:flex xl:p-14">
        <div className="flex items-center gap-3.5">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-itiAccent/25 via-transparent to-[var(--telemetry)]/15 p-1.5 ring-1 ring-itiAccent/40 shadow-[0_0_24px_-6px_color-mix(in_srgb,var(--theme-accent)_70%,transparent)]">
            <Image
              src="/ITI_icon.png"
              alt="ITI Logo"
              width={36}
              height={36}
              className="h-9 w-9 object-contain"
            />
          </div>
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.26em] text-[var(--telemetry)]">
              Information Technology Institute
            </p>
            <p className="text-base font-bold tracking-tight text-[var(--text)]">{APP_NAME}</p>
          </div>
        </div>

        <div className="max-w-xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--telemetry)]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
            COMMAND CENTER // V2 TELEMETRY
          </div>
          <h1 className="text-4xl font-bold leading-[1.1] tracking-tight text-[var(--text)] xl:text-5xl">
            Manage admissions, rounds, and student journeys in{" "}
            <span className="text-gradient-blood">real time.</span>
          </h1>
          <p className="text-sm leading-relaxed text-[var(--muted)]">
            Unified operational cockpit for system admins, program managers, instructors, and
            coordinators — engineered for speed, precision grading, and instant entity reporting.
          </p>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="glass-panel hud-brackets p-3.5">
              <Activity className="h-4 w-4 text-[var(--telemetry)]" />
              <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">
                01 // Live Ops
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                Ongoing Rounds &amp; Tasks
              </p>
            </div>
            <div className="glass-panel hud-brackets p-3.5">
              <BookMarked className="h-4 w-4 text-[var(--theme-accent)]" />
              <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">
                02 // Profiles
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                Courses &amp; 360° Students
              </p>
            </div>
            <div className="glass-panel hud-brackets p-3.5">
              <GraduationCap className="h-4 w-4 text-emerald-400" />
              <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">
                03 // Reports
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text)]">
                Instant PDF &amp; Excel
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Role-Gated Staff Workspace
          </span>
          <Link
            href="/student-portal"
            className="font-semibold text-[var(--telemetry)] transition-colors hover:underline"
          >
            Looking for Student Portal? →
          </Link>
        </div>
      </div>

      {/* Right Authentication Terminal */}
      <div className="relative flex w-full flex-col items-center justify-center p-6 sm:p-10 lg:w-[480px] xl:w-[520px]">
        <div className="glass-panel hud-brackets w-full max-w-md animate-pop p-7 sm:p-8">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <Image src="/ITI_icon.png" alt="ITI Logo" width={36} height={36} className="h-9 w-9 object-contain" />
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                Information Technology Institute
              </p>
              <p className="text-base font-bold text-[var(--text)]">{APP_NAME}</p>
            </div>
          </div>

          <div className="mb-6">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
              OPERATOR ACCESS // AUTH
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
              Sign in to workspace
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Enter your ITI staff credentials to launch your command dashboard.
            </p>
          </div>

          <Suspense>
            <LoginForm />
          </Suspense>

          <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center lg:hidden">
            <Link href="/student-portal" className="text-xs font-semibold text-[var(--telemetry)] hover:underline">
              Student? Open Student Portal →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
