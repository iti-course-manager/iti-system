import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { getVisibleAnnouncementsForUser } from "@/lib/announcementStore";

export async function GET(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  const u = auth.ctx.user;

  try {
    const items = await getVisibleAnnouncementsForUser({
      email: u.email,
      role: u.role,
    });
    return mobileOk({ announcements: items });
  } catch {
    return mobileError(500, "INTERNAL_ERROR", "Failed to load announcements.");
  }
}

export async function POST() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use GET.");
}
