import { EventEmitter } from "events";
import { randomUUID } from "node:crypto";

type EventPayload = unknown;
const CHANNEL = "iti:events";
const INSTANCE_ID = randomUUID();

const globalForEmitter = globalThis as unknown as {
  emitter: EventEmitter | undefined;
  __itiEmitterBridgeReady?: boolean;
};

function createEmitter(): EventEmitter {
  const e = new EventEmitter();
  e.setMaxListeners(100);

  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) return e;

  const originalEmit = e.emit.bind(e);
  let pub: { on(event: string, cb: (...args: unknown[]) => void): unknown; connect(): Promise<unknown>; publish(channel: string, message: string): Promise<unknown> } | null = null;
  let sub: { on(event: string, cb: (...args: unknown[]) => void): unknown; connect(): Promise<unknown>; subscribe(channel: string): Promise<unknown> } | null = null;

  const ensureBridge = () => {
    if (globalForEmitter.__itiEmitterBridgeReady) return;
    globalForEmitter.__itiEmitterBridgeReady = true;
    void (async () => {
      let lastErrAt = 0;
      const logErr = (label: string, err: unknown) => {
        const now = Date.now();
        if (now - lastErrAt < 30_000) return; // throttle spam
        lastErrAt = now;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(label, msg);
      };
      try {
        const ioredis = await import("ioredis");
        const RedisCtor = (ioredis.default ?? ioredis) as unknown as new (
          url: string,
          opts: Record<string, unknown>,
        ) => {
          on(event: string, cb: (...args: unknown[]) => void): unknown;
          connect(): Promise<unknown>;
          publish(channel: string, message: string): Promise<unknown>;
          subscribe(channel: string): Promise<unknown>;
        };
        pub = new RedisCtor(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
        sub = new RedisCtor(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
        pub.on("error", (...args: unknown[]) => logErr("[emitter-pub] redis error:", args[0]));
        sub.on("error", (...args: unknown[]) => logErr("[emitter-sub] redis error:", args[0]));
        await sub.connect();
        await sub.subscribe(CHANNEL);
        sub.on("message", (...args: unknown[]) => {
          const message = String(args[1] ?? "");
          try {
            const parsed = JSON.parse(message) as { event?: string; payload?: EventPayload; origin?: string };
            if (!parsed?.event || parsed.origin === INSTANCE_ID) return;
            originalEmit(parsed.event, parsed.payload);
          } catch {
            // ignore malformed pubsub messages
          }
        });
        await pub.connect();
      } catch (error) {
        logErr("[emitter] redis bridge init failed:", error);
        pub = null;
        sub = null;
      }
    })();
  };

  ensureBridge();

  e.emit = ((event: string | symbol, ...args: unknown[]) => {
    const localResult = originalEmit(event, ...args);
    if (typeof event === "string" && pub) {
      const payload = args[0];
      void pub
        .publish(CHANNEL, JSON.stringify({ event, payload, origin: INSTANCE_ID }))
        .catch(() => { /* bridge is best-effort; local emit already happened */ });
    }
    return localResult;
  }) as typeof e.emit;

  return e;
}

export const emitter = globalForEmitter.emitter ?? createEmitter();

globalForEmitter.emitter = emitter;
