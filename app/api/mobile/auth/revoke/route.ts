import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";
import { revokeMobileToken } from "@/lib/mobileTokens";

export async function POST(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  let body: { tokenId?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return mobileError(400, "BAD_REQUEST", "Invalid JSON body.");
  }
  const tokenId = String(body.tokenId || "").trim();
  if (!tokenId) return mobileError(400, "BAD_REQUEST", "tokenId is required.");
  const ok = await revokeMobileToken(tokenId, auth.ctx.user.email);
  if (!ok) return mobileError(404, "NOT_FOUND", "Token not found.");
  return mobileOk({ revoked: true, tokenId });
}

export async function GET() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use POST.");
}
