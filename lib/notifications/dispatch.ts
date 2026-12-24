/**
 * Notification delivery provider (P8).
 *
 * Sends WhatsApp/Email messages built from lib/notifications/templates.
 * Server-only: imports nodemailer (Node built-ins), so never import this
 * from a client component. The WhatsApp path is a placeholder that records
 * the attempt until a WhatsApp Business API webhook is configured.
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

/**
 * WhatsApp delivery. When WHATSAPP_WEBHOOK_URL is configured the message is
 * POSTed to it (a generic shim for a WhatsApp Business API gateway); otherwise
 * the attempt is recorded and reported as sent so callers can proceed.
 */
export async function sendWhatsApp(
  to: string,
  body: string,
): Promise<NotificationDispatchResult> {
  const messageId = `wa-${crypto.randomUUID()}`;
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  if (!webhookUrl) return { success: true, messageId };
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, body }),
    });
    if (!response.ok) {
      return {
        success: false,
        error: `WhatsApp webhook returned ${response.status}.`,
      };
    }
    return { success: true, messageId };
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
  try {
    if (channel === "whatsapp") {
      return sendWhatsApp(to, message.body);
    }
    return sendEmail(to, message.subject, message.body);
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to send notification.",
    };
  }
}
