"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  CalendarCheck,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  GraduationCap,
  Layers,
  Link2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatFileSize, type CourseProfile } from "@/lib/courseProfile";
import { EntityReportMenu } from "@/components/ui/entity-report-menu";
import type { EntityReportSpec } from "@/lib/entityReportPdf";
import { DEFAULT_ADMISSION_SETTINGS, type AdmissionSettings } from "@/lib/courseConfig";
import {
  addCourseLinkResourceAction,
  removeCourseResourceAction,
  saveCourseProfileAction,
  setCourseAdmissionSettingsAction,
  setCourseAssessmentModeAction,
  setCourseInterviewRequiredAction,
} from "../actions";

export type CourseRoundStudentRow = {
  name: string;
  phone: string;
  presentDays: number;
  taskSum: number;
  projectGrade: number;
  examGrade: number;
  bonus: number;
  total: number;
  status: string;
};

export type CourseRoundDetail = {
  round: string;
  finalized: boolean;
  finalizedAt: string;
  totalStudents: number;
  passCount: number;
  activeCount: number;
  disqualifiedCount: number;
  students: CourseRoundStudentRow[];
};

type CourseTab = "overview" | "rounds" | "resources";

export function CourseProfileClient({
  initialProfile,
  rounds,
  totalApplicants,
  courseConfig,
  canEdit,
  showApplicants = true,
  viewerName,
}: {
  initialProfile: CourseProfile;
  rounds: CourseRoundDetail[];
  totalApplicants: number;
  courseConfig: {
    interviewRequired: boolean;
    assessmentMode: "manual_grading" | "exam";
    admission?: AdmissionSettings;
  };
  canEdit: boolean;
  showApplicants?: boolean;
  viewerName: string;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<CourseProfile>(initialProfile);
  const [config, setConfig] = useState(courseConfig);
  const [admission, setAdmission] = useState<AdmissionSettings>(
    courseConfig.admission ?? { ...DEFAULT_ADMISSION_SETTINGS },
  );
  const [prevConfig, setPrevConfig] = useState(courseConfig);
  if (prevConfig !== courseConfig) {
    setPrevConfig(courseConfig);
    setConfig(courseConfig);
    setAdmission(courseConfig.admission ?? { ...DEFAULT_ADMISSION_SETTINGS });
  }
  const [tab, setTab] = useState<CourseTab>("overview");
  const [editing, setEditing] = useState(false);

  // Editable form fields
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [category, setCategory] = useState(profile.category);
  const [durationHours, setDurationHours] = useState(profile.durationHours);
  const [description, setDescription] = useState(profile.description);
  const [syllabus, setSyllabus] = useState(profile.syllabus);
  const [notes, setNotes] = useState(profile.notes);
  const [outcomesText, setOutcomesText] = useState((profile.outcomes ?? []).join("\n"));
  const [modules, setModules] = useState<{ id: string; title: string }[]>(
    (profile.modules ?? []).map((m) => ({ id: m.id, title: m.title })),
  );

  const syncCurriculumFields = (p: CourseProfile) => {
    setOutcomesText((p.outcomes ?? []).join("\n"));
    setModules((p.modules ?? []).map((m) => ({ id: m.id, title: m.title })));
  };

  const [prevInitial, setPrevInitial] = useState(initialProfile);
  if (prevInitial !== initialProfile) {
    setPrevInitial(initialProfile);
    setProfile(initialProfile);
    if (!editing) {
      setDisplayName(initialProfile.displayName);
      setCategory(initialProfile.category);
      setDurationHours(initialProfile.durationHours);
      setDescription(initialProfile.description);
      setSyllabus(initialProfile.syllabus);
      setNotes(initialProfile.notes);
      syncCurriculumFields(initialProfile);
    }
  }

  const cancelEditing = () => {
    setDisplayName(profile.displayName);
    setCategory(profile.category);
    setDurationHours(profile.durationHours);
    setDescription(profile.description);
    setSyllabus(profile.syllabus);
    setNotes(profile.notes);
    syncCurriculumFields(profile);
    setEditing(false);
  };

  // Resource upload / link state
  const [linkName, setLinkName] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: "success" | "error" } | null>(null);
  const [isPending, startTransition] = useTransition();

  const totalEnrolled = rounds.reduce((s, r) => s + r.totalStudents, 0);
  const totalPass = rounds.reduce((s, r) => s + r.passCount, 0);
  const passRate = totalEnrolled > 0 ? Math.round((totalPass / totalEnrolled) * 100) : 0;

  const buildCourseReport = (): EntityReportSpec => ({
    filename: `course-${profile.displayName}`,
    category: "Course Profile Report",
    title: profile.displayName,
    subtitle: [profile.category, profile.durationHours].filter(Boolean).join(" · ") || "ITI Course",
    generatedBy: viewerName,
    metadata: [
      { label: "Canonical Key", value: profile.course },
      { label: "Category / Track", value: profile.category || "—" },
      { label: "Duration", value: profile.durationHours || "—" },
      { label: "Last Updated", value: profile.updatedAt ? new Date(profile.updatedAt).toLocaleDateString() : "—" },
    ],
    kpis: [
      ...(showApplicants ? [{ label: "Applicants", value: String(totalApplicants) }] : []),
      { label: "Rounds Run", value: String(rounds.length) },
      { label: "Total Enrolled", value: String(totalEnrolled) },
      { label: "Pass Rate", value: `${passRate}%` },
    ],
    notes: [
      { heading: "Course Overview", body: profile.description },
      { heading: "Syllabus & Curriculum", body: profile.syllabus },
      ...(canEdit ? [{ heading: "Internal Guidelines / Notes", body: profile.notes }] : []),
    ],
    tables: [
      {
        title: `Rounds History (${rounds.length})`,
        headers: ["Round", "Status", "Students", "Pass", "Active", "Disqualified"],
        rows: rounds.map((r) => [
          r.round,
          r.finalized ? "Finalized" : "Active",
          String(r.totalStudents),
          String(r.passCount),
          String(r.activeCount),
          String(r.disqualifiedCount),
        ]),
      },
      {
        title: `Course Files & Resources (${profile.resources.length})`,
        headers: canEdit ? ["Name", "Type", "Uploaded By", "URL / File"] : ["Name", "Type", "URL / File"],
        rows: profile.resources.map((res) =>
          canEdit
            ? [
                res.name,
                res.kind.toUpperCase(),
                res.uploadedBy,
                res.kind === "link" ? res.url : formatFileSize(res.sizeBytes) || "File",
              ]
            : [
                res.name,
                res.kind.toUpperCase(),
                res.kind === "link" ? res.url : formatFileSize(res.sizeBytes) || "File",
              ],
        ),
      },
    ],
  });

  const buildRoundReport = (r: CourseRoundDetail): EntityReportSpec => ({
    filename: `round-${r.round}`,
    category: "Round Performance Report",
    title: r.round,
    subtitle: `Course: ${profile.displayName} · ${r.finalized ? "Finalized" : "Active Round"}`,
    generatedBy: viewerName,
    metadata: [
      { label: "Course", value: profile.displayName },
      { label: "Round Status", value: r.finalized ? `Finalized (${r.finalizedAt || "Locked"})` : "Active" },
    ],
    kpis: [
      { label: "Total Students", value: String(r.totalStudents) },
      { label: "Pass", value: String(r.passCount) },
      { label: "Active", value: String(r.activeCount) },
      { label: "Disqualified", value: String(r.disqualifiedCount) },
    ],
    tables: [
      {
        title: `Student Roster (${r.students.length})`,
        headers: canEdit
          ? ["Student", "Phone", "Present", "Tasks", "Project", "Exam", "Bonus", "Total", "Status"]
          : ["Student", "Present", "Tasks", "Project", "Exam", "Bonus", "Total", "Status"],
        rows: r.students.map((s) =>
          canEdit
            ? [
                s.name,
                s.phone || "—",
                String(s.presentDays),
                String(s.taskSum),
                String(s.projectGrade),
                String(s.examGrade),
                String(s.bonus),
                String(s.total),
                s.status,
              ]
            : [
                s.name,
                String(s.presentDays),
                String(s.taskSum),
                String(s.projectGrade),
                String(s.examGrade),
                String(s.bonus),
                String(s.total),
                s.status,
              ],
        ),
      },
    ],
  });

  const handleSaveDetails = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await saveCourseProfileAction({
          course: profile.course,
          displayName,
          category,
          durationHours,
          description,
          syllabus,
          notes,
          outcomes: outcomesText.split("\n").map((s) => s.trim()).filter(Boolean),
          modules: modules
            .map((m, i) => ({ id: m.id || `mod-${i + 1}`, title: m.title.trim(), order: i + 1 }))
            .filter((m) => m.title),
        });
        if (!res.success) {
          setMsg({ text: res.error, type: "error" });
          return;
        }
        setProfile(res.profile);
        setEditing(false);
        setMsg({ text: "Course profile saved.", type: "success" });
        router.refresh();
      } catch {
        setMsg({ text: "Failed to save course profile.", type: "error" });
      }
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMsg(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("course", profile.course);
      form.append("file", file);
      const res = await fetch("/api/course-files", { method: "POST", body: form });
      const data = (await res.json()) as { success?: boolean; error?: string; profile?: CourseProfile };
      if (!res.ok || !data.success || !data.profile) {
        setMsg({ text: data.error || "File upload failed.", type: "error" });
        return;
      }
      setProfile(data.profile);
      setMsg({ text: `Uploaded "${file.name}".`, type: "success" });
      router.refresh();
    } catch {
      setMsg({ text: "File upload failed.", type: "error" });
    } finally {
      setUploading(false);
    }
  };

  const handleAddLink = (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await addCourseLinkResourceAction({
          course: profile.course,
          name: linkName,
          url: linkUrl,
        });
        if (!res.success) {
          setMsg({ text: res.error, type: "error" });
          return;
        }
        setProfile(res.profile);
        setLinkName("");
        setLinkUrl("");
        setMsg({ text: "Resource link added.", type: "success" });
        router.refresh();
      } catch {
        setMsg({ text: "Failed to add resource link.", type: "error" });
      }
    });
  };

  const handleRemoveResource = (resourceId: string) => {
    if (!window.confirm("Remove this resource from the course?")) return;
    setMsg(null);
    startTransition(async () => {
      try {
        const res = await removeCourseResourceAction({ course: profile.course, resourceId });
        if (!res.success) {
          setMsg({ text: res.error, type: "error" });
          return;
        }
        setProfile(res.profile);
        setMsg({ text: "Resource removed.", type: "success" });
        router.refresh();
      } catch {
        setMsg({ text: "Failed to remove resource.", type: "error" });
      }
    });
  };

  const tabs: { id: CourseTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "rounds", label: "Rounds", count: rounds.length },
    { id: "resources", label: "Files & Resources", count: profile.resources.length },
  ];

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-2">
        <Link href="/courses" className="btn-ghost h-9 px-3 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Courses
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              onClick={() => (editing ? cancelEditing() : setEditing(true))}
              className="btn-ghost h-9 px-3.5 text-xs"
            >
              {editing ? <X className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
              {editing ? "Cancel Edit" : "Edit Course Details"}
            </button>
          )}
          <EntityReportMenu label="Course Report" buildSpec={buildCourseReport} />
        </div>
      </div>

      {/* Course Hero */}
      <div className="glass-panel hud-brackets mesh-crimson p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {profile.category && (
                <span className="rounded-md border border-[var(--telemetry)]/30 bg-[var(--telemetry)]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--telemetry)]">
                  {profile.category}
                </span>
              )}
              {profile.durationHours && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] text-[var(--text)]">
                  <Clock className="h-3 w-3 text-emerald-400" /> {profile.durationHours}
                </span>
              )}
            </div>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
              {profile.displayName}
            </h2>
            <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
              {profile.description || "No course description added yet. Admins can edit course details and attach files below."}
            </p>
          </div>

          <div className={`grid grid-cols-2 gap-2 ${showApplicants ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            {showApplicants && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{totalApplicants}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Applicants</p>
              </div>
            )}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
              <p className="font-mono text-lg font-bold text-[var(--text)]">{rounds.length}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Rounds</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
              <p className="font-mono text-lg font-bold text-[var(--text)]">{totalEnrolled}</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Enrolled</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
              <p className="font-mono text-lg font-bold text-emerald-300">{passRate}%</p>
              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Pass Rate</p>
            </div>
          </div>
        </div>
      </div>

      {msg && (
        <div
          role="alert"
          className={`rounded-xl border p-3 text-xs font-medium animate-pop ${
            msg.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Inline Edit Form (Admin / System Admin only) */}
      {canEdit && editing && (
        <form onSubmit={handleSaveDetails} className="glass-panel hud-brackets space-y-4 p-5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            Edit Course Profile
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label htmlFor="course-display-name" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Display Name
              </label>
              <input
                id="course-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="field-dark"
              />
            </div>
            <div>
              <label htmlFor="course-category" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Category / Track
              </label>
              <input
                id="course-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Web, AI, Networks"
                className="field-dark"
              />
            </div>
            <div>
              <label htmlFor="course-duration" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                Duration
              </label>
              <input
                id="course-duration"
                type="text"
                value={durationHours}
                onChange={(e) => setDurationHours(e.target.value)}
                placeholder="e.g. 60 hrs / 4 weeks"
                className="field-dark"
              />
            </div>
          </div>
          <div>
            <label htmlFor="course-description" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Description / Overview
            </label>
            <textarea
              id="course-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="field-dark"
            />
          </div>
          <div>
            <label htmlFor="course-syllabus" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Syllabus &amp; Curriculum Outline
            </label>
            <textarea
              id="course-syllabus"
              rows={5}
              value={syllabus}
              onChange={(e) => setSyllabus(e.target.value)}
              placeholder="List modules, weekly topics, labs, and final project requirements…"
              className="field-dark"
            />
          </div>
          <div>
            <label htmlFor="course-outcomes" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Learning Outcomes (one per line)
            </label>
            <textarea
              id="course-outcomes"
              rows={3}
              value={outcomesText}
              onChange={(e) => setOutcomesText(e.target.value)}
              placeholder={"e.g. Build REST APIs\nWrite SQL queries\nDeploy a web app"}
              className="field-dark"
            />
          </div>
          <div>
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Modules (in order)
            </span>
            <div className="space-y-2">
              {modules.map((m, i) => (
                <div key={m.id} className="flex items-center gap-2">
                  <span className="w-6 text-center font-mono text-xs text-[var(--muted)]">{i + 1}.</span>
                  <input
                    aria-label={`Module ${i + 1} title`}
                    value={m.title}
                    onChange={(e) =>
                      setModules((prev) => prev.map((x, xi) => (xi === i ? { ...x, title: e.target.value } : x)))
                    }
                    placeholder="Module title"
                    className="field-dark flex-1"
                  />
                  <button
                    type="button"
                    aria-label={`Remove module ${i + 1}`}
                    className="btn-ghost h-9 px-2 text-xs"
                    onClick={() => setModules((prev) => prev.filter((_, xi) => xi !== i))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn-ghost h-9 px-3 text-xs"
                onClick={() =>
                  setModules((prev) => [
                    ...prev,
                    { id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `mod-${prev.length + 1}`, title: "" },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add module
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="course-notes" className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Internal Guidelines &amp; Notes
            </label>
            <textarea
              id="course-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Prerequisites, instructor guidelines, grading tips…"
              className="field-dark"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={cancelEditing} className="btn-ghost h-9 px-4 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={isPending} className="btn-blood h-9 px-5 text-xs">
              <Save className="h-3.5 w-3.5" /> {isPending ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      {/* Animated Tabs */}
      <div
        role="tablist"
        aria-label="Course sections"
        className="print:hidden isolate inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] p-1"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active ? "text-[var(--theme-accent)]" : "text-[var(--muted)] hover:text-[var(--text)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="course-profile-tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30"
                />
              )}
              <span>{t.label}</span>
              {typeof t.count === "number" && (
                <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px]">
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="glass-panel p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <CalendarCheck className="h-4 w-4 text-[var(--theme-accent)]" /> Interview &amp; Assessment
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Choose how applicants are evaluated for this course. This can be different per course.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Interview required</span>
                <select
                  value={config.interviewRequired ? "yes" : "no"}
                  disabled={!canEdit || isPending}
                  onChange={(e) => {
                    const next = e.target.value === "yes";
                    const prev = config;
                    setConfig((c) => ({ ...c, interviewRequired: next }));
                    startTransition(async () => {
                      const res = await setCourseInterviewRequiredAction({ course: profile.course, interviewRequired: next });
                      if (!res.success) {
                        setConfig(prev);
                        setMsg({ text: res.error, type: "error" });
                      } else {
                        setMsg({ text: "Interview requirement updated.", type: "success" });
                        router.refresh();
                      }
                    });
                  }}
                  className="field-dark"
                >
                  <option value="yes">Yes (interview/assessment required)</option>
                  <option value="no">No (auto-accept when no reject/waitlist)</option>
                </select>
              </label>
              <label className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Assessment type</span>
                <select
                  value={config.assessmentMode}
                  disabled={!canEdit || isPending}
                  onChange={(e) => {
                    const next = e.target.value === "exam" ? "exam" : "manual_grading";
                    const prev = config;
                    setConfig((c) => ({ ...c, assessmentMode: next }));
                    startTransition(async () => {
                      const res = await setCourseAssessmentModeAction({ course: profile.course, assessmentMode: next });
                      if (!res.success) {
                        setConfig(prev);
                        setMsg({ text: res.error, type: "error" });
                      } else {
                        setMsg({ text: next === "exam" ? "Assessment set to exam." : "Assessment set to manual interviewer grading.", type: "success" });
                        router.refresh();
                      }
                    });
                  }}
                  className="field-dark"
                >
                  <option value="manual_grading">Manual interviewer grading</option>
                  <option value="exam">Exam (quiz/exam flow)</option>
                </select>
              </label>
            </div>
            <p className="text-[11px] text-[var(--muted)]">
              Current: {config.interviewRequired ? "Interview required" : "No interview gate"} · {config.assessmentMode === "exam" ? "Exam-based assessment" : "Manual interviewer grading"}.
            </p>
          </div>

          <div className="glass-panel p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <CalendarCheck className="h-4 w-4 text-[var(--theme-accent)]" /> Admission Settings (advisory)
            </h2>
            <p className="text-xs text-[var(--muted)]">
              These limits are advisory warnings for staff — they never block Google-Form submissions and never block
              duplicate National IDs in the database.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-zinc-200 sm:col-span-2 lg:col-span-3">
                <input
                  type="checkbox"
                  checked={admission.registrationOpen}
                  disabled={!canEdit || isPending}
                  onChange={(e) => setAdmission((a) => ({ ...a, registrationOpen: e.target.checked }))}
                />
                Registration open for this course (operational flag)
              </label>
              <label className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Min age (blank = default)</span>
                <input
                  value={admission.minAge ?? ""}
                  disabled={!canEdit || isPending}
                  onChange={(e) => setAdmission((a) => ({ ...a, minAge: e.target.value.trim() === "" ? null : Number(e.target.value) }))}
                  inputMode="numeric"
                  className="field-dark"
                  placeholder="15"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Max age (blank = default)</span>
                <input
                  value={admission.maxAge ?? ""}
                  disabled={!canEdit || isPending}
                  onChange={(e) => setAdmission((a) => ({ ...a, maxAge: e.target.value.trim() === "" ? null : Number(e.target.value) }))}
                  inputMode="numeric"
                  className="field-dark"
                  placeholder="65"
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Allowed academic years (comma-separated, blank = any)</span>
                <input
                  value={admission.allowedAcademicYears.join(", ")}
                  disabled={!canEdit || isPending}
                  onChange={(e) =>
                    setAdmission((a) => ({
                      ...a,
                      allowedAcademicYears: e.target.value
                        .split(/[,\s]+/)
                        .map((v) => Number(v))
                        .filter((n) => Number.isFinite(n) && n > 0)
                        .map((n) => Math.trunc(n)),
                    }))
                  }
                  className="field-dark"
                  placeholder="1, 2, 3, 4"
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Allowed universities (one per line or comma-separated, blank = any)</span>
                <textarea
                  value={admission.allowedUniversities.join("\n")}
                  disabled={!canEdit || isPending}
                  onChange={(e) =>
                    setAdmission((a) => ({
                      ...a,
                      allowedUniversities: e.target.value.split(/[\n,]/).map((v) => v.trim()).filter(Boolean),
                    }))
                  }
                  className="field-dark min-h-[72px]"
                  placeholder="Port Said University"
                />
              </label>
              <label className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">Allowed faculties/colleges (one per line or comma-separated, blank = any)</span>
                <textarea
                  value={admission.allowedFaculties.join("\n")}
                  disabled={!canEdit || isPending}
                  onChange={(e) =>
                    setAdmission((a) => ({
                      ...a,
                      allowedFaculties: e.target.value.split(/[\n,]/).map((v) => v.trim()).filter(Boolean),
                    }))
                  }
                  className="field-dark min-h-[72px]"
                  placeholder="Engineering"
                />
              </label>
            </div>
            {canEdit && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  startTransition(async () => {
                    const res = await setCourseAdmissionSettingsAction({
                      course: profile.course,
                      admission,
                    });
                    if (!res.success) {
                      setMsg({ text: res.error, type: "error" });
                    } else {
                      setMsg({ text: "Admission settings saved (advisory).", type: "success" });
                      router.refresh();
                    }
                  });
                }}
                className="btn-blood h-9 px-4 text-xs"
              >
                <Save className="h-3.5 w-3.5" /> {isPending ? "Saving…" : "Save admission settings"}
              </button>
            )}
          </div>

          <div className={`grid gap-4 ${canEdit || profile.notes ? "lg:grid-cols-2" : ""}`}>
            <div className="glass-panel p-5 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
                <BookOpen className="h-4 w-4 text-[var(--telemetry)]" /> Syllabus &amp; Curriculum
              </h2>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                {profile.syllabus || "No syllabus added yet."}
              </p>
              {(profile.modules?.length ?? 0) > 0 && (
                <ol className="list-decimal space-y-1 pl-5 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                  {(profile.modules ?? []).map((m) => (
                    <li key={m.id}>{m.title}</li>
                  ))}
                </ol>
              )}
              {(profile.outcomes?.length ?? 0) > 0 && (
                <div className="pt-1">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--text)]">Learning outcomes</h3>
                  <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                    {(profile.outcomes ?? []).map((o) => (
                      <li key={o}>{o}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            {(canEdit || profile.notes) && (
              <div className="glass-panel p-5 space-y-2">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
                  <FileText className="h-4 w-4 text-amber-400" /> Internal Notes &amp; Guidelines
                </h2>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                  {profile.notes || "No internal guidelines added yet."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: All Rounds Made for This Course */}
      {(tab === "overview" || tab === "rounds") && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
            <Layers className="h-4 w-4 text-[var(--theme-accent)]" />
            All Rounds for {profile.displayName} ({rounds.length})
          </h2>

          {rounds.length === 0 ? (
            <div className="glass-panel p-6 text-center text-xs text-[var(--muted)]">
              No rounds have been created for this course yet.
            </div>
          ) : (
            <div className="space-y-3">
              {rounds.map((r) => {
                const rPassPct =
                  r.totalStudents > 0 ? Math.round((r.passCount / r.totalStudents) * 100) : 0;
                return (
                  <div
                    key={r.round}
                    className="glass-panel hud-ring flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-[var(--text)]">{r.round}</h3>
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                            r.finalized
                              ? "border-sky-500/30 bg-sky-500/15 text-sky-300"
                              : "border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {r.finalized ? "Finalized" : "Active"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--muted)]">
                        <span>Total: <strong className="text-[var(--text)]">{r.totalStudents}</strong></span>
                        <span>Pass: <strong className="text-emerald-300">{r.passCount}</strong></span>
                        <span>Active: <strong className="text-[var(--text)]">{r.activeCount}</strong></span>
                        <span>Disqualified: <strong className="text-rose-300">{r.disqualifiedCount}</strong></span>
                        <span>Pass Rate: <strong className="text-[var(--telemetry)]">{rPassPct}%</strong></span>
                      </div>
                    </div>

                    <div className="print:hidden flex flex-wrap items-center gap-2">
                      {!r.finalized && (
                        <Link
                          href={`/classroom?round=${encodeURIComponent(r.round)}`}
                          className="btn-ghost h-8 px-3 text-xs"
                        >
                          <CalendarCheck className="h-3.5 w-3.5" /> Classroom
                        </Link>
                      )}
                      <Link
                        href={`/grades?round=${encodeURIComponent(r.round)}`}
                        className="btn-ghost h-8 px-3 text-xs"
                      >
                        <GraduationCap className="h-3.5 w-3.5" /> Grades
                      </Link>
                      <EntityReportMenu
                        label="Round Report"
                        variant="primary"
                        size="sm"
                        buildSpec={() => buildRoundReport(r)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Files & Resources */}
      {(tab === "overview" || tab === "resources") && (
        <section className="glass-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[var(--text)]">
              <FileText className="h-4 w-4 text-[var(--telemetry)]" />
              Course Files &amp; Resources ({profile.resources.length})
            </h2>
            {canEdit && (
              <label className="btn-blood h-9 cursor-pointer px-3.5 text-xs focus-within:ring-2 focus-within:ring-[var(--theme-accent)] focus-within:ring-offset-2">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? "Uploading…" : "Upload File"}
                <input
                  type="file"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {canEdit && (
            <form onSubmit={handleAddLink} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
              <input
                type="text"
                required
                aria-label="Resource title"
                value={linkName}
                onChange={(e) => setLinkName(e.target.value)}
                placeholder="Resource title (e.g. Slides Drive Folder)"
                className="field-dark"
              />
              <input
                type="url"
                required
                aria-label="Resource URL"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://…"
                className="field-dark"
              />
              <button type="submit" disabled={isPending} className="btn-ghost h-11 px-4 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Link
              </button>
            </form>
          )}

          {profile.resources.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--muted)]">
              No files or links attached to this course yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {profile.resources.map((res) => (
                <div key={res.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] text-[var(--telemetry)]">
                      {res.kind === "file" ? <FileText className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--text)]">{res.name}</p>
                      <p className="text-[11px] text-[var(--muted)]">
                        {res.kind === "file" ? formatFileSize(res.sizeBytes) || "File" : "External Link"}
                        {res.uploadedBy ? ` · Added by ${res.uploadedBy}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={res.url}
                      target={res.kind === "link" ? "_blank" : undefined}
                      rel={res.kind === "link" ? "noopener noreferrer" : undefined}
                      className="btn-ghost h-8 px-3 text-xs"
                    >
                      {res.kind === "file" ? (
                        <>
                          <Download className="h-3.5 w-3.5" /> Download
                        </>
                      ) : (
                        <>
                          <ExternalLink className="h-3.5 w-3.5" /> Open
                        </>
                      )}
                    </a>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleRemoveResource(res.id)}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        aria-label={`Remove ${res.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
