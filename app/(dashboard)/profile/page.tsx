import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getSystemUsers } from "@/lib/users";
import { getAssignmentsForInstructor, getInterviewAssignments } from "@/lib/interviewAssignments";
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

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="My Profile">
      <ProfileClient
        initial={{
          email: me?.email || email,
          role: session.user.role,
          name: me?.name || "",
          phone: me?.phone || "",
          nationalId: me?.nationalId || "",
          avatar: me?.avatar || "",
          assignedRounds: session.user.assignedRounds || [],
          myAssignments,
        }}
      />
    </DashboardShell>
  );
}
