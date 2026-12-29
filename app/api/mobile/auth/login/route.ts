import bcrypt from "bcryptjs";
import { getSystemUserFromDb, getSystemUsers } from "@/lib/users";
import { createMobileToken } from "@/lib/mobileTokens";
import { mobileError, mobileOk } from "@/lib/mobileApi";
import { checkRateLimit, effectiveIpLimit, ensureRateLimitLoaded, getClientIpFromHeaders } from "@/lib/rateLimit";

const MOBILE_LOGIN_LIMIT = 20;
const MOBILE_LOGIN_WINDOW_MS = 10 * 60_000;

export async function POST(request: Request) {
  await ensureRateLimitLoaded();
  const ip = getClientIpFromHeaders(request.headers);
  const limit = checkRateLimit(`mobile-login:ip:${ip}`, effectiveIpLimit(ip, MOBILE_LOGIN_LIMIT), MOBILE_LOGIN_WINDOW_MS);
  if (!limit.allowed) {
    return mobileError(429, "RATE_LIMITED", "Too many login attempts. Try again later.", {
      retryAfterSec: limit.retryAfterSeconds,
    });
  }

  let body: { email?: string; password?: string; label?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return mobileError(400, "BAD_REQUEST", "Invalid JSON body.");
  }

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) return mobileError(400, "BAD_REQUEST", "Email and password are required.");

  const user =
    (await getSystemUserFromDb(email)) ??
    (await getSystemUsers()).find((u) => u.email === email) ??
    null;
  // Generic error to avoid account enumeration.
  if (!user) return mobileError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
  const role = String(user.role || "");
  if (!["system_admin", "admin", "instructor", "coordinator"].includes(role)) {
    return mobileError(403, "FORBIDDEN", "Staff access only.");
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return mobileError(401, "INVALID_CREDENTIALS", "Invalid email or password.");

  const { token, record } = await createMobileToken({
    email: user.email,
    role,
    label: String(body.label || "mobile-app").slice(0, 60),
  });

  return mobileOk({
    token,
    tokenType: "Bearer",
    expiresAt: record.expiresAt,
    user: {
      email: user.email,
      name: user.name || user.email.split("@")[0] || "User",
      role,
      assignedRounds: user.assignedRounds || [],
      permissions: user.permissions || [],
      customRoleCode: user.customRoleCode || null,
    },
  });
}

export async function GET() {
  return mobileError(405, "METHOD_NOT_ALLOWED", "Use POST.");
}
