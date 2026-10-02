import type { GradeWeights } from "@/lib/grading";

// Client-safe finalized-round primitives. This module must stay free of
// server-only imports (googleapis, fs, react/cache) so client components can
// use the lookup helpers without dragging Node built-ins into the browser
// bundle. All sheet I/O lives in lib/finalizedRounds.ts.

export type FinalizedRound = {
  round: string;
  finalizedAt: string;
  finalizedBy: string;
  weights: GradeWeights | null;
  /** 1-indexed sheet row (header = 1); used for deletion on unfinalize. */
  rowNumber: number;
};

export function isRoundFinalized(rounds: FinalizedRound[], roundName: string): boolean {
  return rounds.some((r) => r.round === roundName);
}

export function finalizedInfoFor(
  rounds: FinalizedRound[],
  roundName: string,
): FinalizedRound | null {
  return rounds.find((r) => r.round === roundName) ?? null;
}
