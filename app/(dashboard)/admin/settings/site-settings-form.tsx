"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import type { SiteSettings } from "@/lib/siteSettings";
import { saveSiteSettingsAction } from "./actions";

export function SiteSettingsForm({ initial }: { initial: SiteSettings }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const [branchNameEn, setBranchNameEn] = useState(initial.branchNameEn);
  const [branchNameAr, setBranchNameAr] = useState(initial.branchNameAr);
  const [contactEmail, setContactEmail] = useState(initial.contactEmail);
  const [announcementEn, setAnnouncementEn] = useState(initial.announcementEn);
  const [announcementAr, setAnnouncementAr] = useState(initial.announcementAr);
  const [admissionsOpen, setAdmissionsOpen] = useState(initial.admissionsOpen);
  const [defaultMinAge, setDefaultMinAge] = useState(initial.defaultMinAge?.toString() || "");
  const [defaultMaxAge, setDefaultMaxAge] = useState(initial.defaultMaxAge?.toString() || "");

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await saveSiteSettingsAction({
          branchNameEn,
          branchNameAr,
          contactEmail,
          announcementEn,
          announcementAr,
          admissionsOpen,
          defaultMinAge: defaultMinAge.trim() === "" ? null : Number(defaultMinAge),
          defaultMaxAge: defaultMaxAge.trim() === "" ? null : Number(defaultMaxAge),
        });
        if (!res.success) {
          setMsg({ text: res.error || "Failed to save site settings.", type: "error" });
          return;
        }
        setMsg({ text: "Site settings saved.", type: "success" });
        router.refresh();
      } catch {
        setMsg({ text: "Failed to save site settings.", type: "error" });
      }
    });
  };

  return (
    <form onSubmit={save} className="glass-panel space-y-4 p-5">
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text)]">Branch &amp; Admission Settings</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Business settings only (secrets stay in Environment above). “Admissions open” is an operational flag —
          Google-Form submissions are always ingested regardless.
        </p>
      </div>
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
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[var(--muted)]">
          Branch name (EN)
          <input value={branchNameEn} onChange={(e) => setBranchNameEn(e.target.value)} className="field-dark mt-1 w-full" />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Branch name (AR)
          <input value={branchNameAr} onChange={(e) => setBranchNameAr(e.target.value)} className="field-dark mt-1 w-full" />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Contact email
          <input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="field-dark mt-1 w-full" placeholder="branch@iti.local" />
        </label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-zinc-200">
          <input type="checkbox" checked={admissionsOpen} onChange={(e) => setAdmissionsOpen(e.target.checked)} />
          Admissions / intake open
        </label>
        <label className="text-xs text-[var(--muted)]">
          Announcement (EN)
          <input value={announcementEn} onChange={(e) => setAnnouncementEn(e.target.value)} className="field-dark mt-1 w-full" />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Announcement (AR)
          <input value={announcementAr} onChange={(e) => setAnnouncementAr(e.target.value)} className="field-dark mt-1 w-full" />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Default min age (blank = 15)
          <input value={defaultMinAge} onChange={(e) => setDefaultMinAge(e.target.value)} inputMode="numeric" className="field-dark mt-1 w-full" placeholder="15" />
        </label>
        <label className="text-xs text-[var(--muted)]">
          Default max age (blank = 65)
          <input value={defaultMaxAge} onChange={(e) => setDefaultMaxAge(e.target.value)} inputMode="numeric" className="field-dark mt-1 w-full" placeholder="65" />
        </label>
      </div>
      <button type="submit" disabled={isPending} className="btn-blood h-9 px-4 text-xs">
        <Save className="h-3.5 w-3.5" /> {isPending ? "Saving…" : "Save site settings"}
      </button>
      <p className="text-[11px] text-zinc-500">
        Last updated {initial.updatedAt || "—"}{initial.updatedBy ? ` by ${initial.updatedBy}` : ""}.
      </p>
    </form>
  );
}
