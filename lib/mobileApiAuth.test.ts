import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/mobileTokens", () => ({
  authenticateMobileToken: vi.fn(async () => null),
  listMobileTokensForUser: vi.fn(async () => []),
  revokeMobileToken: vi.fn(async () => false),
}));
vi.mock("@/lib/users", () => ({
  getSystemUserFromDb: vi.fn(async () => null),
  getSystemUsers: vi.fn(async () => []),
}));
vi.mock("@/lib/googleSheets", () => ({
  getMainSheetTabs: vi.fn(async () => ["Round1"]),
  filterRoundTabs: vi.fn((tabs: string[]) => tabs),
}));
vi.mock("@/lib/announcementStore", () => ({
  getVisibleAnnouncementsForUser: vi.fn(async () => []),
}));
vi.mock("@/lib/manualTaskStore", () => ({
  getManualTasks: vi.fn(async () => []),
}));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, retryAfterSeconds: 0 })),
  checkRateLimitAsync: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })),
  effectiveIpLimit: vi.fn((_: string, max: number) => max),
  ensureRateLimitLoaded: vi.fn(async () => undefined),
  getClientIpFromHeaders: vi.fn(() => "127.0.0.1"),
}));
vi.mock("@/lib/db", () => ({
  getCollection: vi.fn(async () => ({ find: () => [], findOne: () => null, insert: () => {}, remove: () => {} })),
  saveDb: vi.fn(async () => {}),
}));

describe("mobile API auth guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/mobile/me rejects missing bearer token", async () => {
    const { GET } = await import("@/app/api/mobile/me/route");
    const res = await GET(new Request("http://localhost/api/mobile/me"));
    expect(res.status).toBe(401);
  });

  it("GET /api/mobile/rounds rejects missing bearer token", async () => {
    const { GET } = await import("@/app/api/mobile/rounds/route");
    const res = await GET(new Request("http://localhost/api/mobile/rounds"));
    expect(res.status).toBe(401);
  });

  it("GET /api/mobile/announcements rejects missing bearer token", async () => {
    const { GET } = await import("@/app/api/mobile/announcements/route");
    const res = await GET(new Request("http://localhost/api/mobile/announcements"));
    expect(res.status).toBe(401);
  });

  it("GET /api/mobile/tasks rejects missing bearer token", async () => {
    const { GET } = await import("@/app/api/mobile/tasks/route");
    const res = await GET(new Request("http://localhost/api/mobile/tasks"));
    expect(res.status).toBe(401);
  });

  it("GET /api/mobile/tokens rejects missing bearer token", async () => {
    const { GET } = await import("@/app/api/mobile/tokens/route");
    const res = await GET(new Request("http://localhost/api/mobile/tokens"));
    expect(res.status).toBe(401);
  });

  it("POST /api/mobile/auth/revoke rejects missing bearer token", async () => {
    const { POST } = await import("@/app/api/mobile/auth/revoke/route");
    const res = await POST(new Request("http://localhost/api/mobile/auth/revoke", { method: "POST", body: JSON.stringify({ tokenId: "x" }) }));
    expect(res.status).toBe(401);
  });
});
