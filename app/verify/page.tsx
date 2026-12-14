import type { Metadata } from "next";
import { getCertificateByVerificationCode } from "@/lib/certificateStore";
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
  const result = await lookup(code);

  return (
    <main className="min-h-screen bg-zinc-950 px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-xl space-y-6">
        <header className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-itiAccent/30 bg-itiAccent/10">
            <ShieldCheck className="h-6 w-6 text-itiAccent" />
          </div>
          <h1 className="text-2xl font-semibold text-white">Certificate verification</h1>
          <p className="text-sm text-zinc-400">
            Enter the certificate ID printed on the certificate to confirm it was
            issued by ITI. Only the student name, course, and result are shown.
          </p>
        </header>

        <form
          method="get"
          action="/verify"
          className="glass-panel flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        >
          <label className="flex-1">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Certificate ID
            </span>
            <input
              name="code"
              defaultValue={code}
              placeholder="e.g. CERT-Python-L1-R1-4567"
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors focus:border-itiAccent"
            />
          </label>
          <button type="submit" className="btn-blood h-10 px-5 whitespace-nowrap">
            <Search className="h-4 w-4" /> Verify
          </button>
        </form>

        {searched && (
          <section
            aria-live="polite"
            className={`glass-panel space-y-3 p-5 ${
              result?.valid
                ? "border-emerald-500/25"
                : "border-rose-500/25"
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
                  <h2 className="text-sm font-semibold text-zinc-100">
                    {result.valid ? "Valid certificate" : "Certificate revoked"}
                  </h2>
                </div>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.07] p-3">
                    <dt className="text-[11px] uppercase tracking-wider text-zinc-500">Student</dt>
                    <dd className="mt-1 text-sm font-medium text-zinc-100">{result.studentName || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] p-3">
                    <dt className="text-[11px] uppercase tracking-wider text-zinc-500">Course</dt>
                    <dd className="mt-1 text-sm font-medium text-zinc-100">{result.course || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] p-3">
                    <dt className="text-[11px] uppercase tracking-wider text-zinc-500">Result</dt>
                    <dd className="mt-1 text-sm font-medium text-zinc-100">{result.result || "—"}</dd>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] p-3">
                    <dt className="text-[11px] uppercase tracking-wider text-zinc-500">Issued</dt>
                    <dd className="mt-1 text-sm font-medium text-zinc-100">
                      {result.issuedAt ? result.issuedAt.slice(0, 10) : "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] p-3 sm:col-span-2">
                    <dt className="text-[11px] uppercase tracking-wider text-zinc-500">Certificate ID</dt>
                    <dd className="mt-1 break-all font-mono text-xs text-zinc-300">{result.certificateId}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <div className="flex items-start gap-2">
                <ShieldX className="mt-0.5 h-5 w-5 text-rose-400" />
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">No matching certificate</h2>
                  <p className="mt-1 text-sm text-zinc-400">
                    We could not find a certificate with that ID. Check the code and try
                    again.
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        <p className="text-center text-[11px] text-zinc-600">
          Verification confirms issuance only. Contact ITI if you believe a
          certificate is missing or was revoked in error.
        </p>
      </div>
    </main>
  );
}
