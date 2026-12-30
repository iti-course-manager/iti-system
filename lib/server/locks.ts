import { randomUUID } from "node:crypto";
import { ensureRedisConnected } from "@/lib/server/redis";

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end`;

export async function withRedisLock<T>(
  name: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<{ acquired: false } | { acquired: true; result: T }> {
  const redis = await ensureRedisConnected();
  if (!redis) return { acquired: false };

  const key = `iti:lock:${name}`;
  const token = randomUUID();
  const ok = await redis.set(key, token, "PX", ttlMs, "NX");
  if (ok !== "OK") return { acquired: false };

  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    try {
      await redis.eval(RELEASE_LOCK_SCRIPT, 1, key, token);
    } catch (error) {
      console.error("[redis] lock release failed:", error);
    }
  }
}
