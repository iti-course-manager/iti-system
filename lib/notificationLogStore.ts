/**
 * Notification delivery log (server-only). Records every dispatch attempt
 * with the recipient REDACTED (never raw phone/email). DB-primary.
 */

import { randomUUID } from "node:crypto";
import { getCollection, saveDb } from "@/lib/db";
import { deleteDocument, listDocuments, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";
import type { NotificationChannel, NotificationKind } from "@/lib/notifications/templates";

export type NotificationLogEntry = {
  id: string;
  channel: NotificationChannel;
  kind: NotificationKind;
  /** Redacted recipient (masked phone/email) — never the raw address. */
  recipientMasked: string;
  status: "sent" | "failed" | "dry_run";
  messageId?: string;
  error?: string;
  actor?: string;
  at: string;
};

const MAX_LOGS_KEPT = 1000;

/** Mask a recipient for logging: emails keep first char + domain; phones keep last 2 digits. */
export function maskRecipient(raw: string): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (value.includes("@")) {
    const [local, domain] = value.split("@");
    const head = local ? local.slice(0, 1) : "";
    return `${head}***@${domain || ""}`.slice(0, 120);
  }
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 2) return `***${digits.slice(-2)}`;
  return "***";
}

export async function recordNotificationLog(input: {
  channel: NotificationChannel;
  kind: NotificationKind;
  to: string;
  status: NotificationLogEntry["status"];
  messageId?: string;
  error?: string;
  actor?: string;
}): Promise<void> {
  try {
    const entry: NotificationLogEntry = {
      id: `nlog-${randomUUID()}`,
      channel: input.channel,
      kind: input.kind,
      recipientMasked: maskRecipient(input.to),
      status: input.status,
      ...(input.messageId ? { messageId: String(input.messageId).slice(0, 120) } : {}),
      ...(input.error ? { error: String(input.error).slice(0, 300) } : {}),
      ...(input.actor ? { actor: String(input.actor).slice(0, 120) } : {}),
      at: new Date().toISOString(),
    };

    if (pgDocumentsEnabled()) {
      await upsertDocument("notification_logs", entry.id, entry as unknown as Record<string, unknown>);
      const all = await listDocuments("notification_logs");
      if (all.length > MAX_LOGS_KEPT) {
        const sorted = [...all].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
        for (const old of sorted.slice(0, all.length - MAX_LOGS_KEPT)) {
          const id = String(old.id || "");
          if (id) await deleteDocument("notification_logs", id);
        }
      }
      return;
    }

    const col = await getCollection("notification_logs");
    col.insert(entry as unknown as Record<string, unknown>);
    // Bound growth: prune oldest beyond cap.
    const all = col.find() as Array<Record<string, unknown>>;
    if (all.length > MAX_LOGS_KEPT) {
      const sorted = [...all].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
      for (const old of sorted.slice(0, all.length - MAX_LOGS_KEPT)) {
        col.remove(old);
      }
    }
    await saveDb();
  } catch (e) {
    console.error("notification log failed:", e);
  }
}

export async function listNotificationLogs(limit = 100): Promise<NotificationLogEntry[]> {
  try {
    const docs = pgDocumentsEnabled()
      ? await listDocuments("notification_logs")
      : ((await getCollection("notification_logs")).find() as Record<string, unknown>[]);
    return docs
      .map((d) => ({
        id: String(d.id || ""),
        channel: String(d.channel || "") as NotificationChannel,
        kind: String(d.kind || "") as NotificationKind,
        recipientMasked: String(d.recipientMasked || ""),
        status: String(d.status || "failed") as NotificationLogEntry["status"],
        messageId: d.messageId ? String(d.messageId) : undefined,
        error: d.error ? String(d.error) : undefined,
        actor: d.actor ? String(d.actor) : undefined,
        at: String(d.at || ""),
      }))
      .filter((e) => e.id)
      .sort((a, b) => (b.at || "").localeCompare(a.at || ""))
      .slice(0, Math.max(1, Math.min(limit, 500)));
  } catch {
    return [];
  }
}
