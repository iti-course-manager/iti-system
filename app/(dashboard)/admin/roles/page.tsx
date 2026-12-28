import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { hasPermission } from "@/lib/permissions";
import { listRoleDefinitions } from "@/lib/roleStore";
import { getSystemUsers } from "@/lib/users";
import { toSafeUser } from "@/lib/userProfile";
import { RolesClient } from "./roles-client";

export const metadata = { title: "Roles & Permissions | ITI Course Manager" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const session = await getRequiredSession();
  const role = session.user.role;
  const canManage = role === "system_admin" || hasPermission(session.user, "manage_roles");

  if (!canManage) {
    return (
      <DashboardShell role={role} name={session.user.name} title="Roles & Permissions">
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-300">
          The manage_roles permission (or system_admin) is required.
        </div>
      </DashboardShell>
    );
  }

  const [roles, users] = await Promise.all([
    listRoleDefinitions().catch(() => []),
    getSystemUsers().catch(() => []),
  ]);

  return (
    <DashboardShell role={role} name={session.user.name} title="Roles & Permissions">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            ACCESS CONTROL // DYNAMIC ROLES
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">Roles &amp; Permissions</h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Custom roles add permissions on top of each user&apos;s base role. Base-role scope (assigned rounds)
            and system-admin-only areas are unaffected.
          </p>
        </div>
        <RolesClient
          initialRoles={roles}
          users={users.map((u) => {
            const safe = toSafeUser(u);
            return { email: safe.email, role: safe.role, customRoleCode: safe.customRoleCode ?? null };
          })}
        />
      </div>
    </DashboardShell>
  );
}
