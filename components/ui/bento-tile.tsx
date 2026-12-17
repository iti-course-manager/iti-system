import type { ReactNode } from "react";
import { MotionCard } from "@/components/ui/motion-card";

type BentoTone = "crimson" | "alert" | "ghost";

const TONE_BG: Record<BentoTone, string> = {
  crimson: "mesh-crimson",
  alert: "mesh-alert",
  ghost: "mesh-ghost",
};

/**
 * Server-safe bento tile: mesh + grain + conic hover ring over the
 * client MotionCard engine. Takes only children, so pages can nest
 * client components (charts) inside without boundary violations.
 */
export function BentoTile({
  children,
  index = 0,
  tone = "ghost",
  className = "",
}: {
  children: ReactNode;
  index?: number;
  tone?: BentoTone;
  className?: string;
}) {
  return (
    <MotionCard
      index={index}
      className={`glass-panel hud-ring hud-brackets noise-overlay group h-full overflow-hidden ${TONE_BG[tone]} ${className}`}
    >
      {children}
    </MotionCard>
  );
}
