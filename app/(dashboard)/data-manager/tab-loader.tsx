import { Suspense } from "react";
import { readCourseSheet } from "@/lib/googleSheets";
import { TableSkeleton } from "@/components/ui/table-skeleton";
import { DataManagerClient } from "./data-manager-client";

export function DataManagerTabSkeleton() {
  return <TableSkeleton rows={25} />;
}

export async function DataManagerTabLoader({
  tabsInfo,
  selectedTabTitle,
  selectedSheetId,
}: {
  tabsInfo: { title: string; sheetId: number }[];
  selectedTabTitle: string;
  selectedSheetId: number;
}) {
  let rows: string[][] = [];

  try {
    rows = await readCourseSheet(process.env.MAIN_SPREADSHEET_ID as string, `'${selectedTabTitle}'!A:Z`);
  } catch (error) {
    console.error("Failed to fetch rows for tab:", error);
  }

  return (
    <DataManagerClient
      tabs={tabsInfo}
      selectedTab={selectedTabTitle}
      sheetId={selectedSheetId}
      initialRows={rows}
    />
  );
}

export function DataManagerTabSuspense({
  tabsInfo,
  selectedTabTitle,
  selectedSheetId,
}: {
  tabsInfo: { title: string; sheetId: number }[];
  selectedTabTitle: string;
  selectedSheetId: number;
}) {
  return (
    <Suspense key={selectedTabTitle} fallback={<DataManagerTabSkeleton />}>
      <DataManagerTabLoader
        tabsInfo={tabsInfo}
        selectedTabTitle={selectedTabTitle}
        selectedSheetId={selectedSheetId}
      />
    </Suspense>
  );
}