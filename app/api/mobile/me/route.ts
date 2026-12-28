import { mobileError, mobileOk, requireMobileAuth } from "@/lib/mobileApi";

export async function GET(request: Request) {
  const auth = await requireMobileAuth(request);
  if ("response" in auth) return auth.response;
  const u = auth.ctx.user;
  return mobileOk({
    email: u.email,
    name: u.name,
    role: u.role,
    assignedRounds: u.assignedRounds || [],
    permissions: u.permissions || [],
    customRoleCode: u.customRoleCode || null,
  });
}

export async function POST() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use GET.");
}
