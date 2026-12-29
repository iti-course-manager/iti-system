/**
 * Lightweight sliding-window rate limiter.
 *
 * Hot path is in-memory (globalThis) for speed. Counters are periodically
 * flushed to the LokiJS `rate_limits` collection so they survive restarts.
 * This matches the app's single-instance deployment model (LokiJS/SSE are
 * also single-process); for multi-instance deploys, replace with a shared
 * external store.
 */

type BucketStore = Map<string, number[]>;

const globalForRateLimit = globalThis as unknown as {
  itiRateLimitBuckets?: BucketStore;
  itiRateLimitLastSweep?: number;
  itiRateLimitLastFlush?: number;
  itiRateLimitDirty?: boolean;
  itiRateLimitLoaded?: boolean;
  itiRateLimitLoadPromise?: Promise<void> | null;
};

const SWEEP_INTERVAL_MS = 5 * 60_000;
const MAX_TRACKED_KEYS = 10_000;
const FLUSH_INTERVAL_MS = 10_000;

function getStore(): BucketStore {
  if (!globalForRateLimit.itiRateLimitBuckets) {
    globalForRateLimit.itiRateLimitBuckets = new Map();
  }
  return globalForRateLimit.itiRateLimitBuckets;
}

async function loadPersistedBuckets(): Promise<void> {
  if (globalForRateLimit.itiRateLimitLoaded) return;
  if (globalForRateLimit.itiRateLimitLoadPromise) return globalForRateLimit.itiRateLimitLoadPromise;
  globalForRateLimit.itiRateLimitLoadPromise = (async () => {
    try {
      const { getCollection } = await import("@/lib/db");
      const col = await getCollection("rate_limits");
      const store = getStore();
      const now = Date.now();
      for (const doc of col.find() as Record<string, unknown>[]) {
        const key = String(doc.key || "");
        const timestamps = Array.isArray(doc.timestamps)
          ? (doc.timestamps as unknown[]).map((t) => Number(t)).filter((t) => Number.isFinite(t) && t > now - 24 * 60 * 60_000)
          : [];
        if (key && timestamps.length > 0 && !store.has(key)) {
          store.set(key, timestamps);
        }
      }
    } catch {
      // Best-effort: in-memory still works.
    } finally {
      globalForRateLimit.itiRateLimitLoaded = true;
      globalForRateLimit.itiRateLimitLoadPromise = null;
    }
  })();
  return globalForRateLimit.itiRateLimitLoadPromise;
}

async function flushPersistedBuckets(): Promise<void> {
  if (!globalForRateLimit.itiRateLimitDirty) return;
  const now = Date.now();
  const last = globalForRateLimit.itiRateLimitLastFlush ?? 0;
  if (now - last < FLUSH_INTERVAL_MS) return;
  globalForRateLimit.itiRateLimitDirty = false;
  globalForRateLimit.itiRateLimitLastFlush = now;
  try {
    const { getCollection, saveDb } = await import("@/lib/db");
    const col = await getCollection("rate_limits");
    const store = getStore();
    const cutoff = now - 24 * 60 * 60_000;
    // Replace tracked keys (small bounded set).
    for (const [key, timestamps] of store) {
      const active = timestamps.filter((t) => t > cutoff);
      const existing = col.findOne({ key } as object) as Record<string, unknown> | null;
      if (active.length === 0) {
        if (existing) col.remove(existing);
        continue;
      }
      if (existing) {
        existing.timestamps = active;
        existing.updatedAt = new Date(now).toISOString();
      } else {
        col.insert({ key, timestamps: active, updatedAt: new Date(now).toISOString() });
      }
    }
    await saveDb();
  } catch {
    // Best-effort: in-memory still works.
  }
}

function scheduleRateLimitPersistence(): void {
  void loadPersistedBuckets();
  void flushPersistedBuckets();
}

/** Await initial rate-limit state load (use in async sensitive routes). */
export async function ensureRateLimitLoaded(): Promise<void> {
  await loadPersistedBuckets();
}

// Best-effort eager load for server runtime.
void loadPersistedBuckets();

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
  scheduleRateLimitPersistence();
  const store = getStore();
  const cutoff = now - windowMs;
  const existing = (store.get(key) ?? []).filter((t) => t > cutoff);

  if (existing.length >= max) {
    store.set(key, existing);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(((existing[0] ?? now) + windowMs - now) / 1000)),
    };
  }

  existing.push(now);
  store.set(key, existing);
  globalForRateLimit.itiRateLimitDirty = true;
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
const globalForRateLimitWarn = globalThis as unknown as { itiRateLimitProxyWarned?: boolean };

export function getClientIpFromHeaders(h: Headers): string {
  const trustProxy = process.env.TRUST_PROXY === "true" || process.env.VERCEL === "1";
  if (!trustProxy) {
    if (!globalForRateLimitWarn.itiRateLimitProxyWarned) {
      const hasForwarded = Boolean(h.get("x-forwarded-for") || h.get("x-real-ip") || h.get("cf-connecting-ip"));
      if (hasForwarded) {
        globalForRateLimitWarn.itiRateLimitProxyWarned = true;
        console.warn("[rateLimit] Forwarded IP headers detected but TRUST_PROXY!=true; using shared \"direct\" bucket. Set TRUST_PROXY and TRUST_PROXY_HEADER when behind a trusted proxy.");
      }
    }
    return "direct";
  }
  // On Vercel, x-vercel-forwarded-for is platform-controlled and safe.
  if (process.env.VERCEL === "1") {
    const vercelIp = h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
    if (vercelIp) return vercelIp;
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
