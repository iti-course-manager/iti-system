import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { getManualTasks } from "@/lib/manualTaskStore";

export async function GET(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  const { user } = auth.ctx;

  try {
    const tasks = await getManualTasks().catch(() => []);
    const isAdmin = user.role === "admin" || user.role === "system_admin";
    const email = user.email.toLowerCase();
    const assignedRounds = new Set((user.assignedRounds || []).map((r) => r.trim().toLowerCase()).filter(Boolean));
    const visible = tasks.filter((t) => {
      if (t.deletedAt) return false;
      if (isAdmin) return true;
      const assignedToMe = (t.assignees || []).some((a) => a.toLowerCase() === email);
      const inMyRound = t.round ? assignedRounds.has(t.round.trim().toLowerCase()) : false;
      return assignedToMe || inMyRound;
    });
    return mobileOk({ tasks: visible });
  } catch {
    return mobileError(500, "INTERNAL_ERROR", "Failed to load tasks.");
  }
}

export async function POST() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use GET.");
}
