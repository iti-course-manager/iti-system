import { afterEach, describe, expect, it } from "vitest";
import { checkRateLimit, effectiveIpLimit, getClientIpFromHeaders } from "@/lib/rateLimit";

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
  const prevTrustHeader = process.env.TRUST_PROXY_HEADER;

  afterEach(() => {
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrustProxy;
    if (prevTrustHeader === undefined) delete process.env.TRUST_PROXY_HEADER;
    else process.env.TRUST_PROXY_HEADER = prevTrustHeader;
  });

  it("ignores spoofed X-Forwarded-For when TRUST_PROXY is not true", () => {
    delete process.env.TRUST_PROXY;
    const h = new Headers({ "x-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8" });
    expect(getClientIpFromHeaders(h)).toBe("direct");
  });

  it("uses rightmost X-Forwarded-For hop when TRUST_PROXY=true and ignores cf-connecting-ip unless configured", () => {
    process.env.TRUST_PROXY = "true";
    delete process.env.TRUST_PROXY_HEADER;
    const h = new Headers({ "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "spoofed.ip, 203.0.113.10" });
    expect(getClientIpFromHeaders(h)).toBe("203.0.113.10");
  });

  it("reads cf-connecting-ip when TRUST_PROXY_HEADER=cf-connecting-ip and scales direct limits", () => {
    process.env.TRUST_PROXY = "true";
    process.env.TRUST_PROXY_HEADER = "cf-connecting-ip";
    const h = new Headers({ "cf-connecting-ip": "198.51.100.4", "x-forwarded-for": "203.0.113.10" });
    expect(getClientIpFromHeaders(h)).toBe("198.51.100.4");
    expect(effectiveIpLimit("direct", 10)).toBe(100);
    expect(effectiveIpLimit("198.51.100.4", 10)).toBe(10);
  });
});
