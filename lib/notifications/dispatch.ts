/**
 * Notification delivery provider (P8).
 *
 * Sends WhatsApp/Email messages built from lib/notifications/templates.
 * Server-only: imports nodemailer (Node built-ins), so never import this
 * from a client component.
 *
 * WhatsApp delivery modes (env):
 * - WHATSAPP_PROVIDER=webhook (default when WHATSAPP_WEBHOOK_URL is set): POST JSON {to,body} to WHATSAPP_WEBHOOK_URL
 * - WHATSAPP_PROVIDER=meta: WhatsApp Cloud API (WHATSAPP_META_TOKEN, WHATSAPP_META_PHONE_ID)
 * - WHATSAPP_PROVIDER=twilio: Twilio WhatsApp (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM)
 * - WHATSAPP_PROVIDER=dry-run or unset without webhook: records/logs only (no external send)
 */

import { createTransport } from "nodemailer";
import {
  buildNotificationMessage,
  type NotificationChannel,
  type NotificationData,
  type NotificationKind,
} from "@/lib/notifications/templates";

export type NotificationDispatchInput = {
  channel: NotificationChannel;
  kind: NotificationKind;
  locale: "en" | "ar";
  /** Recipient: phone number for WhatsApp, email address for Email. */
  to: string;
  data: NotificationData;
};

export type NotificationDispatchResult = {
  success: boolean;
  messageId?: string;
  error?: string;
  dryRun?: boolean;
};

function emailTransport() {
  const user = process.env.SMTP_USER || process.env.SMTP_EMAIL;
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  const host = process.env.SMTP_HOST || (process.env.SMTP_EMAIL ? "smtp.gmail.com" : undefined);
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !user || !pass) return null;
  return createTransport({ host, port, secure: port === 465, auth: { user, pass } });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendEmail(
  to: string,
  subject: string,
  body: string,
): Promise<NotificationDispatchResult> {
  const transport = emailTransport();
  if (!transport) {
    return { success: false, error: "Email transport is not configured." };
  }
  try {
    const info = await transport.sendMail({
      from: process.env.SMTP_FROM || "ITI System <noreply@iti.local>",
      to,
      subject,
      text: body,
      html: escapeHtml(body).replace(/\n/g, "<br>"),
    });
    return { success: true, messageId: info.messageId ?? undefined };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to send email.",
    };
  }
}

function normalizeWhatsAppTo(to: string): string {
  return to.replace(/[^\d+]/g, "");
}

async function sendWhatsAppWebhook(to: string, body: string, webhookUrl: string): Promise<NotificationDispatchResult> {
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to: normalizeWhatsAppTo(to), body }),
  });
  if (!response.ok) return { success: false, error: `WhatsApp webhook returned ${response.status}.` };
  return { success: true, messageId: `wa-webhook-${Date.now()}` };
}

async function sendWhatsAppMeta(to: string, body: string): Promise<NotificationDispatchResult> {
  const token = process.env.WHATSAPP_META_TOKEN;
  const phoneId = process.env.WHATSAPP_META_PHONE_ID;
  if (!token || !phoneId) return { success: false, error: "WhatsApp Meta provider is not configured." };
  const response = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizeWhatsAppTo(to).replace(/^\+/, ""),
      type: "text",
      text: { body },
    }),
  });
  const data = (await response.json().catch(() => null)) as { messages?: Array<{ id?: string }>; error?: { message?: string } } | null;
  if (!response.ok) {
    return { success: false, error: data?.error?.message || `WhatsApp Meta API returned ${response.status}.` };
  }
  return { success: true, messageId: data?.messages?.[0]?.id || `wa-meta-${Date.now()}` };
}

async function sendWhatsAppTwilio(to: string, body: string): Promise<NotificationDispatchResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_WHATSAPP_FROM;
  if (!sid || !token || !from) return { success: false, error: "Twilio WhatsApp provider is not configured." };
  const form = new URLSearchParams();
  form.set("From", from.startsWith("whatsapp:") ? from : `whatsapp:${from}`);
  form.set("To", `whatsapp:${normalizeWhatsAppTo(to)}`);
  form.set("Body", body);
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });
  const data = (await response.json().catch(() => null)) as { sid?: string; message?: string } | null;
  if (!response.ok) return { success: false, error: data?.message || `Twilio returned ${response.status}.` };
  return { success: true, messageId: data?.sid || `wa-twilio-${Date.now()}` };
}

/**
 * WhatsApp delivery. Supports real providers via env config; falls back to
 * explicit dry-run when no provider is configured (so callers see the state).
 */
export async function sendWhatsApp(
  to: string,
  body: string,
): Promise<NotificationDispatchResult> {
  const provider = (process.env.WHATSAPP_PROVIDER || (process.env.WHATSAPP_WEBHOOK_URL ? "webhook" : "dry-run")).toLowerCase();
  try {
    if (provider === "dry-run" || provider === "none" || provider === "") {
      console.info(`[notifications] WhatsApp dry-run to=${normalizeWhatsAppTo(to)} body=${body.slice(0, 120)}`);
      return { success: true, messageId: `wa-dryrun-${crypto.randomUUID()}`, dryRun: true };
    }
    if (provider === "webhook") {
      const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
      if (!webhookUrl) return { success: false, error: "WHATSAPP_WEBHOOK_URL is not configured." };
      return await sendWhatsAppWebhook(to, body, webhookUrl);
    }
    if (provider === "meta") return await sendWhatsAppMeta(to, body);
    if (provider === "twilio") return await sendWhatsAppTwilio(to, body);
    return { success: false, error: `Unsupported WHATSAPP_PROVIDER: ${provider}` };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to send WhatsApp message.",
    };
  }
}

export async function sendNotification(
  input: NotificationDispatchInput,
): Promise<NotificationDispatchResult> {
  const { channel, to, data, kind, locale } = input;
  const message = buildNotificationMessage({ channel, kind, locale, data });
  let result: NotificationDispatchResult;
  try {
    result =
      channel === "whatsapp"
        ? await sendWhatsApp(to, message.body)
        : await sendEmail(to, message.subject, message.body);
  } catch (error: unknown) {
    result = {
      success: false,
      error: error instanceof Error ? error.message : "Failed to send notification.",
    };
  }
  // Delivery log (recipient redacted inside the store).
  try {
    const { recordNotificationLog } = await import("@/lib/notificationLogStore");
    await recordNotificationLog({
      channel,
      kind,
      to,
      status: !result.success ? "failed" : result.dryRun ? "dry_run" : "sent",
      messageId: result.messageId,
      error: result.error,
    });
  } catch {}
  return result;
}
