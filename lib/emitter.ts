import { EventEmitter } from "events";

const globalForEmitter = globalThis as unknown as {
  emitter: EventEmitter | undefined;
};

export const emitter =
  globalForEmitter.emitter ??
  (() => {
    const e = new EventEmitter();
    e.setMaxListeners(100);
    return e;
  })();

globalForEmitter.emitter = emitter;
