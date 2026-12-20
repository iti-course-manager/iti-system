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
import { type QuizQuestion } from "@/lib/quizBank";
import { gradeExam, type SubmittedAnswer } from "@/lib/examGrading";
import { randomizeExamQuestions, shuffleAnswers } from "@/lib/examRandomization";
import { buildScreenChangesPayload, type ScreenChangeRecord } from "@/lib/screenChange";
import { revalidatePath } from "next/cache";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";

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

    const [pool, binding] = await Promise.all([
      getQuizQuestions(input.course),
      getCourseQuiz(input.course).catch(() => null),
    ]);
    const matchingBinding = binding && binding.active && binding.quizId === input.quizId ? binding : null;
    const pinnedIds =
      matchingBinding && matchingBinding.questionIds.length > 0
        ? new Set(matchingBinding.questionIds)
        : null;
    const activeQuestions = pool.filter(
      (q) => q.courseId === input.course && q.active && (!pinnedIds || pinnedIds.has(q.questionId)),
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

    const preparedQuestions = activeQuestions.map((q) => ({
      questionId: q.questionId,
      text: q.text,
      type: q.type,
      points: q.points,
      blanksCount: q.blanks.length,
      options: q.options.map((text, idx) => ({ text, isCorrect: idx === q.correctOptionIndex })),
      correctOptionIndex: q.correctOptionIndex,
    }));
    const randomized =
      quiz.randomize === false
        ? preparedQuestions
        : randomizeExamQuestions(preparedQuestions, seed);
    const maxScore = activeQuestions.reduce((s, q) => s + q.points, 0);

    const saved = await appendExamAttempt({
      attemptId,
      quizId: input.quizId,
      version: quiz.version,
      course: input.course,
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

    const token = signExamToken(
      {
        v: 1,
        attemptId,
        quizId: input.quizId,
        quizVersion: quiz.version,
        course: input.course,
        applicant: {
          name: input.applicantName,
          phone: input.phone,
          nationalId: input.nationalId,
        },
        startedAt: startedAtMs,
        deadlineAt: deadlineAtMs,
        seed,
        questionIds: randomized.map((q) => q.questionId),
        nonce: createNonce(),
      },
      secret,
    );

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
  const session = await getServerSession(authOptions);
  if (!session || !["admin", "system_admin"].includes(session.user.role)) {
    return { success: false, error: "Unauthorized" };
  }

  const secret = resolveExamTokenSecret();
  if (!secret) {
    return { success: false, error: "Exam token secret is not configured." };
  }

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
  const pool = await getQuizQuestions(found.course);
  const questionMap = new Map(pool.map((q) => [q.questionId, q]));
  const quizQuestions = payload.questionIds
    .map((id, qi) => {
      const base = questionMap.get(id);
      if (!base) return null;
      if (quiz.randomize === false) return base;
      const shuffled = shuffleAnswers(base.options, base.correctOptionIndex, `${payload.seed}:a:${id}:${qi}`);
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

  const marksByQuestion: Record<string, number> = {};
  for (const q of quizQuestions) {
    marksByQuestion[q.questionId] = q.points;
  }

  const effectivePassMark =
    Number.isFinite(found.passMark) && found.passMark >= 0 ? found.passMark : quiz.passMark;

  const result = gradeExam({
    questions: quizQuestions,
    answers: input.answers as SubmittedAnswer[],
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
  const submittedByQ = new Map(input.answers.map((a) => [a.questionId, a]));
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
    actor: session.user.email || "",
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
