"use client";

import { useEffect, useState } from "react";
import { animate } from "framer-motion";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

function parseNumeric(value: string | number): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const cleaned = value.replace(/[^0-9.\-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Eased count-up for dashboard stats. Renders the raw value untouched when
 * it isn't numeric (e.g. "Live", course names) or when the OS requests
 * reduced motion — pure presentational layer, no data logic.
 */
export function CountUp({
  value,
  duration = 0.9,
}: {
  value: string | number;
  duration?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const [display, setDisplay] = useState<string>(String(value));

  useEffect(() => {
    const target = parseNumeric(value);
    if (target === null || reduced) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional reset on input/motion change
      setDisplay(String(value));
      return;
    }
    const decimals = Number.isInteger(target)
      ? 0
      : Math.min((String(target).split(".")[1] ?? "").length, 2);
    const controls = animate(0, target, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) =>
        setDisplay(decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals)),
    });
    return () => controls.stop();
  }, [value, duration, reduced]);

  return <>{display}</>;
}
