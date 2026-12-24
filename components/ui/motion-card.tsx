"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import { useRef, type ReactNode } from "react";

export function MotionCard({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 220, damping: 22, mass: 0.35 });
  const sry = useSpring(ry, { stiffness: 220, damping: 22, mass: 0.35 });
  const last = useRef<{ x: number; y: number; t: number } | null>(null);
  const maxDeg = 2.5;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 * index, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduceMotion ? undefined : { y: -3 }}
      style={reduceMotion ? undefined : { rotateX: srx, rotateY: sry, transformPerspective: 900 }}
      onPointerMove={
        reduceMotion
          ? undefined
          : (e) => {
              const now = performance.now();
              const prev = last.current;
              last.current = { x: e.clientX, y: e.clientY, t: now };
              if (!prev) return;
              const dt = Math.max(now - prev.t, 16);
              const vx = (e.clientX - prev.x) / dt;
              const vy = (e.clientY - prev.y) / dt;
              const clamp = (v: number) => Math.max(-maxDeg, Math.min(maxDeg, v));
              ry.set(clamp(vx * 8));
              rx.set(clamp(-vy * 8));
            }
      }
      onPointerLeave={
        reduceMotion
          ? undefined
          : () => {
              last.current = null;
              rx.set(0);
              ry.set(0);
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}
