"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Search, UserRound } from "lucide-react";
import type { SearchResult } from "@/app/api/search/route";

/**
 * Header-wide applicant/round search. Debounced lookup against the
 * role-scoped /api/search endpoint (staff only ever match their own
 * rounds; phones only reach admin sessions).
 */
export function GlobalSearch() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const searchingQuery = query.trim();
  const isActive = searchingQuery.length >= 2;

  useEffect(() => {
    if (!isActive) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchingQuery)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok || cancelled) return;
        const body = (await res.json()) as { results?: SearchResult[] };
        if (cancelled) return;
        setResults(body.results ?? []);
        setOpen(true);
      } catch {
        // Aborted or offline — keep state untouched.
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchingQuery, isActive]);

  const handleQueryChange = (value: string) => {
    const prevTrimmed = query.trim();
    const nextTrimmed = value.trim();
    setQuery(value);
    // Event handler (not an effect): own all synchronous state transitions.
    if (nextTrimmed.length < 2) {
      setResults([]);
      setSearching(false);
      setOpen(false);
    } else if (nextTrimmed !== prevTrimmed) {
      setSearching(true);
    }
  };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={boxRef} className="relative hidden w-56 md:block lg:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
      <input
        value={query}
        onChange={(e) => handleQueryChange(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Search students, rounds…"
        aria-label="Global search"
        className="field-dark w-full py-2 pl-9 pr-8 text-[13px] placeholder:text-[var(--muted)]"
      />
      {searching ? (
        <span className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--theme-accent)]" />
      ) : null}
      {open && results.length > 0 ? (
        <ul className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)] shadow-2xl">
          {results.map((r, i) => (
            <li key={`${r.kind}-${r.name}-${i}`}>
              <Link
                href={r.href}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2.5 transition-colors hover:bg-itiAccent/10"
              >
                <UserRound className="h-4 w-4 shrink-0 text-[var(--theme-accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-[var(--text)]">
                    {r.name}
                  </span>
                  <span className="block truncate text-xs text-[var(--muted)]">{r.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {open && query.trim().length >= 2 && !searching && results.length === 0 ? (
        <p className="absolute left-0 right-0 top-full z-50 mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)] px-3 py-2.5 text-[13px] text-[var(--muted)] shadow-2xl">
          No matches.
        </p>
      ) : null}
    </div>
  );
}
