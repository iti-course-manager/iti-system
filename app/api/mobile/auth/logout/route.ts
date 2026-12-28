import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { revokeMobileToken } from "@/lib/mobileTokens";

export async function POST(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  await revokeMobileToken(auth.ctx.tokenId, auth.ctx.user.email);
  return mobileOk({ revoked: true });
}

export async function GET() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use POST.");
}
