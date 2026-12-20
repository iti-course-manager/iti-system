import { afterEach, describe, expect, it } from "vitest";
import { checkRateLimit, getClientIpFromHeaders } from "@/lib/rateLimit";

describe("checkRateLimit", () => {
  it("allows up to max requests in the window and blocks thereafter", () => {
    const key = `test-rl-${Date.now()}-${Math.random()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("isolates distinct keys", () => {
    const base = `test-rl-iso-${Date.now()}`;
    expect(checkRateLimit(`${base}:a`, 1, 60_000).allowed).toBe(true);
    expect(checkRateLimit(`${base}:a`, 1, 60_000).allowed).toBe(false);
    expect(checkRateLimit(`${base}:b`, 1, 60_000).allowed).toBe(true);
  });
});

describe("getClientIpFromHeaders", () => {
  const prevTrustProxy = process.env.TRUST_PROXY;

  afterEach(() => {
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrustProxy;
  });

  it("ignores spoofed X-Forwarded-For when TRUST_PROXY is not true", () => {
    delete process.env.TRUST_PROXY;
    const h = new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" });
    expect(getClientIpFromHeaders(h)).toBe("direct");
  });

  it("uses rightmost X-Forwarded-For hop when TRUST_PROXY=true", () => {
    process.env.TRUST_PROXY = "true";
    const h = new Headers({ "x-forwarded-for": "spoofed.ip, 203.0.113.10" });
    expect(getClientIpFromHeaders(h)).toBe("203.0.113.10");
  });
});
