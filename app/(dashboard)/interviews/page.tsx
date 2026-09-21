import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet } from "@/lib/googleSheets";
import { RoundAllocator } from "./round-allocator";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  let rows: string[][] = [];
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (sheetId) {
    try {
      // Exclude header row if readMainRegistrationSheet includes it?
      // Actually readMainRegistrationSheet fetches 'Form Responses 1'!A2:N so it excludes header.
      rows = await readMainRegistrationSheet(sheetId);
    } catch (error) {
      console.error("Failed to fetch applicants:", error);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
      <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        Filter applicants from the Main Registration Sheet and allocate them to specific course rounds.
      </div>
      <RoundAllocator data={rows} />
    </DashboardShell>
  );
}
