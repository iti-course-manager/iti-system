"use client";

import { useEffect, useState } from "react";

/**
 * Tracks the OS reduced-motion preference. Guards JS-driven motion
 * (count-ups, chart animations, springs) — CSS keyframes are neutralized
 * globally by the reduced-motion gate in globals.css.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- subscription init, not derived state
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}
