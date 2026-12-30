import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

const globalForS3 = globalThis as unknown as { __itiS3?: S3Client | null };

function s3Enabled(): boolean {
  return (process.env.STORAGE_BACKEND || "local").toLowerCase() === "s3" && Boolean(process.env.S3_BUCKET);
}

function getS3(): S3Client | null {
  if (!s3Enabled()) return null;
  if (globalForS3.__itiS3) return globalForS3.__itiS3;
  globalForS3.__itiS3 = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: String(process.env.S3_FORCE_PATH_STYLE || "true") === "true",
    credentials: process.env.S3_ACCESS_KEY_ID
      ? {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
        }
      : undefined,
  });
  return globalForS3.__itiS3;
}

function bucket(): string {
  return process.env.S3_BUCKET || "iti-uploads";
}

function localPath(key: string): string {
  // key like "avatars/<token>"
  const safe = key.replace(/\\/g, "/").replace(/^\/+/, "");
  return path.join(process.cwd(), "uploads", ...safe.split("/"));
}

async function bodyToBuffer(body: unknown): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  if (Buffer.isBuffer(body)) return body;
  if (body instanceof Uint8Array) return Buffer.from(body);
  const maybe = body as {
    transformToByteArray?: () => Promise<Uint8Array>;
    on?: (event: string, cb: (...args: unknown[]) => void) => unknown;
  };
  if (typeof maybe.transformToByteArray === "function") {
    return Buffer.from(await maybe.transformToByteArray());
  }
  if (typeof maybe.on === "function") {
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      maybe.on?.("data", (c: unknown) => chunks.push(Buffer.from(c as Uint8Array)));
      maybe.on?.("end", () => resolve());
      maybe.on?.("error", (err: unknown) => reject(err));
    });
    return Buffer.concat(chunks);
  }
  return Buffer.alloc(0);
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const s3 = getS3();
  if (s3) {
    await s3.send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
    return;
  }
  const full = localPath(key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, body);
}

export async function getObject(key: string): Promise<Buffer | null> {
  const s3 = getS3();
  if (s3) {
    try {
      const res = await s3.send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
      return await bodyToBuffer(res.Body);
    } catch {
      return null;
    }
  }
  try {
    return await readFile(localPath(key));
  } catch {
    return null;
  }
}

export async function deleteObject(key: string): Promise<void> {
  const s3 = getS3();
  if (s3) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
    } catch {
      /* best effort */
    }
    return;
  }
  try {
    await unlink(localPath(key));
  } catch {
    /* already gone */
  }
}
