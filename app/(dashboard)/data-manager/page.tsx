import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { getAllTabsWithIds } from "@/lib/googleSheets";
import { DataManagerTabSuspense } from "./tab-loader";

export default async function DataManagerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const session = await getRequiredSession();
  
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    const { homePathForRole } = await import("@/lib/auth");
    const { redirect } = await import("next/navigation");
    redirect(homePathForRole(session.user.role));
  }
  
  let tabsInfo: { title: string, sheetId: number }[] = [];
  
  try {
    tabsInfo = await getAllTabsWithIds();
  } catch (error) {
    console.error("Failed to fetch tabs info:", error);
  }

  const resolvedParams = await searchParams;
  const selectedTabTitle = resolvedParams.tab || (tabsInfo[0]?.title || "");
  const selectedTab = tabsInfo.find(t => t.title === selectedTabTitle);

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Data Manager (Spreadsheet Editor)">
      {selectedTabTitle && selectedTab ? (
        <DataManagerTabSuspense
          tabsInfo={tabsInfo}
          selectedTabTitle={selectedTabTitle}
          selectedSheetId={selectedTab.sheetId}
        />
      ) : (
        <p className="glass-panel p-4 text-sm text-zinc-500">
          No tab selected.
        </p>
      )}
    </DashboardShell>
  );
}