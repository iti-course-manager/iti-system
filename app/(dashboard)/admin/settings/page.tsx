import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { homePathForRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SettingsClient } from "./settings-client";
import { SiteSettingsForm } from "./site-settings-form";
import { getSiteSettings } from "@/lib/siteSettingsStore";

export default async function AdminSettingsPage() {
  const session = await getRequiredSession();
  if (session.user.role !== "system_admin") {
    redirect(homePathForRole(session.user.role));
  }

  const siteSettings = await getSiteSettings().catch(() => null);

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Settings">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
            SYSTEM CONFIGURATION // ENV &amp; DATA SYNC
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
            Environment &amp; Database Controls
          </h1>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Manage runtime environment variables, restart the local server, and synchronize the embedded DB with Google Sheets.
          </p>
        </div>
        <SettingsClient />
        {siteSettings && <SiteSettingsForm initial={siteSettings} />}
      </div>
    </DashboardShell>
  );
}
