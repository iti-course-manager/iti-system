import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { readMainRegistrationSheet } from "@/lib/googleSheets";
import { InterviewTable } from "./interview-table";

export default async function InterviewsPage() {
  const session = await getRequiredSession();
  let applicants: { id: string; name: string; phone: string; course: string; round: string; }[] = [];
  
  const sheetId = process.env.MAIN_REGISTRATION_SHEET_ID;
  if (sheetId) {
    try {
      const rows = await readMainRegistrationSheet(sheetId, "Registration!A:E");
      if (rows.length > 1) {
        const headers = rows[0].map((h: string) => h.toLowerCase().trim());
        const nameIdx = headers.findIndex(h => h.includes("name"));
        const phoneIdx = headers.findIndex(h => h.includes("phone"));
        const courseIdx = headers.findIndex(h => h.includes("course") || h.includes("track"));
        const roundIdx = headers.findIndex(h => h.includes("round"));

        applicants = rows.slice(1).map((row, index) => ({
          id: `applicant-${index}`,
          name: row[nameIdx] || "Unknown",
          phone: row[phoneIdx] || "Unknown",
          course: row[courseIdx] || "Unknown",
          round: row[roundIdx] || "Unknown",
        }));
      }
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
