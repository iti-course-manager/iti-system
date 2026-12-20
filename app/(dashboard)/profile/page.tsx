import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getSystemUsers } from "@/lib/users";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
import { loadOwnStudentCareerForStaff } from "@/lib/unifiedProfile";
import { ProfileClient } from "./profile-client";

export default async function ProfilePage() {
  const session = await getRequiredSession();
  const email = (session.user.email || "").toLowerCase().trim();

  const users = await getSystemUsers();
  const me = users.find((u) => u.email === email);

  const myAssignments =
    session.user.role === "instructor"
      ? getAssignmentsForInstructor(await getInterviewAssignments(), email)
      : [];

  const ownStudentData = me
    ? await loadOwnStudentCareerForStaff({
        email: me.email,
        role: session.user.role,
        nationalId: me.nationalId || "",
        phone: me.phone || "",
        name: me.name || session.user.name || "",
      }).catch(() => null)
    : null;

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="My Profile">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            OPERATOR PROFILE // ACCOUNT &amp; SCOPE
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
            My Profile &amp; Permissions
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Update personal contact details, avatar, theme preferences, and export your full staff profile report.
          </p>
        </div>
        <ProfileClient
          initial={{
            email: me?.email || email,
            role: session.user.role,
            name: me?.name || "",
            phone: me?.phone || "",
            nationalId: me?.nationalId || "",
            avatar: me?.avatar || "",
            assignedRounds: session.user.assignedRounds || [],
            myAssignments: myAssignments.map((a) => ({
              ...a,
              createdBy: "",
              instructors: email ? [email] : [],
            })),
            studentCareer: ownStudentData?.career ?? null,
            studentExams: ownStudentData?.exams ?? [],
          }}
        />
      </div>
    </DashboardShell>
  );
}
