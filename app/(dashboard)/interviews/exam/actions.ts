"use server";

import { randomUUID } from "node:crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  signExamToken,
  verifyExamToken,
  resolveExamTokenSecret,
  createNonce,
} from "@/lib/examToken";
import {
  appendExamAttempt,
  getExamAttempts,
  updateExamAttempt,
} from "@/lib/examAttemptStore";
import { getQuizDefinition, getQuizQuestions } from "@/lib/quizBankStore";
import { getCourseQuiz } from "@/lib/courseQuizStore";
import {
  computeQuestionMarks,
  selectQuestions,
  type QuizQuestion,
} from "@/lib/quizBank";
import { gradeExam, type SubmittedAnswer } from "@/lib/examGrading";
import { randomizeExamQuestions, shuffleAnswers } from "@/lib/examRandomization";
import { saveExamRuntime, getExamRuntime } from "@/lib/examRuntimeStore";
import { buildScreenChangesPayload, type ScreenChangeRecord } from "@/lib/screenChange";
import { revalidatePath } from "next/cache";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { canAppealExamAttempt } from "@/lib/examAttempts";
import {
  DEFAULT_APPEAL_POLICY,
  appealAttemptPatch,
  validateAppealOutcome,
  type AppealOutcome,
} from "@/lib/appeal";
import {
  createExamAppeal,
  decideExamAppeal,
  getExamAppeal,
  listAppealsForAttempt,
} from "@/lib/examAppealStore";
import { hasPermission } from "@/lib/permissions";
import { instructorCanAccessCourse } from "@/lib/courseProfile";
import { getInterviewAssignments } from "@/lib/interviewAssignments";
import { normalizeCourseName } from "@/lib/normalizeCourse";

/**
 * Starts a new exam attempt for an applicant. Loads the active course
 * questions server-side, randomizes them via `startExamAttemptAction`, signs a
 * stateless exam token (pinned to this attempt's quiz/seed/deadline), and
 * returns the attempt seed + client-safe question set + token. system_admin
 * only.
 */
export async function startExamForApplicantAction(input: {
  applicantName: string;
  phone: string;
  nationalId: string;
  course: string;
  quizId: string;
  durationMinutes: number;
}): Promise<
  | {
      success: true;
      attemptId: string;
      /** Client-safe questions (correct answers stripped). */
      questions: Array<{
        questionId: string;
        text: string;
        type: string;
        options: string[];
        blanksCount?: number;
        points: number;
      }>;
      /** Signed exam token the client must present on submit. */
      token: string;
      seed: string;
      deadlineAt: string;
      kioskUrl: string;
    }
  | { success: false; error: string }
