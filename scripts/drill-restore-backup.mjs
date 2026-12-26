import fs from "node:fs/promises";
import path from "node:path";
import { createDecipheriv, createHash } from "node:crypto";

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
  console.error("Usage: node scripts/drill-restore-backup.mjs <path-to-iti-db-backup.json>");
  process.exit(1);
}
const raw = decryptIfNeeded(await fs.readFile(path.resolve(file), "utf8"));
const collections = raw.collections;
if (!collections || typeof collections !== "object" || Array.isArray(collections)) {
  throw new Error("Invalid backup: missing collections object");
}
const names = Object.keys(collections);
let total = 0;
for (const name of names) {
  const rows = collections[name];
  if (!Array.isArray(rows)) throw new Error("Invalid backup collection: " + name);
  total += rows.length;
  console.log(`${name}: ${rows.length}`);
}
console.log(`BACKUP DRILL OK — collections=${names.length} rows=${total} exportedAt=${raw.exportedAt || "unknown"}`);
