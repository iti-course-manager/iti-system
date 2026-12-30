import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDb } from "@/lib/db";
import {
  authenticateMobileToken,
  createMobileToken,
  revokeAllMobileTokensForUser,
} from "@/lib/mobileTokens";

describe("revokeAllMobileTokensForUser", () => {
  let dir = "";
  let prevDbPath: string | undefined;

  beforeEach(async () => {
    prevDbPath = process.env.DB_PATH;
    dir = mkdtempSync(join(tmpdir(), "iti-mtk-"));
    process.env.DB_PATH = join(dir, "iti.db.json");
    await closeDb(process.env.DB_PATH);
  });

  afterEach(async () => {
    if (process.env.DB_PATH) await closeDb(process.env.DB_PATH);
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  it("revokes every active token for target email while leaving other users active", async () => {
    const a1 = await createMobileToken({ email: "alice@iti.local", role: "instructor", label: "phone" });
    const a2 = await createMobileToken({ email: "alice@iti.local", role: "instructor", label: "tablet" });
    const b1 = await createMobileToken({ email: "bob@iti.local", role: "instructor", label: "phone" });

    const count = await revokeAllMobileTokensForUser("ALICE@ITI.LOCAL");
    expect(count).toBe(2);

    expect(await authenticateMobileToken(a1.token)).toBeNull();
    expect(await authenticateMobileToken(a2.token)).toBeNull();
    expect(await authenticateMobileToken(b1.token)).not.toBeNull();
  });
});
