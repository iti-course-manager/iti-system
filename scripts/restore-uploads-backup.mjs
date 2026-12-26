import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const zip = process.argv[2];
if (!zip) {
  console.error("Usage: node scripts/restore-uploads-backup.mjs <path-to-iti-uploads-backup.zip>");
  process.exit(1);
}
const zipPath = path.resolve(zip);
const outDir = path.resolve("uploads");
await fs.mkdir(outDir, { recursive: true });

try {
  // Windows PowerShell Expand-Archive
  await execFileAsync("powershell", ["-NoProfile", "-Command", `Expand-Archive -Path '${zipPath}' -DestinationPath '${outDir}' -Force`], { windowsHide: true, timeout: 120000 });
} catch {
  await execFileAsync("tar", ["-xf", zipPath, "-C", outDir], { windowsHide: true, timeout: 120000 });
}
console.log("Uploads restore complete:", outDir);
