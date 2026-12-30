"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Megaphone, MessageCircle, ClipboardList, BookOpen, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { NotificationFeedItem, NotificationKind, NotificationPrefs } from "@/lib/notificationFeed";
import { NOTIFICATION_KINDS, notificationKindLabel } from "@/lib/notificationFeed";
import { markAllNotificationsReadAction, markNotificationReadAction, saveNotificationPrefsAction } from "./actions";

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function iconFor(kind: NotificationFeedItem["kind"]) {
  switch (kind) {
    case "announcement": return Megaphone;
    case "chat_message": return MessageCircle;
    case "task_assigned": return ClipboardList;
    case "course_assigned": return BookOpen;
    default: return Bell;
  }
}

export default function NotificationsClient({ initialItems, initialPrefs }: { initialItems: NotificationFeedItem[]; initialPrefs: NotificationPrefs }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [muted, setMuted] = useState<NotificationKind[]>(initialPrefs.mutedKinds || []);
  const unread = initialItems.filter((n) => !n.isRead).length;

  function toggleKind(kind: NotificationKind) {
    const next = muted.includes(kind) ? muted.filter((k) => k !== kind) : [...muted, kind];
    setMuted(next);
    startTransition(async () => { await saveNotificationPrefsAction(next); router.refresh(); });
  }

  return (
    <div className="space-y-6 animate-pop">
      <div className="glass-panel hud-brackets p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--telemetry)]">Communication</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--text)]">Notifications</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">Assigned tasks/courses, messages, and announcements.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-[var(--border-subtle)] bg-white/[0.03] px-3 py-1.5 text-xs text-[var(--muted)]">{unread} unread</span>
          <Button
            type="button"
            variant="outline"
            disabled={isPending || unread === 0}
            onClick={() => startTransition(async () => { await markAllNotificationsReadAction(); router.refresh(); })}
          >
            <CheckCheck className="h-4 w-4" /> Mark all read
          </Button>
        </div>
      </div>

      <div className="glass-panel p-4">
        <div className="flex items-center gap-2 mb-3">
          <Settings2 className="h-4 w-4 text-[var(--muted)]" />
          <h2 className="text-sm font-semibold text-[var(--text)]">Notification controls</h2>
          <span className="text-[11px] text-[var(--muted)]">(muted kinds won’t create new notifications)</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {NOTIFICATION_KINDS.map((kind) => {
            const isMuted = muted.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                disabled={isPending}
                onClick={() => toggleKind(kind)}
                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${isMuted ? "border-amber-500/30 bg-amber-500/10 text-amber-300" : "border-[var(--border-subtle)] bg-white/[0.03] text-[var(--text)] hover:bg-white/[0.06]"}`}
              >
                {isMuted ? "Muted: " : "On: "}{notificationKindLabel(kind)}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-[var(--muted)]">Retention: keeps latest 200 notifications per user and auto-prunes items older than 30 days.</p>
      </div>

      <div className="glass-panel p-3 sm:p-4">
        {initialItems.length === 0 ? (
          <div className="py-14 text-center">
            <Bell className="mx-auto h-8 w-8 text-[var(--muted)]/40" />
            <p className="mt-3 text-sm text-[var(--muted)]">No notifications yet.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {initialItems.map((n) => {
              const Icon = iconFor(n.kind);
              return (
                <div key={n.id} className={`flex items-start gap-3 rounded-xl border px-3 py-3 transition-colors ${n.isRead ? "border-[var(--border-subtle)] bg-white/[0.015]" : "border-itiAccent/25 bg-itiAccent/[0.06]"}`}>
                  <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.isRead ? "bg-white/[0.04] text-[var(--muted)]" : "bg-itiAccent/15 text-[var(--theme-accent)]"}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[var(--text)]">{n.title}</p>
                      <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] text-[var(--muted)]">{notificationKindLabel(n.kind)}</span>
                      {!n.isRead && <span className="h-2 w-2 rounded-full bg-itiAccent" />}
                    </div>
                    {n.body && <p className="mt-1 text-sm text-[var(--muted)] line-clamp-2">{n.body}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted)]">
                      <span>{formatUtcTimestamp(n.createdAt)}</span>
                      {n.href && <Link href={n.href} onClick={() => { if (!n.isRead) void markNotificationReadAction(n.id); }} className="text-[var(--theme-accent)] hover:underline">Open</Link>}
                      {!n.isRead && (
                        <button type="button" className="hover:text-[var(--text)]" onClick={() => startTransition(async () => { await markNotificationReadAction(n.id); router.refresh(); })}>Mark read</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
