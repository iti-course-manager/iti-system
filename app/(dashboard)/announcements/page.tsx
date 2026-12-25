import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getVisibleAnnouncementsForUser, getAnnouncementReads } from "@/lib/announcementStore";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { normalizeEmail } from "@/lib/announcements";
import { AnnouncementsClient } from "./announcements-client";

export default async function AnnouncementsPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.role;
  const email = session.user.email || "";

  const [announcements, reads, users] = await Promise.all([
    getVisibleAnnouncementsForUser({ email, role }).catch(() => []),
    getAnnouncementReads().catch(() => []),
    role === "admin" || role === "system_admin" ? getSystemUsers().catch(() => []) : Promise.resolve([]),
  ]);

  const readSet = new Set(reads.filter((r) => r.email === normalizeEmail(email)).map((r) => r.announcementId));
  const safeUsers = users.map(toSafeUser).map((u) => ({ email: u.email, name: u.name || u.email, role: u.role }));

  return (
    <DashboardShell role={role} name={session.user.name} title="Announcements">
      <div className="mb-4">
        <p className="text-sm text-[var(--muted)]">Updates and announcements targeted to you by role or by name.</p>
      </div>
      <AnnouncementsClient
        announcements={announcements}
        readIds={[...readSet]}
        canManage={role === "admin" || role === "system_admin"}
        users={safeUsers}
      />
    </DashboardShell>
  );
}
