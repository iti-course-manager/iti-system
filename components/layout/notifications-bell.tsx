"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import type { NotificationFeedItem } from "@/lib/notificationFeed";
import { notificationKindLabel } from "@/lib/notificationFeed";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/(dashboard)/notifications/actions";

export function NotificationsBell() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationFeedItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [isPending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const prevPathRef = useRef<string>(pathname);

  async function load() {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: NotificationFeedItem[]; unread?: number };
      setItems(data.items || []);
      setUnread(Number(data.unread || 0));
    } catch {}
  }

  useEffect(() => {
    const init = setTimeout(() => { void load(); }, 0);
    const t = setInterval(() => { void load(); }, 45000);
    const onFocus = () => { void load(); };
    window.addEventListener("focus", onFocus);
    return () => { clearTimeout(init); clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, []);

  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;
    if (prev !== pathname && prev.startsWith("/notifications")) {
      const t = setTimeout(() => { void load(); }, 0);
      return () => clearTimeout(t);
    }
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { const next = !open; setOpen(next); if (next) void load(); }}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] text-[var(--muted)] transition-colors hover:bg-white/[0.07] hover:text-[var(--text)]"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-itiAccent px-1 py-0.5 text-[10px] font-bold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" aria-label="Notifications" className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel)] shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5">
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">Notifications</p>
              <p className="text-[11px] text-[var(--muted)]">{unread} unread</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending || unread === 0}
                onClick={() => startTransition(async () => { await markAllNotificationsReadAction(); await load(); router.refresh(); })}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--text)] disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Read all
              </button>
            </div>
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">No notifications.</p>
            ) : items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    if (!n.isRead) {
                      setItems((prev) => prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item)));
                      setUnread((prev) => Math.max(0, prev - 1));
                      startTransition(async () => { await markNotificationReadAction(n.id); });
                    }
                    router.push(n.href || "/notifications");
                  }}
                  className={`block w-full border-b border-[var(--border-subtle)] px-3 py-3 text-left transition-colors hover:bg-white/[0.04] last:border-b-0 ${n.isRead ? "" : "bg-itiAccent/[0.05]"}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--text)] line-clamp-1">{n.title}</p>
                    {!n.isRead && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-itiAccent" />}
                  </div>
                  {n.body && <p className="mt-1 text-[11px] text-[var(--muted)] line-clamp-2">{n.body}</p>}
                  <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[var(--muted)]">
                    <span>{notificationKindLabel(n.kind)}</span>
                    <span>•</span>
                    <span suppressHydrationWarning>{n.createdAt ? `${new Date(n.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}</span>
                  </div>
                </button>
            ))}
          </div>
          <div className="border-t border-[var(--border-subtle)] p-2">
            <Link href="/notifications" onClick={() => setOpen(false)} className="flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs text-[var(--muted)] hover:bg-white/[0.04] hover:text-[var(--text)]">
              <ExternalLink className="h-3.5 w-3.5" /> Open notifications page
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
