"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  deleteInterviewSlot,
  getInterviewSlots,
  setSlotBooked,
  upsertInterviewSlot,
} from "@/lib/interviewScheduleStore";
import { evaluateSlotCapacity, type InterviewSlot } from "@/lib/interviewSchedule";
import { revalidatePath } from "next/cache";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";

/** Default capacity config: course-level and round-level caps are disabled
 *  (0 = disabled). Per-slot `capacity` is the seat limit. */
const DEFAULT_CAPACITY_CONFIG = { courseCapacity: 0, roundCapacity: 0 };

async function requireAdmin(): Promise<{ ok: true; email: string } | { ok: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!session || !["admin", "system_admin"].includes(session.user.role)) {
    return { ok: false, error: "Unauthorized" };
  }
  return { ok: true, email: session.user.email || "" };
}

function sumBooked(slots: InterviewSlot[], course?: string, roundName?: string): number {
  return slots
    .filter((s) => (!course || s.course === course) && (!roundName || s.roundName === roundName))
    .reduce((total, s) => total + (Number(s.bookedCount) || 0), 0);
}

export async function saveInterviewSlotAction(input: {
  id?: string;
  course: string;
  roundName: string;
  startDateTime: string;
  endDateTime: string;
  capacity: number;
  status?: "open" | "full" | "closed";
}): Promise<{ success: boolean; slotId?: string; error?: string }> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const { course, roundName, startDateTime, endDateTime, capacity, status = "open", id } = input;

  if (!course.trim() || !roundName.trim()) {
    return { success: false, error: "Course and round name are required" };
  }
  const cap = Number(capacity);
  if (!Number.isFinite(cap) || cap < 1) {
    return { success: false, error: "Capacity must be at least 1" };
  }
  if (!startDateTime.trim() || !endDateTime.trim()) {
    return { success: false, error: "Start and end date/time are required" };
  }

  const slots = await getInterviewSlots();
  const existing = id ? slots.find((s) => s.id === id) : undefined;
  const bookedCount = existing ? existing.bookedCount : 0;
  if (existing && cap < existing.bookedCount) {
    return {
      success: false,
      error: `Capacity (${cap}) cannot be less than already booked (${existing.bookedCount})`,
    };
  }
  const otherSlots = slots.filter(
    (s) => s.id !== id && s.course === course && s.roundName === roundName,
  );
  const courseCount = sumBooked(slots.filter((s) => s.id !== id), course);
  const roundCount = sumBooked(slots.filter((s) => s.id !== id), undefined, roundName);

  const check = evaluateSlotCapacity({
    slot: { id: id || "", course, roundName, startDateTime, endDateTime, capacity: cap, bookedCount, status },
    config: DEFAULT_CAPACITY_CONFIG,
    courseCount,
    roundCount,
    otherSlots,
  });
  if (!check.allowed) {
    return { success: false, error: `Cannot create slot: ${check.reason}` };
  }

  const result = await upsertInterviewSlot({
    slot: { ...(id ? { id } : {}), course, roundName, startDateTime, endDateTime, capacity: cap, bookedCount, status },
    createdBy: gate.email,
  });
  if (!result.success) return { success: false, error: result.error };

  revalidatePath("/interviews/schedule");
  emitDashboardUpdate("allocate");
  await logActivity({
    actor: gate.email,
    action: "allocate",
    round: roundName,
    detail: `interview slot ${course} · ${roundName} · ${cap} seats`,
  });
  return { success: true, slotId: result.slotId };
}

export async function deleteInterviewSlotAction(slotId: string): Promise<{ success: boolean; error?: string }> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const result = await deleteInterviewSlot(slotId);
  if (!result.success) return { success: false, error: result.error };

  revalidatePath("/interviews/schedule");
  emitDashboardUpdate("allocate");
  await logActivity({ actor: gate.email, action: "allocate", round: "", detail: `deleted interview slot ${slotId}` });
  return { success: true };
}

export async function setSlotBookedAction(slotId: string, bookedCount: number): Promise<{ success: boolean; error?: string }> {
  const gate = await requireAdmin();
  if (!gate.ok) return { success: false, error: gate.error };

  const slots = await getInterviewSlots();
  const slot = slots.find((s) => s.id === slotId);
  if (!slot) return { success: false, error: "Slot not found" };

  const count = Number(bookedCount);
  if (!Number.isInteger(count) || count < 0) {
    return { success: false, error: "Booked count must be a non-negative integer" };
  }
  if (slot.status === "closed") {
    return { success: false, error: "Cannot change booked count on a closed slot" };
  }
  if (count > slot.capacity) {
    return { success: false, error: `Booked count exceeds slot capacity (${slot.capacity})` };
  }

  const result = await setSlotBooked(slotId, count);
  if (!result.success) return { success: false, error: result.error };

  try { await logActivity({ actor: gate.email, action: "system-change", round: slot.roundName || "", detail: `Updated interview slot booked count: ${slotId} -> ${count}` }); } catch {}
  revalidatePath("/interviews/schedule");
  return { success: true };
}
