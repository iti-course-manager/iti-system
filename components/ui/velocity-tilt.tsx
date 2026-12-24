"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useRef, type ReactNode } from "react";

/**
 * Velocity tilt: pitches the card slightly based on pointer movement velocity, then springs flat.
 * Subtle (clamped) to preserve readability.
 */
export function VelocityTilt({
  children,
  className = "",
  maxDeg = 4,
}: {
  children: ReactNode;
  className?: string;
  maxDeg?: number;
}) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 220, damping: 20, mass: 0.35 });
  const sry = useSpring(ry, { stiffness: 220, damping: 20, mass: 0.35 });
  const last = useRef<{ x: number; y: number; t: number } | null>(null);

  if (reduceMotion) return <div className={className}>{children}</div>;

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ rotateX: srx, rotateY: sry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        const now = performance.now();
        const prev = last.current;
        last.current = { x: e.clientX, y: e.clientY, t: now };
        if (!prev) return;
        const dt = Math.max(now - prev.t, 16);
        const vx = (e.clientX - prev.x) / dt; // px/ms
        const vy = (e.clientY - prev.y) / dt;
        const clamp = (v: number) => Math.max(-maxDeg, Math.min(maxDeg, v));
        // Move right => tilt around Y positive; move down => tilt around X negative.
        ry.set(clamp(vx * 10));
        rx.set(clamp(-vy * 10));
      }}
      onPointerLeave={() => {
        last.current = null;
        rx.set(0);
        ry.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}
