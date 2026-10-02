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
      <CleanerClient rawData={rawData} />
    </DashboardShell>
  );
}
