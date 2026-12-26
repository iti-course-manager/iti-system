import fs from "node:fs/promises";
import path from "node:path";
import { createDecipheriv, createHash } from "node:crypto";
import loki from "lokijs";

function decryptIfNeeded(rawText) {
  const parsed = JSON.parse(rawText.replace(/^\uFEFF/, ""));
  if (parsed?.format !== "iti-db-backup-encrypted-v1") return parsed;
  const keyRaw = (process.env.DB_BACKUP_ENCRYPTION_KEY || "").trim();
  if (!keyRaw) throw new Error("Backup is encrypted; set DB_BACKUP_ENCRYPTION_KEY.");
  const key = createHash("sha256").update(keyRaw, "utf8").digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parsed.iv, "base64"));
  decipher.setAuthTag(Buffer.from(parsed.tag, "base64"));
  const plain = Buffer.concat([decipher.update(Buffer.from(parsed.data, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(plain);
}

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/restore-db-backup.mjs <path-to-iti-db-backup.json>");
  process.exit(1);
}
const raw = decryptIfNeeded(await fs.readFile(path.resolve(file), "utf8"));
const collections = raw.collections || {};
const dbPath = path.resolve("data/iti-db.json");
await fs.mkdir(path.dirname(dbPath), { recursive: true });
const db = new loki(dbPath);
await new Promise((resolve) => {
  db.loadDatabase({}, () => {
    for (const [name, rows] of Object.entries(collections)) {
      let col = db.getCollection(name);
      if (!col) col = db.addCollection(name);
      col.clear();
      for (const row of rows) col.insert(row);
      console.log(`restored ${name}: ${rows.length}`);
    }
    db.saveDatabase(() => resolve());
  });
});
console.log("DB restore complete:", dbPath);
