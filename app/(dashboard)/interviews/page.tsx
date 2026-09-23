import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet } from "@/lib/googleSheets";
import { RoundAllocator } from "./round-allocator";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  
  if (!['admin', 'system_admin'].includes(session.user.role)) {
    const { redirect } = await import("next/navigation");
    const { homePathForRole } = await import("@/lib/auth");
    redirect(homePathForRole(session.user.role));
  }
  let rows: string[][] = [];
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (sheetId) {
    try {
      // First get headers to find the Round column dynamically
      const { getAuthClient } = await import("@/lib/googleSheets");
      const sheets = await getAuthClient();
      const tabTitle = 'Form_Responses_1';
      
      const headerRes = await sheets.spreadsheets.values.get({
        spreadsheetId: sheetId,
        range: `'${tabTitle}'!A1:ZZ1`
      });
      const headers = headerRes.data.values?.[0] || [];
      const roundColIndex = headers.findIndex((h: any) => String(h).toLowerCase().trim() === "round");
      const interviewStatusColIndex = headers.findIndex((h: any) => String(h).toLowerCase().trim() === "interview");
      
      const { syncEmptyInterviewStatuses } = await import("./actions");
      await syncEmptyInterviewStatuses(sheetId);

      // Fetch all rows (excluding header)
      rows = await readMainRegistrationSheet(sheetId);
      
      return (
        <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
          <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
            Filter applicants from the Main Registration Sheet, set their Interview Status, and allocate passed students to specific rounds.
          </div>
          <RoundAllocator data={rows} interviewStatusColIndex={interviewStatusColIndex} />
        </DashboardShell>
      );
    } catch (error) {
      console.error("Failed to fetch applicants:", error);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Round Allocation Center">
      <div className="mb-6 rounded-xl border-red-900/50 bg-red-900/20 px-4 py-3 text-sm text-red-200">
        Error loading data.
      </div>
    </DashboardShell>
  );
}
