#!/usr/bin/env node
/**
 * HTTP smoke test (no dependencies). Start the app first:
 *   npm run build && npm run start
 * then:  node scripts/smoke.mjs [baseUrl]
 * Checks key public routes respond and security headers are present.
 */

const base = (process.argv[2] || process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

const checks = [
  { path: "/login", expectStatus: [200] },
  { path: "/student-portal", expectStatus: [200, 307, 308] },
  { path: "/", expectStatus: [200, 307, 308] },
  { path: "/api/stream", expectStatus: [401, 403] }, // unauthenticated: must not be 200/500
];

let failures = 0;

for (const check of checks) {
  try {
    const res = await fetch(`${base}${check.path}`, { redirect: "manual" });
    const ok = check.expectStatus.includes(res.status);
    console.log(`${ok ? "PASS" : "FAIL"} ${check.path} -> ${res.status} (expected ${check.expectStatus.join("/")})`);
    if (!ok) failures++;
    if (check.path === "/login") {
      const csp = res.headers.get("content-security-policy");
      const frame = res.headers.get("x-frame-options");
      console.log(`     CSP ${csp ? "present" : "MISSING"} · X-Frame-Options ${frame ?? "MISSING"}`);
      if (!csp || frame !== "DENY") failures++;
    }
  } catch (error) {
    console.log(`FAIL ${check.path} -> ${error instanceof Error ? error.message : String(error)}`);
    failures++;
  }
}

if (failures > 0) {
  console.error(`Smoke failed: ${failures} check(s).`);
  process.exit(1);
}
console.log("Smoke OK.");
