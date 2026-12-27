/**
 * Interview round scheduling logic: slot capacity, fill-rate tracking, and
 * overlap detection. Pure/import-clean. Uses `evaluateRoundCapacity` from
 * `lib/roundPolicy.ts` (owned by the logic stream) for course/round caps.
 */

import { evaluateRoundCapacity, type RoundCapacityConfig } from "@/lib/roundPolicy";

export type InterviewSlot = {
  id: string;
  course: string;
  roundName: string;
  /** "DD/MM/YYYY HH:mm" local display string. */
  startDateTime: string;
  /** "DD/MM/YYYY HH:mm" local display string. */
  endDateTime: string;
  capacity: number;
  bookedCount: number;
  /** "archived" = soft-deleted (hidden from active lists, restorable). */
  status: "open" | "full" | "closed" | "archived";
};

export type ScheduleCapacityCheck =
  | { allowed: true }
  | { allowed: false; reason: "course_full" | "round_full" | "overlap" | "invalid_times" };

export type FillRate = {
  /** 0 to 1, clamped. */
  rate: number;
  /** "0%" .. "100%". */
  pct: string;
  /** "X / Y seats". */
  label: string;
  /** Seats still available, floored at 0. */
  remaining: number;
};

const DT_RE = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/;

/** Parses "DD/MM/YYYY HH:mm" into a Date, or null when invalid. */
export function parseSlotDateTime(value: string): Date | null {
  const m = String(value).trim().match(DT_RE);
  if (!m) return null;
  const [, day, month, year, hours, minutes] = m;
  const d = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
  if (!Number.isFinite(d.getTime())) return null;
  // Round-trip guard: reject dates that roll over (e.g. day 32).
  if (
    d.getDate() !== Number(day) ||
    d.getMonth() !== Number(month) - 1 ||
    d.getFullYear() !== Number(year) ||
    d.getHours() !== Number(hours) ||
    d.getMinutes() !== Number(minutes)
  ) {
    return null;
  }
  return d;
}

/** True when intervals [a.start, a.end) and [b.start, b.end) overlap. Touching
 *  boundaries (a.end === b.start) do NOT overlap. */
export function slotOverlaps(a: InterviewSlot, b: InterviewSlot): boolean {
  const aStart = parseSlotDateTime(a.startDateTime);
  const aEnd = parseSlotDateTime(a.endDateTime);
  const bStart = parseSlotDateTime(b.startDateTime);
  const bEnd = parseSlotDateTime(b.endDateTime);
  if (!aStart || !aEnd || !bStart || !bEnd) return false;
  return aStart < bEnd && bStart < aEnd;
}

export function evaluateSlotCapacity(input: {
  slot: InterviewSlot;
  config: RoundCapacityConfig;
  /** Current bookings for this slot's course across all slots (excl. this slot). */
  courseCount: number;
  /** Current bookings for this slot's round across all slots (excl. this slot). */
  roundCount: number;
  /** Other slots to check overlap against. */
  otherSlots: InterviewSlot[];
}): ScheduleCapacityCheck {
  const { slot, config, courseCount, roundCount, otherSlots } = input;

  if (!slot.startDateTime || !slot.endDateTime) {
    return { allowed: false, reason: "invalid_times" };
  }
  const start = parseSlotDateTime(slot.startDateTime);
  const end = parseSlotDateTime(slot.endDateTime);
  if (!start || !end || end <= start) {
    return { allowed: false, reason: "invalid_times" };
  }

  const overlap = otherSlots.some((s) => s.id !== slot.id && slotOverlaps(slot, s));
  if (overlap) {
    return { allowed: false, reason: "overlap" };
  }

  const cap = evaluateRoundCapacity({ courseCount, roundCount, config });
  if (!cap.allowed) {
    return { allowed: false, reason: cap.reason };
  }
  return { allowed: true };
}

export function computeFillRate(booked: number, capacity: number): FillRate {
  const safeCapacity = Number.isFinite(capacity) && capacity > 0 ? capacity : 0;
  const safeBooked = Number.isFinite(booked) ? Math.max(0, booked) : 0;
  const rate = safeCapacity > 0 ? Math.min(1, safeBooked / safeCapacity) : 0;
  const pct = `${Math.round(rate * 100)}%`;
  const remaining = safeCapacity > 0 ? Math.max(0, safeCapacity - safeBooked) : 0;
  return {
    rate,
    pct,
    label: `${Math.min(safeBooked, safeCapacity)} / ${safeCapacity} seats`,
    remaining,
  };
}

export function isSlotFull(slot: InterviewSlot): boolean {
  const capacity = Number.isFinite(slot.capacity) ? slot.capacity : 0;
  const booked = Number.isFinite(slot.bookedCount) ? slot.bookedCount : 0;
  return capacity > 0 && booked >= capacity;
}

export function remainingSeats(slot: InterviewSlot): number {
  const capacity = Number.isFinite(slot.capacity) ? slot.capacity : 0;
  const booked = Number.isFinite(slot.bookedCount) ? slot.bookedCount : 0;
  return capacity > 0 ? Math.max(0, capacity - booked) : 0;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatSlotLabel(slot: InterviewSlot): string {
  const start = parseSlotDateTime(slot.startDateTime);
  const end = parseSlotDateTime(slot.endDateTime);
  const timeRange = start && end
    ? `${pad(start.getDate())}/${pad(start.getMonth() + 1)}/${start.getFullYear()} ${pad(start.getHours())}:${pad(start.getMinutes())}–${pad(end.getHours())}:${pad(end.getMinutes())}`
    : `${slot.startDateTime}–${slot.endDateTime}`;
  const fill = computeFillRate(slot.bookedCount, slot.capacity);
  return `${slot.course} · ${slot.roundName} · ${timeRange} · ${fill.label} (${fill.pct})`;
}
