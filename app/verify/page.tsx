import type { Metadata } from "next";
import { headers } from "next/headers";
import { getCertificateByVerificationCode } from "@/lib/certificateStore";
import { checkRateLimit, effectiveIpLimit, getClientIpFromHeaders } from "@/lib/rateLimit";
import {
  toCertificateVerification,
  type CertificateVerification,
} from "@/lib/certificates";
import { ShieldCheck, ShieldX, Search } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify Certificate · ITI Course Manager",
  description: "Verify the authenticity of an ITI course certificate.",
  robots: { index: false, follow: false },
};

async function lookup(code: string): Promise<CertificateVerification | null> {
  if (!code) return null;
  try {
    const certificate = await getCertificateByVerificationCode(code);
    return certificate ? toCertificateVerification(certificate) : null;
  } catch {
    return null;
  }
}

export default async function VerifyCertificatePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  const code = String(params.code ?? "").trim();
  const searched = code.length > 0;
  let rateLimited = false;
  let result: CertificateVerification | null = null;
  if (searched) {
    const reqHeaders = await headers();
    const ip = getClientIpFromHeaders(reqHeaders);
    const limit = checkRateLimit(`verify-cert:${ip}`, effectiveIpLimit(ip, 20), 15 * 60_000);
    if (!limit.allowed) {
      rateLimited = true;
    } else {
      result = await lookup(code);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[var(--bg)] px-4 py-10 text-[var(--text)] sm:py-16">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="bg-ambient-grid absolute inset-0 opacity-70" />
        <div className="absolute -top-24 left-1/4 h-[34rem] w-[34rem] rounded-full bg-[var(--theme-accent)]/[0.09] blur-[140px]" />
        <div className="absolute -bottom-24 right-1/5 h-[30rem] w-[30rem] rounded-full bg-[var(--telemetry)]/[0.07] blur-[140px]" />
      </div>

      <div className="relative mx-auto w-full max-w-xl space-y-6">
        <header className="glass-panel hud-brackets mesh-crimson space-y-3 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--telemetry)]/35 bg-[var(--telemetry)]/10">
            <ShieldCheck className="h-6 w-6 text-[var(--telemetry)]" />
          </div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            PUBLIC REGISTRY // CREDENTIAL CHECK
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">Certificate verification</h1>
          <p className="text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
            Enter the certificate ID printed on the certificate to confirm it was
            issued by ITI. Only the student name, course, and result are shown.
          </p>
        </header>

        <form
          method="get"
          action="/verify"
          className="glass-panel hud-brackets flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        >
          <label className="flex-1">
            <span className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
              Certificate ID
            </span>
            <input
              name="code"
              defaultValue={code}
              placeholder="e.g. CERT-Python-L1-R1-4567"
              autoComplete="off"
              spellCheck={false}
              className="field-dark focus:field-dark-focus py-2"
            />
          </label>
          <button type="submit" className="btn-blood h-11 px-5 whitespace-nowrap">
            <Search className="h-4 w-4" /> Verify
          </button>
        </form>

        {searched && (
          <section
            aria-live="polite"
            className={`glass-panel hud-brackets space-y-4 p-5 animate-pop ${
              result?.valid
                ? "border-emerald-500/30"
                : "border-rose-500/30"
            }`}
          >
            {result ? (
              <>
                <div className="flex items-center gap-2">
                  {result.valid ? (
                    <ShieldCheck className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <ShieldX className="h-5 w-5 text-rose-400" />
                  )}
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    {result.valid ? "Valid certificate" : "Certificate revoked"}
                  </h2>
                </div>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">Student</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--text)]">{result.studentName || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">Course</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--text)]">{result.course || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">Result</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--text)]">{result.result || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">Issued</dt>
                    <dd className="mt-1 font-mono text-sm font-semibold text-[var(--text)]">
                      {result.issuedAt ? result.issuedAt.slice(0, 10) : "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-white/[0.02] p-3 sm:col-span-2">
                    <dt className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">Certificate ID</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-[var(--telemetry)]">{result.certificateId}</dd>
                  </div>
                </dl>
              </>
            ) : rateLimited ? (
              <div className="flex items-start gap-2.5">
                <ShieldX className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text)]">Too many verification attempts</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                    Please wait a few minutes and try again.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <ShieldX className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text)]">No matching certificate</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                    We could not find a certificate with that ID. Check the code and try
                    again.
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        <p className="text-center font-mono text-[11px] text-[var(--muted)]">
          Verification confirms issuance only. Contact ITI if you believe a
          certificate is missing or was revoked in error.
        </p>
      </div>
    </main>
  );
}
