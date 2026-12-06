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
      {selectedTabTitle && selectedTab ? (
        <DataManagerAllTabsSuspense
          tabsInfo={tabsInfo}
          selectedTabTitle={selectedTabTitle}
        />
      ) : (
        <p className="glass-panel p-4 text-sm text-zinc-500">
          No tab selected.
        </p>
      )}
    </DashboardShell>
  );
}