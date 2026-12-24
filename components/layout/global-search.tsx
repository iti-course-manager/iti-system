"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Search, UserRound, X } from "lucide-react";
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
  const [expanded, setExpanded] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();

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
        if (!query.trim()) setExpanded(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [query]);

  const collapseIfEmpty = () => {
    if (!query.trim()) {
      setOpen(false);
      setExpanded(false);
    }
  };

  return (
    <div ref={boxRef} className="relative hidden md:block">
      <motion.div
        className="relative ml-auto"
        initial={false}
        animate={{ width: expanded ? 288 : 44 }}
        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
      >
        {!expanded ? (
          <button
            type="button"
            aria-label="Open search"
            onClick={() => {
              setExpanded(true);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] text-[var(--muted)] transition-colors hover:bg-white/[0.07] hover:text-[var(--text)]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              onFocus={() => results.length > 0 && setOpen(true)}
              onBlur={() => {
                // Delay so result clicks register.
                setTimeout(collapseIfEmpty, 120);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setOpen(false);
                  if (!query.trim()) {
                    setExpanded(false);
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }
              }}
              placeholder="Search students, rounds…"
              aria-label="Global search"
              className="field-dark w-full py-2 pl-9 pr-9 text-[13px] placeholder:text-[var(--muted)]"
            />
            {searching ? (
              <span className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--theme-accent)]" />
            ) : query ? (
              <button
                type="button"
                aria-label="Clear search"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setQuery("");
                  setResults([]);
                  setOpen(false);
                  inputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        )}
      </motion.div>

      <AnimatePresence>
        {expanded && open && results.length > 0 ? (
          <motion.ul
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            style={{ transformOrigin: "top right" }}
            className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)] shadow-2xl"
          >
            {results.map((r, i) => (
              <li key={`${r.kind}-${r.name}-${i}`}>
                <Link
                  href={r.href}
                  onClick={() => { setOpen(false); }}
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
          </motion.ul>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {expanded && open && query.trim().length >= 2 && !searching && results.length === 0 ? (
          <motion.p
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[var(--border-subtle)] bg-[var(--panel-solid)] px-3 py-2.5 text-[13px] text-[var(--muted)] shadow-2xl"
          >
            No matches.
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
