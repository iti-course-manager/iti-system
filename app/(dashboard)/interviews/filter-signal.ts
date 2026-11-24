import type { InterviewAssignment } from "@/lib/interviewAssignments";

/**
 * Click-to-apply filter signal between the sibling client components on the
 * interviews page.
 *
 * AssignmentManager (assignment cards) and RoundAllocator (Rule Builder
 * filters) are siblings under a server page, so they share no React state.
 * Clicking a card dispatches this window event with the assignment's
 * dimensions; the allocator listens and loads them into its filter state
 * (which then persists via its existing sessionStorage effect). Values
 * mirror Rule Builder state: "All" means unrestricted.
 */
export type AssignmentFilterPayload = {
  course: string;
  startDate: string;
  endDate: string;
  /** Empty = All. */
  universities: string[];
  faculties: string[];
  /** Assignment the filters came from — used for feedback copy. */
  label: string;
};

export const APPLY_ASSIGNMENT_FILTERS_EVENT = "iti:apply-assignment-filters";

export function assignmentToFilterPayload(a: InterviewAssignment): AssignmentFilterPayload {
  return {
    course: a.course,
    startDate: a.startDate,
    endDate: a.endDate,
    universities: [...a.universities],
    faculties: [...a.faculties],
    label: `${a.course} (${a.startDate} – ${a.endDate})`,
  };
}

export function dispatchAssignmentFilters(payload: AssignmentFilterPayload): void {
  window.dispatchEvent(
    new CustomEvent<AssignmentFilterPayload>(APPLY_ASSIGNMENT_FILTERS_EVENT, {
      detail: payload,
    }),
  );
}
