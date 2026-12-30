export const DATA_BACKEND = (process.env.DATA_BACKEND || "lokijs").toLowerCase();

export function postgresEnabled(): boolean {
  return DATA_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

export function redisConfigured(): boolean {
  return Boolean(process.env.REDIS_URL);
}

export function storageBackend(): "local" | "s3" {
  return (process.env.STORAGE_BACKEND || "local").toLowerCase() === "s3" ? "s3" : "local";
}
