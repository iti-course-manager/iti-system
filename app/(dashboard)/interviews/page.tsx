import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet } from "@/lib/googleSheets";
import { InterviewTable } from "./interview-table";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  let applicants: { id: string; name: string; phone: string; course: string; round: string; }[] = [];
  
  const sheetId = process.env.MAIN_SPREADSHEET_ID;
  if (sheetId) {
    try {
      const rows = await readMainRegistrationSheet(sheetId, "'Form Responses 1'!A2:N");
      
      applicants = rows.map((row, index) => ({
        id: `applicant-${index}`,
        name: row[3] || row[2] || "Unknown",
        phone: row[5] || "Unknown",
        course: row[9] || "Unknown",
        round: "Current", // No round column specified in the mapping
      }));
    } catch (error) {
      console.error("Failed to fetch applicants:", error);
    }
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="Interviews & Roster">
      <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        Process applicants from the Main Registration Sheet to build your Course Roster.
      </div>
      <InterviewTable initialApplicants={applicants} />
    </DashboardShell>
  );
}
