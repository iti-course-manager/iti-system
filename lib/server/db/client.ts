import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForPg = globalThis as unknown as {
  __itiPg?: ReturnType<typeof postgres> | null;
  __itiDrizzle?: ReturnType<typeof drizzle<typeof schema>> | null;
};

export function getPostgresClient() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!globalForPg.__itiPg) {
    globalForPg.__itiPg = postgres(url, { max: 10, prepare: false });
  }
  return globalForPg.__itiPg;
}

export function getDrizzleDb() {
  const client = getPostgresClient();
  if (!client) return null;
  if (!globalForPg.__itiDrizzle) {
    globalForPg.__itiDrizzle = drizzle(client, { schema });
  }
  return globalForPg.__itiDrizzle;
}
