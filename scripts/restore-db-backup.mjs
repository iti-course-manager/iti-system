import fs from "node:fs/promises";
import path from "node:path";
import loki from "lokijs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/restore-db-backup.mjs <path-to-iti-db-backup.json>");
  process.exit(1);
}
const raw = JSON.parse(await fs.readFile(path.resolve(file), "utf8"));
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
