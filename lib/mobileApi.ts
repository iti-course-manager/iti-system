/**
 * Staff-only mobile API helpers.
 * - Bearer token auth (hashed DB tokens, revocable/expiring)
 * - Per-IP + per-token rate limiting (in-memory, single-process)
 * - Standard JSON error envelope
 * - Permission checks
 *
 * No student endpoints. No attendance/device binding.
 */

import { NextResponse } from "next/server";
import { authenticateMobileToken } from "@/lib/mobileTokens";
import { getSystemUserFromDb, getSystemUsers } from "@/lib/users";
import { hasPermission, type PermissionKey } from "@/lib/permissions";

export type MobileAuthUser = {
  id: string;
  email: string;
  name: string;
  role: "system_admin" | "admin" | "instructor" | "coordinator";
  assignedRounds: string[];
  customRoleCode: string | null;
  permissions: string[];
};

export type MobileAuthContext = {
  user: MobileAuthUser;
  tokenId: string;
};

type RateBucket = { count: number; resetAt: number };
const buckets = new Map<string, RateBucket>();

function rateLimit(key: string, limit: number, windowMs: number): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    // Opportunistic cleanup
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return { ok: true };
  }
  b.count += 1;
  if (b.count > limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  return { ok: true };
}

function clientIp(request: Request): string {
  const h = request.headers;
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export function mobileError(
  status: number,
  code: string,
  message: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json(
    { ok: false, error: { code, message, ...(extra || {}) } },
    { status },
  );
}

export function mobileOk<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export async function requireMobileAuth(
  request: Request,
  options?: { permission?: PermissionKey; rateLimit?: { limit: number; windowMs: number } },
): Promise<{ ctx: MobileAuthContext } | { response: NextResponse }> {
  const ip = clientIp(request);
  const rl = options?.rateLimit ?? { limit: 120, windowMs: 60_000 };
  const ipLimit = rateLimit(`ip:${ip}`, rl.limit, rl.windowMs);
  if (!ipLimit.ok) {
    return {
      response: mobileError(429, "RATE_LIMITED", "Too many requests.", {
        retryAfterSec: ipLimit.retryAfterSec,
      }),
    };
  }

  const auth = request.headers.get("authorization") || "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  const raw = m?.[1]?.trim() || "";
  if (!raw) {
    return { response: mobileError(401, "UNAUTHORIZED", "Missing bearer token.") };
  }

  const token = await authenticateMobileToken(raw);
  if (!token) {
    return { response: mobileError(401, "UNAUTHORIZED", "Invalid or expired token.") };
  }

  const tokenLimit = rateLimit(`tok:${token.id}`, rl.limit, rl.windowMs);
  if (!tokenLimit.ok) {
    return {
      response: mobileError(429, "RATE_LIMITED", "Too many requests.", {
        retryAfterSec: tokenLimit.retryAfterSec,
      }),
    };
  }

  const user =
    (await getSystemUserFromDb(token.email)) ??
    (await getSystemUsers()).find((u) => u.email === token.email) ??
    null;
  if (!user) {
    return { response: mobileError(401, "UNAUTHORIZED", "Account not found.") };
  }

  // Staff-only.
  const role = String(user.role || "");
  if (!["system_admin", "admin", "instructor", "coordinator"].includes(role)) {
    return { response: mobileError(403, "FORBIDDEN", "Staff access only.") };
  }

  const sessionUser: MobileAuthUser = {
    id: user.email,
    email: user.email,
    name: user.name || user.email.split("@")[0] || "User",
    role: user.role as MobileAuthUser["role"],
    assignedRounds: user.assignedRounds || [],
    customRoleCode: user.customRoleCode || null,
    permissions: user.permissions || [],
  };

  if (options?.permission && !hasPermission(sessionUser, options.permission)) {
    return { response: mobileError(403, "FORBIDDEN", "Missing required permission.") };
  }

  return { ctx: { user: sessionUser, tokenId: token.id } };
}
