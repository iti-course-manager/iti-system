import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { getMainSheetTabs, filterRoundTabs } from "@/lib/googleSheets";

export async function GET(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  const { user } = auth.ctx;

  try {
    const tabs = await getMainSheetTabs().catch(() => [] as string[]);
    const roundTabs = filterRoundTabs(tabs);
    const isAdmin = user.role === "admin" || user.role === "system_admin";
    const assigned = new Set((user.assignedRounds || []).map((r) => r.trim().toLowerCase()).filter(Boolean));
    const visible = isAdmin
      ? roundTabs
      : roundTabs.filter((r: string) => assigned.has(r.trim().toLowerCase()));

    return mobileOk({
      rounds: visible,
      scoped: !isAdmin,
    });
  } catch {
    return mobileError(500, "INTERNAL_ERROR", "Failed to load rounds.");
  }
}

export async function POST() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use GET.");
}
