"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { CornerDownLeft, Search, Terminal, X } from "lucide-react";
import { navGroupsForRole } from "@/components/layout/sidebar";
import { lockBodyScroll } from "@/lib/scrollLock";
import type { UserRole } from "@/lib/types";

type CommandItem = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  onSelect: () => void;
};

export function CommandPalette({ role }: { role: UserRole }) {
  const router = useRouter();
  const { data: session, status } = useSession();
  const rawPermissions = (session?.user as { permissions?: unknown } | undefined)?.permissions;
  const permissionsKnown = status === "authenticated" && Array.isArray(rawPermissions);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(() => {
    const permissions = new Set<string>(
      Array.isArray(rawPermissions) ? (rawPermissions as string[]) : [],
    );
    const groups = navGroupsForRole(role);
    const navItems: CommandItem[] = [];
    for (const group of groups) {
      for (const link of group.items) {
        if (link.systemAdminOnly && role !== "system_admin") continue;
        if (link.permission && role !== "system_admin" && permissionsKnown && !permissions.has(link.permission)) {
          continue;
        }
        navItems.push({
          id: `nav:${link.href}`,
          label: link.label,
          group: group.label,
          hint: link.href,
          onSelect: () => {
            setOpen(false);
            router.push(link.href);
          },
        });
      }
    }
    return navItems;
  }, [role, router, rawPermissions, permissionsKnown]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q)),
    );
  }, [items, query]);

  const activeIdx = filtered.length === 0 ? 0 : Math.min(selectedIndex, filtered.length - 1);

  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        // Don't open over an active modal dialog.
        const openDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
        if (openDialog && openDialog.getAttribute("aria-label") !== "Command palette") {
          return;
        }
        e.preventDefault();
        setOpen((prev) => {
          if (!prev) {
            prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setQuery("");
            setSelectedIndex(0);
          }
          return !prev;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const releaseScroll = lockBodyScroll();
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const onDocKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
        const last = dialogs[dialogs.length - 1];
        if (last && last.getAttribute("aria-label") !== "Command palette") return;
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onDocKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onDocKey);
      releaseScroll();
      prevFocusRef.current?.focus?.();
      prevFocusRef.current = null;
    };
  }, [open]);

  const onInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter" && filtered[activeIdx]) {
      e.preventDefault();
      filtered[activeIdx].onSelect();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setQuery("");
          setSelectedIndex(0);
          setOpen(true);
        }}
        title="Open Command Palette (Ctrl+K)"
        className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-3 font-mono text-xs text-[var(--muted)] transition-all hover:border-[var(--telemetry)]/50 hover:text-[var(--text)]"
      >
        <Terminal className="h-3.5 w-3.5 text-[var(--telemetry)]" aria-hidden="true" />
        <span className="hidden xl:inline">Command</span>
        <kbd className="rounded border border-[var(--border-subtle)] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text)]">
          Ctrl K
        </kbd>
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-md"
              onClick={() => setOpen(false)}
              role="dialog"
              aria-modal="true"
              aria-label="Command palette"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="glass-panel hud-brackets w-full max-w-xl overflow-hidden shadow-2xl animate-pop"
              >
                <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
                  <Search className="h-4 w-4 shrink-0 text-[var(--telemetry)]" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedIndex(0);
                    }}
                    onKeyDown={onInputKeyDown}
                    aria-label="Filter commands and navigation routes"
                    placeholder="Jump to module, operations, student directory, reports…"
                    className="w-full bg-transparent text-sm text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
                  />
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close command palette"
                    className="rounded-lg p-1 text-[var(--muted)] hover:bg-white/[0.06] hover:text-[var(--text)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="max-h-[55vh] overflow-y-auto p-2">
                  {filtered.length === 0 ? (
                    <p className="py-8 text-center font-mono text-xs text-[var(--muted)]">
                      No matching commands or routes.
                    </p>
                  ) : (
                    filtered.map((item, idx) => {
                      const active = idx === activeIdx;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={item.onSelect}
                          className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            active
                              ? "bg-itiAccent/15 text-[var(--text)] ring-1 ring-inset ring-itiAccent/30"
                              : "text-[var(--muted)] hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                active ? "bg-[var(--theme-accent)]" : "bg-[var(--muted)]/40"
                              }`}
                            />
                            <span className="truncate text-sm font-medium text-[var(--text)]">
                              {item.label}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--muted)]">
                              {item.group}
                            </span>
                            {active && <CornerDownLeft className="h-3.5 w-3.5 text-[var(--theme-accent)]" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--panel-solid)]/80 px-4 py-2 font-mono text-[10px] text-[var(--muted)]">
                  <span>↑↓ Navigate · Enter Open · Esc Close</span>
                  <span className="text-[var(--telemetry)]">ITI CMD // READY</span>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
