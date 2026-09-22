import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getAllTabsWithIds, readCourseSheet } from "@/lib/googleSheets";
import { DataManagerClient } from "./data-manager-client";

export default async function DataManagerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getRequiredSession();
  
  if (session.user.role !== "admin" && session.user.role !== "system_admin") {
    const { homePathForRole } = await import("@/lib/auth");
    const { redirect } = await import("next/navigation");
    redirect(homePathForRole(session.user.role));
  }
  
  let tabsInfo: { title: string, sheetId: number }[] = [];
  let rows: string[][] = [];
  
  try {
    tabsInfo = await getAllTabsWithIds();
  } catch (error) {
    console.error("Failed to fetch tabs info:", error);
  }

  const resolvedParams = await searchParams;
  const selectedTabTitle = resolvedParams.tab || (tabsInfo[0]?.title || "");
  const selectedTab = tabsInfo.find(t => t.title === selectedTabTitle);

  if (selectedTabTitle) {
    try {
      rows = await readCourseSheet(process.env.MAIN_SPREADSHEET_ID as string, `'${selectedTabTitle}'!A:Z`);
    } catch (error) {
      console.error("Failed to fetch rows for tab:", error);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Data Manager (Spreadsheet Editor)">
      <div className="mb-6 rounded-xl border border-slate-700/50 bg-slate-800/20 px-4 py-3 text-sm text-slate-300">
        Directly manipulate Google Sheets data. Changes made here apply instantly to the underlying spreadsheet.
      </div>
      <DataManagerClient 
        tabs={tabsInfo} 
        selectedTab={selectedTabTitle} 
        sheetId={selectedTab?.sheetId || 0}
        initialRows={rows} 
      />
    </DashboardShell>
  );
}
