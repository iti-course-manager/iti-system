import { Suspense } from "react";
import { readCourseSheet } from "@/lib/googleSheets";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { DataManagerClient, type TabDataset } from "./data-manager-client";

export function DataManagerTabSkeleton() {
  return <TableSkeleton rows={25} />;
}

export async function DataManagerAllTabsLoader({
  tabsInfo,
  selectedTabTitle,
}: {
  tabsInfo: { title: string; sheetId: number }[];
  selectedTabTitle: string;
}) {
  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID as string;
  // ONE read burst on page entry: every tab loads in parallel, each failure
  // degrades to an empty grid so a single bad tab can't blank the page.
  // Everything below (filtering, analysis, reports, tab switching) runs
  // client-side against this payload — no further sheet reads.
  const datasets: TabDataset[] = await Promise.all(
    tabsInfo.map(async (t) => {
      try {
        const rows = await readCourseSheet(spreadsheetId, `'${t.title}'!A:Z`);
        return { title: t.title, sheetId: t.sheetId, rows };
      } catch (error) {
        console.error(`Failed to fetch rows for tab ${t.title}:`, error);
        return { title: t.title, sheetId: t.sheetId, rows: [] as string[][] };
      }
    }),
  );

  return (
    <DataManagerClient
      tabs={tabsInfo}
      initialData={datasets}
      selectedTab={selectedTabTitle}
    />
  );
}

export function DataManagerAllTabsSuspense({
  tabsInfo,
  selectedTabTitle,
}: {
  tabsInfo: { title: string; sheetId: number }[];
  selectedTabTitle: string;
}) {
  return (
    <Suspense fallback={<DataManagerTabSkeleton />}>
      <DataManagerAllTabsLoader
        tabsInfo={tabsInfo}
        selectedTabTitle={selectedTabTitle}
      />
    </Suspense>
  );
}
