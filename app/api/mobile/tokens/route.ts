import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { listMobileTokensForUser } from "@/lib/mobileTokens";

export async function GET(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  const tokens = await listMobileTokensForUser(auth.ctx.user.email);
  return mobileOk({ tokens });
}

export async function POST() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use GET.");
}
