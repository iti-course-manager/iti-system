"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gavel, Scale } from "lucide-react";
import { DEFAULT_APPEAL_POLICY, type AppealOutcome } from "@/lib/appeal";
import { decideExamAppealAction, fileExamAppealAction } from "./actions";

export type AppealAttemptSummary = {
  attemptId: string;
  course: string;
  applicantName: string;
  score: number;
  maxScore: number;
  passMark: number;
  passed: boolean;
  status: string;
  submittedAt: string;
};

export type AppealSummary = {
  id: string;
  attemptId: string;
  course: string;
  reason: string;
  note?: string;
  status: string;
  outcome?: string;
  overrideScore?: number;
  filedBy: string;
  filedAt: string;
  decidedBy?: string;
  decisionNote?: string;
};

export function AppealsPanel({
  attempts,
  appeals,
  canDecide,
}: {
  attempts: AppealAttemptSummary[];
  appeals: AppealSummary[];
  canDecide: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [attemptId, setAttemptId] = useState(attempts[0]?.attemptId || "");
  const [reason, setReason] = useState("grading_dispute");
  const [note, setNote] = useState("");
  const [decisions, setDecisions] = useState<Record<string, { outcome: AppealOutcome; overrideScore: string }>>({});

  const failedAttempts = attempts.filter((a) => !a.passed && a.status !== "void");

  const fileAppeal = () => {
    if (!attemptId) return;
    setMsg(null);
    startTransition(async () => {
      const res = await fileExamAppealAction({ attemptId, reason, note: note.trim() || undefined });
      if (!res.success) {
        setMsg({ text: res.error, type: "error" });
        return;
      }
      setMsg({ text: "Appeal filed (pending review).", type: "success" });
      setNote("");
      router.refresh();
    });
  };

  const decide = (appeal: AppealSummary) => {
    const decision = decisions[appeal.id] ?? { outcome: "retake" as AppealOutcome, overrideScore: "" };
    setMsg(null);
    startTransition(async () => {
      const res = await decideExamAppealAction({
        appealId: appeal.id,
        outcome: decision.outcome,
        overrideScore: decision.outcome === "grade_override" ? Number(decision.overrideScore) : undefined,
      });
      if (!res.success) {
        setMsg({ text: res.error, type: "error" });
        return;
      }
      setMsg({ text: "Appeal decided.", type: "success" });
      router.refresh();
    });
  };

  const setDecision = (appealId: string, patch: Partial<{ outcome: AppealOutcome; overrideScore: string }>) => {
    setDecisions((prev) => ({
      ...prev,
      [appealId]: {
        outcome: prev[appealId]?.outcome ?? "retake",
        overrideScore: prev[appealId]?.overrideScore ?? "",
        ...patch,
      },
    }));
  };

  return (
    <section className="glass-panel space-y-4 p-5 print:hidden">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
        <Scale className="h-4 w-4 text-[var(--telemetry)]" /> Exam Appeals
      </h2>

      {msg && (
        <p
          role="alert"
          className={`rounded-lg border px-3 py-2 text-sm ${
            msg.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          {msg.text}
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-[220px] flex-1 text-xs text-[var(--muted)]">
          Failed attempt
          <select value={attemptId} onChange={(e) => setAttemptId(e.target.value)} className="field-dark mt-1 w-full">
            {failedAttempts.length === 0 && <option value="">No failed attempts</option>}
            {failedAttempts.map((a) => (
              <option key={a.attemptId} value={a.attemptId}>
                {a.applicantName} · {a.course} · {a.score}/{a.maxScore} (pass {a.passMark})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--muted)]">
          Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="field-dark mt-1">
            {DEFAULT_APPEAL_POLICY.allowedReasons.map((r) => (
              <option key={r} value={r}>
                {r.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-[180px] flex-1 text-xs text-[var(--muted)]">
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} className="field-dark mt-1" placeholder="e.g. applicant reported device freeze" />
        </label>
        <button type="button" disabled={isPending || !attemptId} onClick={fileAppeal} className="btn-blood h-9 px-4 text-xs">
          File appeal
        </button>
      </div>

      <div className="space-y-2">
        {appeals.length === 0 && <p className="text-sm text-[var(--muted)]">No appeals filed yet.</p>}
        {appeals.map((appeal) => {
          const decision = decisions[appeal.id] ?? { outcome: "retake" as AppealOutcome, overrideScore: "" };
          return (
            <div key={appeal.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-200">
                <span className="font-semibold">{appeal.course}</span>
                <span className="text-xs text-[var(--muted)]">
                  {appeal.reason.replace(/_/g, " ")} · filed by {appeal.filedBy || "staff"} · {appeal.filedAt || ""}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    appeal.status === "pending"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : appeal.status === "approved"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                  }`}
                >
                  {appeal.status}
                  {appeal.outcome ? ` · ${appeal.outcome.replace(/_/g, " ")}` : ""}
                  {appeal.overrideScore !== undefined ? ` (${appeal.overrideScore})` : ""}
                </span>
              </div>
              {appeal.note && <p className="mt-1 text-xs text-[var(--muted)]">Note: {appeal.note}</p>}
              {appeal.decisionNote && <p className="mt-1 text-xs text-[var(--muted)]">Decision: {appeal.decisionNote}</p>}
              {appeal.status === "pending" && canDecide && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Gavel className="h-4 w-4 text-[var(--muted)]" />
                  <select
                    aria-label="Appeal outcome"
                    value={decision.outcome}
                    onChange={(e) => setDecision(appeal.id, { outcome: e.target.value as AppealOutcome })}
                    className="field-dark"
                  >
                    <option value="retake">Grant retake</option>
                    <option value="void">Void attempt</option>
                    <option value="grade_override">Grade override</option>
                    <option value="reject">Reject appeal</option>
                  </select>
                  {decision.outcome === "grade_override" && (
                    <input
                      aria-label="Override score"
                      type="number"
                      value={decision.overrideScore}
                      onChange={(e) => setDecision(appeal.id, { overrideScore: e.target.value })}
                      placeholder="Score"
                      className="field-dark w-24"
                    />
                  )}
                  <button type="button" disabled={isPending} onClick={() => decide(appeal)} className="btn-blood h-9 px-4 text-xs">
                    Decide
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
