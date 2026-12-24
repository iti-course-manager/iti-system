/**
 * Lightweight in-memory sliding-window rate limiter.
 * Backed by globalThis so Next.js dev/HMR bundles share the same counters.
 */

type BucketStore = Map<string, number[]>;

const globalForRateLimit = globalThis as unknown as {
  itiRateLimitBuckets?: BucketStore;
  itiRateLimitLastSweep?: number;
};

const SWEEP_INTERVAL_MS = 5 * 60_000;
const MAX_TRACKED_KEYS = 10_000;

function getStore(): BucketStore {
  if (!globalForRateLimit.itiRateLimitBuckets) {
    globalForRateLimit.itiRateLimitBuckets = new Map();
  }
  return globalForRateLimit.itiRateLimitBuckets;
}

function sweepStale(now: number, maxAgeMs: number): void {
  const store = getStore();
  const lastSweep = globalForRateLimit.itiRateLimitLastSweep ?? 0;
  if (now - lastSweep < SWEEP_INTERVAL_MS && store.size < MAX_TRACKED_KEYS) {
    return;
  }
  globalForRateLimit.itiRateLimitLastSweep = now;
  const cutoff = now - maxAgeMs;
  for (const [key, timestamps] of store) {
    const active = timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      store.delete(key);
    } else if (active.length !== timestamps.length) {
      store.set(key, active);
    }
  }
}

export function checkRateLimit(
  key: string,
  max: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  sweepStale(now, Math.max(windowMs, 15 * 60_000));
  const store = getStore();
  const cutoff = now - windowMs;
  const existing = (store.get(key) ?? []).filter((t) => t > cutoff);

  if (existing.length >= max) {
    store.set(key, existing);
    const oldest = existing[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.push(now);
  store.set(key, existing);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function effectiveIpLimit(ip: string, max: number): number {
  return ip === "direct" ? max * 10 : max;
}

/**
 * Resolves a client IP for rate-limit bucketing. Only trusts proxy forwarding
 * headers when TRUST_PROXY=true (preventing X-Forwarded-For spoofing on direct
 * deployments). When TRUST_PROXY_HEADER is configured, reads that header first.
 */
export function getClientIpFromHeaders(h: Headers): string {
  if (process.env.TRUST_PROXY !== "true") {
    return "direct";
  }
  const configured = process.env.TRUST_PROXY_HEADER?.toLowerCase().trim();
  if (configured === "cf-connecting-ip") {
    const cfIp = h.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp;
  } else if (configured === "x-vercel-forwarded-for") {
    const vercelIp = h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (vercelIp) return vercelIp;
  } else if (configured === "x-real-ip") {
    const realIp = h.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  const realIp = h.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "direct";
}