> {
  const session = await getServerSession(authOptions);
  if (!session || !["admin", "system_admin"].includes(session.user.role)) {
    return { success: false, error: "Unauthorized" };
  }

  const secret = resolveExamTokenSecret();
  if (!secret) {
    return { success: false, error: "Exam token secret is not configured." };
  }

  try {
    const quiz = await getQuizDefinition(input.quizId);
    if (!quiz) {
      return { success: false, error: "Quiz not found" };
    }
    if (quiz.status !== "active") {
      return { success: false, error: "Quiz is not active" };
    }

    const courseTrimmed = input.course.trim();
    const courseLower = courseTrimmed.toLowerCase();
    const [allPool, binding] = await Promise.all([
      getQuizQuestions(),
      getCourseQuiz(courseTrimmed).catch(() => null),
    ]);
    const matchedCourse =
      allPool.find((q) => q.courseId.trim().toLowerCase() === courseLower)?.courseId ??
      courseTrimmed;
    const pool = allPool.filter(
      (q) => q.courseId.trim().toLowerCase() === courseLower,
    );
    const matchingBinding = binding && binding.active && binding.quizId === input.quizId ? binding : null;
    const pinnedIds =
      matchingBinding && matchingBinding.questionIds.length > 0
        ? new Set(matchingBinding.questionIds)
        : null;
    const activeQuestions = pool.filter(
      (q) => q.active && (!pinnedIds || pinnedIds.has(q.questionId)),
    );
    if (activeQuestions.length === 0) {
      return {
        success: false,
        error: "No active questions found for this course.",
      };
    }

    // Use course-binding overrides when present, otherwise quiz defaults (clamped 1..240 min).
    const effectiveDuration = matchingBinding?.durationOverride ?? quiz.durationMinutes;
    const effectivePassMark = matchingBinding?.passMarkOverride ?? quiz.passMark;
    const durationMinutes = Math.min(240, Math.max(1, Number(effectiveDuration) || 30));
    const seed = randomUUID();
    const attemptId = `att-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
    const startedAtMs = Date.now();
    const deadlineAtMs = startedAtMs + durationMinutes * 60 * 1000;
    const startedAt = new Date(startedAtMs).toISOString();
    const deadlineAt = new Date(deadlineAtMs).toISOString();

    const effectiveCategories =
      matchingBinding?.categoryWeights?.length
        ? matchingBinding.categoryWeights
        : quiz.categories;
    let selectedQuestions: QuizQuestion[];
    if (pinnedIds) {
      selectedQuestions = activeQuestions;
    } else if (effectiveCategories.length > 0) {
      const drawn = selectQuestions(activeQuestions, effectiveCategories, seed).selected;
      selectedQuestions = drawn.length > 0 ? drawn : activeQuestions;
    } else {
      selectedQuestions = activeQuestions;
    }

    const computedMarks = computeQuestionMarks(
      selectedQuestions,
      effectiveCategories,
      quiz.totalMarks,
    );
    const useScaledMarks = computedMarks.total > 0;
    const pointsFor = (q: QuizQuestion) =>
      useScaledMarks && computedMarks.marksByQuestion[q.questionId] !== undefined
        ? computedMarks.marksByQuestion[q.questionId]
        : q.points;

    const shouldRandomize = quiz.randomize !== false;
    const preparedQuestions = selectedQuestions.map((q) => ({
      questionId: q.questionId,
      text: q.text,
      type: q.type,
      points: pointsFor(q),
      blanksCount: q.blanks.length,
      options: q.options.map((text, idx) => ({ text, isCorrect: idx === q.correctOptionIndex })),
      correctOptionIndex: q.correctOptionIndex,
    }));
    const randomized = shouldRandomize
      ? randomizeExamQuestions(preparedQuestions, seed)
      : preparedQuestions;
    const maxScore = Math.round(
      selectedQuestions.reduce((s, q) => s + pointsFor(q), 0) * 100,
    ) / 100;

    const saved = await appendExamAttempt({
      attemptId,
      quizId: input.quizId,
      version: quiz.version,
      course: matchedCourse,
      applicantName: input.applicantName,
      phone: input.phone,
      nationalId: input.nationalId,
      mode: "auto",
      status: "in_progress",
      startedAt,
      deadlineAt,
      submittedAt: "",
      score: 0,
      maxScore,
      passMark: effectivePassMark,
      passed: false,
      gradedBy: "",
      gradedAt: "",
      notes: "",
      answersJson: "[]",
      screenChanges: "",
    });

    if (!saved.created) {
      return { success: false, error: "Exam attempt already exists." };
    }

    const runtime = {
      attemptId,
      quizId: input.quizId,
      quizVersion: quiz.version,
      course: matchedCourse,
      applicant: {
        name: input.applicantName,
        phone: input.phone,
        nationalId: input.nationalId,
      },
      startedAt: startedAtMs,
      deadlineAt: deadlineAtMs,
      seed,
      questionIds: randomized.map((q) => q.questionId),
      randomize: shouldRandomize,
      nonce: createNonce(),
    };
    await saveExamRuntime(runtime);
    // Opaque v2 token: no PII/question IDs in URL token.
    const token = signExamToken(
      { v: 2, attemptId, deadlineAt: deadlineAtMs, nonce: runtime.nonce },
      secret,
    );

    const kioskUrl = `/exam-kiosk?attempt=${encodeURIComponent(attemptId)}&token=${encodeURIComponent(token)}`;

    try {
      await logActivity({
        actor: session.user.email || "",
        action: "system-change",
        round: "",
        detail: `Started exam attempt (${attemptId}) for quiz ${input.quizId} / ${matchedCourse}`,
      });
    } catch {}

    return {
      success: true,
      attemptId,
      questions: randomized.map((rq) => ({
        questionId: rq.questionId,
        text: rq.text,
        type: rq.type,
        options: rq.options.map((o) => o.text),
        blanksCount: rq.blanksCount,
        points: rq.points,
      })),
      token,
      seed,
      deadlineAt,
      kioskUrl,
    };
  } catch (error: unknown) {
    console.error("Failed to start exam attempt:", error);
    return { success: false, error: "Failed to start exam attempt" };
  }
}

/**
 * Submits a completed exam attempt: verifies the signed exam token (replay
 * guard + expiry enforced server-side), re-hydrates the pinned question set
 * server-side (correct answers never reach the client), grades deterministically,
 * and persists score/status/answers/screenChanges via `updateExamAttempt`.
 * system_admin only — the kiosk is a staff-authenticated surface with no
 * public URL.
 */
export async function submitExamAttemptAction(input: {
  attemptId: string;
  token: string;
  answers: Array<{
    questionId: string;
    chosenIndex?: number | null;
    values?: (string | null)[] | null;
    text?: string | null;
  }>;
  screenChanges: string;
}): Promise<
  | {
      success: true;
      attemptId: string;
      score: number;
      maxScore: number;
      passMark: number;
      passed: boolean;
      verdict: "Approved" | "Rejected" | "Pending Review";
      needsReview: boolean;
    }
  | { success: false; error: string }
> {
  const secret = resolveExamTokenSecret();
  if (!secret) {
    return { success: false, error: "Exam token secret is not configured." };
  }

  if (typeof input.screenChanges === "string" && input.screenChanges.length > 50_000) {
    return { success: false, error: "Screen change payload too large." };
  }
  if (!Array.isArray(input.answers) || input.answers.length > 500) {
    return { success: false, error: "Invalid answers payload." };
  }
  const sanitizedAnswers = input.answers.map((a) => ({
    questionId: String(a.questionId || ""),
    chosenIndex: typeof a.chosenIndex === "number" ? a.chosenIndex : null,
    values: Array.isArray(a.values)
      ? a.values.slice(0, 50).map((v) => (typeof v === "string" ? v.slice(0, 2_000) : v))
      : null,
    text: typeof a.text === "string" ? a.text.slice(0, 20_000) : null,
  }));

  // 1. Verify the signed token (replay guard + expiry enforced server-side).
  const tokenResult = verifyExamToken(input.token, secret);
  if (!tokenResult.valid) {
    return {
      success: false,
      error: `Invalid exam token: ${tokenResult.reason}`,
    };
  }
  const { payload } = tokenResult;
  if (payload.attemptId !== input.attemptId) {
    return { success: false, error: "Token does not match this attempt." };
  }

  // v2 opaque token carries no PII/question data; load server-side runtime.
  const runtime = payload.v === 2 ? await getExamRuntime(payload.attemptId) : null;
  if (payload.v === 2 && !runtime) {
    return { success: false, error: "Exam runtime not found. Please ask staff to restart the exam." };
  }
  if (payload.v === 2 && runtime && runtime.nonce && payload.nonce !== runtime.nonce) {
    return { success: false, error: "Exam token nonce mismatch. Please ask staff to restart the exam." };
  }
  const examSeed = payload.v === 1 ? payload.seed : runtime!.seed;
  const examQuestionIds = payload.v === 1 ? payload.questionIds : runtime!.questionIds;
  const examRandomize = payload.v === 1 ? payload.randomize : runtime!.randomize;

  const session = await getServerSession(authOptions).catch(() => null);

  const globalForExamSubmit = globalThis as unknown as {
    itiInFlightExamSubmissions?: Set<string>;
  };
  if (!globalForExamSubmit.itiInFlightExamSubmissions) {
    globalForExamSubmit.itiInFlightExamSubmissions = new Set();
  }
  const inFlight = globalForExamSubmit.itiInFlightExamSubmissions;
  if (inFlight.has(input.attemptId)) {
    return { success: false, error: "Submission already in progress" };
  }
  inFlight.add(input.attemptId);

  try {
  // 2. Load the stored attempt; reject duplicates / missing.
  const attempts = await getExamAttempts();
  const found = attempts.find((a) => a.attemptId === input.attemptId);
  if (!found) {
    return { success: false, error: "Attempt not found" };
  }
  if (found.status !== "in_progress") {
    return { success: false, error: "Attempt already submitted" };
  }

  // 3. Re-hydrate the pinned question set (server-only: correct answers stay here).
  const quiz = await getQuizDefinition(found.quizId);
  if (!quiz) {
    return { success: false, error: "Quiz not found" };
  }
  const [pool, binding] = await Promise.all([
    getQuizQuestions(found.course),
    getCourseQuiz(found.course).catch(() => null),
  ]);
  const questionMap = new Map(pool.map((q) => [q.questionId, q]));
  const shouldRandomize = examRandomize ?? quiz.randomize !== false;
  const quizQuestions = examQuestionIds
    .map((id, qi) => {
      const base = questionMap.get(id);
      if (!base) return null;
      if (!shouldRandomize) return base;
      const shuffled = shuffleAnswers(base.options, base.correctOptionIndex, `${examSeed}:a:${id}:${qi}`);
      return {
        ...base,
        options: shuffled.options,
        correctOptionIndex: shuffled.correctOptionIndex,
      };
    })
    .filter((q): q is QuizQuestion => Boolean(q));
  if (quizQuestions.length === 0) {
    return { success: false, error: "No gradeable questions found" };
  }

  const matchingBinding =
    binding && binding.active && binding.quizId === found.quizId ? binding : null;
  const effectiveCategories =
    matchingBinding?.categoryWeights?.length
      ? matchingBinding.categoryWeights
      : quiz.categories;
  const computedMarks = computeQuestionMarks(quizQuestions, effectiveCategories, quiz.totalMarks);
  const useScaledMarks = computedMarks.total > 0;

  const marksByQuestion: Record<string, number> = {};
  for (const q of quizQuestions) {
    marksByQuestion[q.questionId] =
      useScaledMarks && computedMarks.marksByQuestion[q.questionId] !== undefined
        ? computedMarks.marksByQuestion[q.questionId]
        : q.points;
  }

  const effectivePassMark =
    Number.isFinite(found.passMark) && found.passMark >= 0 ? found.passMark : quiz.passMark;

  const result = gradeExam({
    questions: quizQuestions,
    answers: sanitizedAnswers as SubmittedAnswer[],
    marksByQuestion,
    passMark: effectivePassMark,
  });

  let rawEvents: ScreenChangeRecord[] = [];
  if (input.screenChanges) {
    try {
      const parsed = JSON.parse(input.screenChanges) as unknown;
      if (Array.isArray(parsed)) {
        rawEvents = parsed as ScreenChangeRecord[];
      } else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { events?: unknown }).events)) {
        rawEvents = (parsed as { events: ScreenChangeRecord[] }).events;
      }
    } catch {
      rawEvents = [];
    }
  }
  const screenChangesPayload = buildScreenChangesPayload(rawEvents);

  // Preserve submitted answer text/values alongside grading results so
  // essay/practical "Pending Review" attempts can be manually graded by staff.
  const submittedByQ = new Map(sanitizedAnswers.map((a) => [a.questionId, a]));
  const storedAnswers = result.graded.map((g) => {
    const raw = submittedByQ.get(g.questionId);
    return {
      ...g,
      ...(raw?.chosenIndex !== undefined ? { chosenIndex: raw.chosenIndex } : {}),
      ...(raw?.values !== undefined ? { values: raw.values } : {}),
      ...(raw?.text !== undefined ? { text: raw.text } : {}),
    };
  });

  const now = new Date().toISOString();
  const updated = await updateExamAttempt(input.attemptId, {
    status: result.needsReview ? "submitted" : "graded",
    submittedAt: now,
    ...(!result.needsReview ? { gradedBy: "system", gradedAt: now } : {}),
    score: result.score,
    maxScore: result.maxScore,
    passMark: effectivePassMark,
    passed: result.passed,
    answersJson: JSON.stringify(storedAnswers),
    screenChanges: JSON.stringify(screenChangesPayload),
  });

  if (!updated) {
    return { success: false, error: "Failed to record result" };
  }

  const verdict: "Approved" | "Rejected" | "Pending Review" = result.needsReview
    ? "Pending Review"
    : result.passed
      ? "Approved"
      : "Rejected";

  revalidatePath("/interviews/exam");
  emitDashboardUpdate("allocate");
  await logActivity({
    actor: session?.user?.email || "kiosk",
    action: "interview-status",
    round: "",
    detail: `exam ${result.needsReview ? "pending-review" : result.passed ? "passed" : "failed"} · score ${result.score}/${result.maxScore}`, // no PII
  });

  return {
    success: true,
    attemptId: input.attemptId,
    score: result.score,
    maxScore: result.maxScore,
    passMark: effectivePassMark,
    passed: result.passed,
    verdict,
    needsReview: result.needsReview,
  };
  } finally {
    inFlight.delete(input.attemptId);
  }
}

/**
 * File an exam appeal on behalf of an applicant (staff-recorded; the student
 * portal is not involved). Admin/system_admin/instructor. Eligibility is
 * checked with the shared appeal policy (lib/appeal.ts) before creating.
 */
export async function fileExamAppealAction(input: {
  attemptId: string;
  reason: string;
  note?: string;
}): Promise<{ success: true; appealId: string } | { success: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (!session || !["admin", "system_admin", "instructor"].includes(session.user.role)) {
    return { success: false, error: "Unauthorized" };
  }
  const attemptId = String(input.attemptId || "").trim();
  const reason = String(input.reason || "").trim().toLowerCase();
  if (!attemptId) return { success: false, error: "Attempt is required." };
  if (!DEFAULT_APPEAL_POLICY.allowedReasons.includes(reason)) {
    return { success: false, error: "Choose a valid appeal reason." };
  }
  try {
    const attempts = await getExamAttempts();
    const attempt = attempts.find((a) => a.attemptId === attemptId);
    if (!attempt) return { success: false, error: "Attempt not found." };
    if (session.user.role === "instructor") {
      const email = String(session.user.email || "").toLowerCase().trim();
      const assignments = await getInterviewAssignments();
      const assignmentCourses = assignments
        .filter((a) => a.instructors.includes(email))
        .map((a) => ({ raw: a.course, normalized: normalizeCourseName(a.course) ?? undefined }));
      const canAccess = instructorCanAccessCourse(
        attempt.course,
        session.user.assignedRounds ?? [],
        assignmentCourses,
        (r) => normalizeCourseName(r) ?? undefined,
      );
      if (!canAccess) {
        return { success: false, error: "Unauthorized" };
      }
    }
    const previous = await listAppealsForAttempt(attemptId);
    if (previous.some((a) => a.status === "pending")) {
      return { success: false, error: "An appeal is already pending for this attempt." };
    }
    const eligibility = canAppealExamAttempt({
      attempt,
      previousAppeals: previous.length,
    });
    if (!eligibility.allowed) {
      return { success: false, error: `Not appealable: ${eligibility.reason || "ineligible"}.` };
    }
    const appeal = await createExamAppeal({
      attemptId,
      course: attempt.course,
      reason,
      note: input.note,
      filedBy: session.user.email || "",
    });
    revalidatePath("/interviews/exam");
    await logActivity({
      actor: session.user.email || "",
      action: "appeal-filed",
      round: "",
      detail: `Exam appeal filed (${reason}) for attempt ${attemptId}`,
      objectType: "exam_appeal",
      objectId: appeal.id,
      metadata: { attemptId, course: attempt.course, reason },
    });
    return { success: true, appealId: appeal.id };
  } catch (error) {
    console.error("Failed to file exam appeal:", error);
    return { success: false, error: "Failed to file appeal." };
  }
}

/**
 * Decide a pending appeal on the spot. The reviewer picks the outcome:
 * reject (attempt unchanged), void, retake (notes recorded; a fresh attempt
 * can be launched), or grade_override (score replaced + pass recomputed).
 * Admin/system_admin only.
 */
export async function decideExamAppealAction(input: {
  appealId: string;
  outcome: AppealOutcome | string;
  overrideScore?: number;
  decisionNote?: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  const session = await getServerSession(authOptions);
  if (
    !session ||
    !(
      ["admin", "system_admin"].includes(session.user.role) ||
      hasPermission(session.user, "decide_appeals")
    )
  ) {
    return { success: false, error: "Unauthorized" };
  }
  const appealId = String(input.appealId || "").trim();
  if (!appealId) return { success: false, error: "Appeal is required." };
  try {
    const appeal = await getExamAppeal(appealId);
    if (!appeal) return { success: false, error: "Appeal not found." };
    if (appeal.status !== "pending") return { success: false, error: "Appeal already decided." };
    const attempts = await getExamAttempts();
    const attempt = attempts.find((a) => a.attemptId === appeal.attemptId);
    if (!attempt) return { success: false, error: "Attempt not found." };

    const check = validateAppealOutcome({ outcome: input.outcome, overrideScore: input.overrideScore, attempt });
    if (!check.valid) return { success: false, error: check.error };

    const actor = session.user.email || "";
    const nowIso = new Date().toISOString();
    const patch = appealAttemptPatch(attempt, check.outcome, check.overrideScore, actor, nowIso);
    if (Object.keys(patch).length > 0) {
      const updated = await updateExamAttempt(attempt.attemptId, patch);
      if (!updated) return { success: false, error: "Failed to update attempt." };
    }
    const decided = await decideExamAppeal(appeal.id, {
      status: check.outcome === "reject" ? "rejected" : "approved",
      outcome: check.outcome,
      overrideScore: check.overrideScore,
      decidedBy: actor,
      decisionNote: input.decisionNote,
    });
    if (!decided) return { success: false, error: "Failed to record decision." };

    revalidatePath("/interviews/exam");
    emitDashboardUpdate("allocate");
    await logActivity({
      actor,
      action: "appeal-decided",
      round: "",
      detail: `Exam appeal ${check.outcome}${check.overrideScore !== undefined ? ` (${check.overrideScore}/${attempt.maxScore})` : ""} for attempt ${attempt.attemptId}`,
      objectType: "exam_appeal",
      objectId: appeal.id,
      metadata: { attemptId: attempt.attemptId, course: attempt.course, outcome: check.outcome },
    });
    return { success: true };
  } catch (error) {
    console.error("Failed to decide exam appeal:", error);
    return { success: false, error: "Failed to decide appeal." };
  }
}
