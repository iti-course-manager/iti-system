import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getRequiredSession } from "@/lib/session";
import { CleanerClient } from "./cleaner-client";
import { getRawDataValues } from "./actions";

export default async function AiCleanerPage() {
  const session = await getRequiredSession();
  
  let rawData = { universities: [] as string[], faculties: [] as string[] };
  try {
    rawData = await getRawDataValues();
  } catch (error) {
    console.error("Failed to fetch raw data for cleaner:", error);
  }

  return (
    <DashboardShell role={session.user.role} name={session.user.name} title="AI Data Cleaner">
      <div className="mb-6 rounded-xl border border-blue-900/50 bg-blue-900/20 px-4 py-3 text-sm text-blue-200">
        Use Gemini AI to instantly standardize messy university and faculty names directly in your Google Sheet.
      </div>
      <CleanerClient rawData={rawData} />
    </DashboardShell>
  );
}
