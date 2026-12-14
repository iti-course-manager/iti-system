"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  signExamToken,
  verifyExamToken,
  resolveExamTokenSecret,
  createNonce,
} from "@/lib/examToken";
import {
  getExamAttempts,
  updateExamAttempt,
} from "@/lib/examAttemptStore";
import { getQuizDefinition, getQuizQuestions } from "@/lib/quizBankStore";
import { type QuizQuestion } from "@/lib/quizBank";
import { gradeExam, type SubmittedAnswer } from "@/lib/examGrading";
import { buildScreenChangesPayload } from "@/lib/screenChange";
import { revalidatePath } from "next/cache";
import { emitDashboardUpdate } from "@/lib/dashboardEvents";
import { logActivity } from "@/lib/activityLogStore";
import { startExamAttemptAction } from "../actions";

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
  if (!session || session.user.role !== "system_admin") {
    return { success: false, error: "Unauthorized" };
  }

  const secret = resolveExamTokenSecret();
  if (!secret) {
    return { success: false, error: "Exam token secret is not configured." };
  }

  const spreadsheetId = process.env.MAIN_SPREADSHEET_ID;
  if (!spreadsheetId) {
    return { success: false, error: "Missing MAIN_SPREADSHEET_ID" };
  }

  try {
    const quiz = await getQuizDefinition(input.quizId);
    if (!quiz) {
      return { success: false, error: "Quiz not found" };
    }
    if (quiz.status !== "active") {
      return { success: false, error: "Quiz is not active" };
    }

    const pool = await getQuizQuestions(input.course);
    const activeQuestions = pool.filter(
      (q) => q.courseId === input.course && q.active,
    );
    if (activeQuestions.length === 0) {
      return {
        success: false,
        error: "No active questions found for this course.",
      };
    }

    const result = await startExamAttemptAction({
      quizId: input.quizId,
      applicantName: input.applicantName,
      phone: input.phone,
      nationalId: input.nationalId,
      course: input.course,
      durationMinutes: input.durationMinutes,
      questions: activeQuestions.map((q) => ({
        questionId: q.questionId,
        text: q.text,
        options: q.options,
        correctOptionIndex: q.correctOptionIndex,
        points: q.points,
      })),
    });

    if (!result.success) {
      return { success: false, error: result.error };
    }

    const startedAt = Date.now();
    const deadlineAtMs = new Date(result.deadlineAt).getTime();
    const token = signExamToken(
      {
        v: 1,
        attemptId: result.attemptId,
        quizId: input.quizId,
        quizVersion: quiz.version,
        course: input.course,
        applicant: {
          name: input.applicantName,
          phone: input.phone,
          nationalId: input.nationalId,
        },
        startedAt,
        deadlineAt: deadlineAtMs,
        seed: result.seed,
        questionIds: result.questions.map((q) => q.questionId),
        nonce: createNonce(),
      },
      secret,
    );

    return {
      success: true,
      attemptId: result.attemptId,
      questions: activeQuestions.map((q) => ({
        questionId: q.questionId,
        text: q.text,
        type: q.type,
        options: q.options,
        points: q.points,
      })),
      token,
      seed: result.seed,
      deadlineAt: result.deadlineAt,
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
      verdict: "Approved" | "Rejected";
      needsReview: boolean;
    }
  | { success: false; error: string }
> {
  const session = await getServerSession(authOptions);
  if (!session || session.user.role !== "system_admin") {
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
    .map((id) => questionMap.get(id))
    .filter((q): q is QuizQuestion => Boolean(q));
  if (quizQuestions.length === 0) {
    return { success: false, error: "No gradeable questions found" };
  }

  const marksByQuestion: Record<string, number> = {};
  for (const q of quizQuestions) {
    marksByQuestion[q.questionId] = q.points;
  }

  const result = gradeExam({
    questions: quizQuestions,
    answers: input.answers as SubmittedAnswer[],
    marksByQuestion,
    passMark: quiz.passMark,
  });

  const screenChangesPayload = buildScreenChangesPayload(
    input.screenChanges ? JSON.parse(input.screenChanges) : [],
  );

  const updated = await updateExamAttempt(input.attemptId, {
    status: "submitted",
    submittedAt: new Date().toISOString(),
    score: result.score,
    maxScore: result.maxScore,
    passMark: quiz.passMark,
    passed: result.passed,
    answersJson: JSON.stringify(result.graded),
    screenChanges: JSON.stringify(screenChangesPayload),
  });

  if (!updated) {
    return { success: false, error: "Failed to record result" };
  }

  revalidatePath("/(dashboard)/interviews/exam");
  emitDashboardUpdate("allocate");
  await logActivity({
    actor: session.user.email || "",
    action: "interview-status",
    round: "",
    detail: `exam ${result.passed ? "passed" : "failed"} · score ${result.score}/${result.maxScore}`, // no PII
  });

  return {
    success: true,
    attemptId: input.attemptId,
    score: result.score,
    maxScore: result.maxScore,
    passMark: quiz.passMark,
    passed: result.passed,
    verdict: result.passed ? "Approved" : "Rejected",
    needsReview: result.needsReview,
  };
}
