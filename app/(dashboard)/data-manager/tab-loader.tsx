import { Suspense } from "react";
import { readCourseSheet } from "@/lib/googleSheets";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import type { DataManagerTab } from "@/lib/dataManagerTabs";
import { DataManagerClient, type TabDataset } from "./data-manager-client";

export function DataManagerTabSkeleton() {
  return <TableSkeleton rows={25} />;
}

export async function DataManagerAllTabsLoader({
  tabsInfo,
  selectedTabTitle,
}: {
  tabsInfo: DataManagerTab[];
  selectedTabTitle: string;
}) {
  // ONE read burst on page entry: every tab loads in parallel, each failure
  // degrades to an empty grid so a single bad tab can't blank the page.
  // P6: each tab is read from ITS OWN spreadsheet (main + settings); per-tab
  // read-only/source/spreadsheetId are passed through. No further sheet reads.
  const datasets: TabDataset[] = await Promise.all(
    tabsInfo.map(async (t) => {
      try {
        let rows = await readCourseSheet(t.spreadsheetId, `'${t.title}'!A:ZZ`);
        if (t.title.replace(/[\s_]+/g, "").toLowerCase() === "systemusers" && rows.length > 1) {
          // Never serialize password hashes (col 1), reset tokens/expiry (cols 4-5),
          // or encrypted National IDs (col 8) to the browser.
          const REDACTED_COLS = new Set([1, 4, 5, 8]);
          rows = [
            rows[0],
            ...rows.slice(1).map((r) =>
              r.map((cell, idx) => (REDACTED_COLS.has(idx) && cell ? "[REDACTED]" : cell)),
            ),
          ];
        }
        return { title: t.title, sheetId: t.sheetId, rows, spreadsheetId: t.spreadsheetId, readOnly: t.readOnly, source: t.source };
      } catch (error) {
        console.error(`Failed to fetch rows for tab ${t.title}:`, error);
        return { title: t.title, sheetId: t.sheetId, rows: [] as string[][], spreadsheetId: t.spreadsheetId, readOnly: t.readOnly, source: t.source };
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
  tabsInfo: DataManagerTab[];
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

