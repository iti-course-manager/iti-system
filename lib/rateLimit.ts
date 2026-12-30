/**
 * Sliding-window rate limiter.
 *
 * Default (single-instance): in-memory hot path + best-effort LokiJS persistence.
 * Multi-instance: when REDIS_URL is configured, `checkRateLimitAsync()` uses
 * Redis counters (shared across instances) while the sync `checkRateLimit()`
 * keeps the local in-memory fallback for callers that cannot await.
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
      if (process.env.DATA_BACKEND?.toLowerCase() === "postgres" && process.env.DATABASE_URL) {
        const { listDocuments } = await import("@/lib/server/db/documentStore");
        const docs = await listDocuments("rate_limits");
        const store = getStore();
        const now = Date.now();
        for (const doc of docs) {
          const key = String(doc.key || "");
          const timestamps = Array.isArray(doc.timestamps)
            ? (doc.timestamps as unknown[]).map((t) => Number(t)).filter((t) => Number.isFinite(t) && t > now - 24 * 60 * 60_000)
            : [];
          if (key && timestamps.length > 0 && !store.has(key)) {
            store.set(key, timestamps);
          }
        }
      } else {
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
    if (process.env.DATA_BACKEND?.toLowerCase() === "postgres" && process.env.DATABASE_URL) {
      const { upsertDocument, deleteDocument } = await import("@/lib/server/db/documentStore");
      const store = getStore();
      const cutoff = now - 24 * 60 * 60_000;
      for (const [key, timestamps] of store) {
        const active = timestamps.filter((t) => t > cutoff);
        if (active.length === 0) {
          await deleteDocument("rate_limits", key);
          continue;
        }
        await upsertDocument("rate_limits", key, { key, timestamps: active, updatedAt: new Date(now).toISOString() });
      }
    } else {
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
    }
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

/**
 * Distributed rate limit (Redis) with local fallback.
 * Use this in async sensitive routes when multi-instance correctness matters.
 */
export async function checkRateLimitAsync(
  key: string,
  max: number,
  windowMs: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) return checkRateLimit(key, max, windowMs);

  try {
    const { ensureRedisConnected } = await import("@/lib/server/redis");
    const redis = await ensureRedisConnected();
    if (!redis) return checkRateLimit(key, max, windowMs);

    const redisKey = `iti:rl:${key}`;
    const rawResult = await (redis as unknown as {
      eval: (script: string, numKeys: number, ...args: (string | number)[]) => Promise<[number, number]>;
    }).eval(
      "local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; local p = redis.call('PTTL', KEYS[1]); return {c, p}",
      1,
      redisKey,
      windowMs,
    );
    const count = Number(rawResult?.[0] ?? 0);
    const pttl = Number(rawResult?.[1] ?? windowMs);
    if (count > max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((pttl > 0 ? pttl : windowMs) / 1000)),
      };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch (error) {
    console.error("[rateLimit] Redis check failed, falling back to local:", error);
    return checkRateLimit(key, max, windowMs);
  }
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
