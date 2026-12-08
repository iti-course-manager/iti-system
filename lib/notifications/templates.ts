/**
 * Template-based notification messages (WhatsApp/Email).
 * Pure/import-clean. Actual delivery is handled by server actions/providers.
 */

import type { Locale } from "@/lib/i18n";

export type NotificationChannel = "whatsapp" | "email";
export type NotificationKind =
  | "interview_date"
  | "acceptance"
  | "rejection"
  | "round_assignment";

export type NotificationData = {
  name?: string;
  course?: string;
  date?: string;
  round?: string;
  location?: string;
  notes?: string;
};

export type NotificationMessage = {
  subject: string;
  body: string;
};

function pick(locale: Locale, en: string, ar: string): string {
  return locale === "ar" ? ar : en;
}

export function buildNotificationMessage(input: {
  channel: NotificationChannel;
  kind: NotificationKind;
  locale: Locale;
  data: NotificationData;
}): NotificationMessage {
  const { kind, locale, data } = input;
  const name = data.name || (locale === "ar" ? "طالبنا" : "Applicant");
  const course = data.course || (locale === "ar" ? "الدورة" : "the course");
  const date = data.date || "";
  const round = data.round || "";

  switch (kind) {
    case "interview_date":
      return {
        subject: pick(locale, "Interview Appointment", "موعد المقابلة"),
        body: pick(
          locale,
          `Hello ${name}, your interview for ${course} is scheduled on ${date}${data.location ? ` at ${data.location}` : ""}. Please be on time.`,
          `مرحبًا ${name}، تم تحديد موعد مقابلتك لدورة ${course} يوم ${date}${data.location ? ` في ${data.location}` : ""}. يرجى الحضور في الموعد.`,
        ),
      };
    case "acceptance":
      return {
        subject: pick(locale, "Acceptance", "القبول"),
        body: pick(
          locale,
          `Congratulations ${name}! You have been accepted to ${course}.`,
          `مبروك ${name}! تم قبولك في دورة ${course}.`,
        ),
      };
    case "rejection":
      return {
        subject: pick(locale, "Application Update", "تحديث الطلب"),
        body: pick(
          locale,
          `Hello ${name}, thank you for applying to ${course}. Unfortunately, you were not selected this round.`,
          `مرحبًا ${name}، شكرًا لتقديمك على دورة ${course}. نأسف لعدم قبولك في هذه الجولة.`,
        ),
      };
    case "round_assignment":
      return {
        subject: pick(locale, "Round Assignment", "تعيين المجموعة"),
        body: pick(
          locale,
          `Hello ${name}, you have been assigned to round ${round}${course ? ` for ${course}` : ""}.`,
          `مرحبًا ${name}، تم تعيينك إلى مجموعة ${round}${course ? ` الخاصة بدورة ${course}` : ""}.`,
        ),
      };
  }
}
