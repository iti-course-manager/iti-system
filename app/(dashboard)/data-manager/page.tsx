import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getAllTabsWithIds, getSettingsTabsWithIds, getSettingsSpreadsheetId, isSystemTab } from "@/lib/googleSheets";
import { mergeTabs, type DataManagerTab } from "@/lib/dataManagerTabs";
import { DataManagerAllTabsSuspense } from "./tab-loader";

export default async function DataManagerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getRequiredSession();
  
  if (session.user.role !== "system_admin") {
    const { homePathForRole } = await import("@/lib/auth");
    const { redirect } = await import("next/navigation");
    redirect(homePathForRole(session.user.role));
  }
  
  // P6: expose EVERY main + settings tab, each tagged with source +
  // spreadsheet + read-only/editable. MAIN-only stays getAllTabsWithIds;
  // settings via getSettingsTabsWithIds (never fall back to MAIN).
  let tabsInfo: DataManagerTab[] = [];
  const mainSpreadsheetId = process.env.MAIN_SPREADSHEET_ID || "";
  let settingsSpreadsheetId = "";
  try { settingsSpreadsheetId = getSettingsSpreadsheetId(); } catch { /* settings optional for listing */ }

  let mainTabs: { title: string; sheetId: number }[] = [];
  try { mainTabs = await getAllTabsWithIds(); } catch (error) { console.error("Failed to fetch main tabs:", error); }

  let settingsTabs: { title: string; sheetId: number }[] = [];
  try { settingsTabs = await getSettingsTabsWithIds(); } catch (error) { console.error("Failed to fetch settings tabs:", error); }

  tabsInfo = mergeTabs(mainTabs, settingsTabs, mainSpreadsheetId, settingsSpreadsheetId, isSystemTab);

  const resolvedParams = await searchParams;
  const selectedTabTitle = resolvedParams.tab || (tabsInfo[0]?.title || "");
  const selectedTab = tabsInfo.find(t => t.title === selectedTabTitle);

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Data Manager">
      <div className="space-y-5">
        <div className="glass-panel hud-brackets mesh-crimson p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--telemetry)]">
                DATA ENGINE // SPREADSHEET MATRIX
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text)]">
                Direct Sheet &amp; Analytics Explorer
              </h1>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Inspect, filter, analyze, and export raw Main and Settings tabs with column pinning and presets.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--text)]">{mainTabs.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Main Tabs</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 py-2 text-center">
                <p className="font-mono text-lg font-bold text-[var(--telemetry)]">{settingsTabs.length}</p>
                <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">Settings</p>
              </div>
            </div>
          </div>
        </div>

        {selectedTabTitle && selectedTab ? (
          <DataManagerAllTabsSuspense
            tabsInfo={tabsInfo}
            selectedTabTitle={selectedTabTitle}
          />
        ) : (
          <p className="glass-panel p-4 text-sm text-[var(--muted)]">
            No tab selected.
          </p>
        )}
      </div>
    </DashboardShell>
  );
}