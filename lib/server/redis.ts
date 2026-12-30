import { createRequire } from "node:module";

type RedisLike = {
  on(event: "error" | "message", cb: (...args: unknown[]) => void): unknown;
  connect(): Promise<unknown>;
  incr(key: string): Promise<number>;
  pexpire(key: string, ms: number): Promise<unknown>;
  pttl(key: string): Promise<number>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<unknown>;
  eval(script: string, numKeys: number, ...args: string[]): Promise<unknown>;
  publish(channel: string, message: string): Promise<unknown>;
  subscribe(channel: string): Promise<unknown>;
  status?: string;
};

const globalForRedis = globalThis as unknown as {
  __itiRedis?: RedisLike | null;
  __itiRedisMissing?: boolean;
};

const require = createRequire(import.meta.url);

export function getRedis(): RedisLike | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  if (globalForRedis.__itiRedisMissing) return null;
  if (globalForRedis.__itiRedis) return globalForRedis.__itiRedis;
  try {
    const RedisCtor = require("ioredis") as new (
      url: string,
      opts: Record<string, unknown>,
    ) => RedisLike;
    const client = new RedisCtor(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    client.on("error", (...args: unknown[]) => {
      const err = args[0] as Error | undefined;
      console.error("[redis] error:", err?.message || err);
    });
    globalForRedis.__itiRedis = client;
    return client;
  } catch (error) {
    console.error("[redis] init failed (is ioredis installed?):", error);
    globalForRedis.__itiRedisMissing = true;
    return null;
  }
}

export async function ensureRedisConnected(): Promise<RedisLike | null> {
  const client = getRedis();
  if (!client) return null;
  try {
    if (client.status === "ready") return client;
    await client.connect();
    return client;
  } catch (error) {
    console.error("[redis] connect failed:", error);
    return null;
  }
}


