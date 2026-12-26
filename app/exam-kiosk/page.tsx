import { ShieldAlert, Clock } from "lucide-react";
import { verifyExamToken, resolveExamTokenSecret } from "@/lib/examToken";
import { getExamAttempts } from "@/lib/examAttemptStore";
import { getExamRuntime } from "@/lib/examRuntimeStore";
import { getQuizDefinition, getQuizQuestions } from "@/lib/quizBankStore";
import { getCourseQuiz } from "@/lib/courseQuizStore";
import { computeQuestionMarks, type QuizQuestion } from "@/lib/quizBank";
import { shuffleAnswers } from "@/lib/examRandomization";
import { ExamKiosk } from "@/app/(dashboard)/interviews/exam/exam-kiosk";

export const dynamic = "force-dynamic";

function KioskErrorCard({
  title,
  message,
  icon = "alert",
}: {
  title: string;
  message: string;
  icon?: "alert" | "clock";
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6 bg-[var(--background)] text-[var(--text)]">
      <div className="glass-panel hud-ring noise-overlay max-w-md w-full p-6 text-center space-y-3">
        <div className="mx-auto h-14 w-14 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-400 flex items-center justify-center">
          {icon === "clock" ? <Clock className="h-7 w-7" /> : <ShieldAlert className="h-7 w-7" />}
        </div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-[var(--muted)]">{message}</p>
      </div>
    </main>
  );
}

export default async function PublicExamKioskPage({
  searchParams,
}: {
  searchParams: Promise<{ attempt?: string; token?: string }>;
}) {
  const { attempt, token } = await searchParams;
  if (!attempt || !token) {
    return (
      <KioskErrorCard
        title="Invalid exam link"
        message="This exam link is missing required parameters. Please ask a proctor for a valid link."
      />
    );
  }

  const secret = resolveExamTokenSecret();
  if (!secret) {
    return (
      <KioskErrorCard
        title="Exam kiosk unavailable"
        message="Exam token verification is not configured on this server."
      />
    );
  }

  const verified = verifyExamToken(token, secret);
  if (!verified.valid) {
    return (
      <KioskErrorCard
        title={verified.reason === "expired" ? "Exam time expired" : "Invalid exam token"}
        message={
          verified.reason === "expired"
            ? "The deadline for this exam attempt has passed."
            : "This exam link is invalid or has been tampered with."
        }
        icon={verified.reason === "expired" ? "clock" : "alert"}
      />
    );
  }

  const { payload } = verified;
  if (payload.attemptId !== attempt) {
    return (
      <KioskErrorCard
        title="Mismatched exam link"
        message="The exam token does not match this attempt."
      />
    );
  }

  const runtime = payload.v === 2 ? await getExamRuntime(payload.attemptId) : null;
  if (payload.v === 2 && !runtime) {
    return (
      <KioskErrorCard
        title="Exam session unavailable"
        message="This exam session could not be loaded. Please ask staff to restart the exam."
      />
    );
  }

  const attempts = await getExamAttempts();
  const found = attempts.find((a) => a.attemptId === payload.attemptId);
  if (!found) {
    return (
      <KioskErrorCard
        title="Attempt not found"
        message="This exam attempt could not be found."
      />
    );
  }
  if (found.status !== "in_progress") {
    return (
      <KioskErrorCard
        title="Exam already submitted"
        message="This exam attempt has already been submitted and cannot be reopened."
      />
    );
  }

  const quizId = payload.v === 1 ? payload.quizId : runtime!.quizId;
  const course = payload.v === 1 ? payload.course : runtime!.course;
  const questionIds = payload.v === 1 ? payload.questionIds : runtime!.questionIds;
  const seed = payload.v === 1 ? payload.seed : runtime!.seed;
  const randomize = payload.v === 1 ? payload.randomize : runtime!.randomize;
  const deadlineAt = new Date(payload.deadlineAt).toISOString();

  const quiz = await getQuizDefinition(quizId);
  if (!quiz) {
    return (
      <KioskErrorCard
        title="Quiz unavailable"
        message="The quiz definition for this attempt could not be loaded."
      />
    );
  }

  const [pool, binding] = await Promise.all([
    getQuizQuestions(course),
    getCourseQuiz(course).catch(() => null),
  ]);
  const questionMap = new Map(pool.map((q) => [q.questionId, q]));
  const orderedQuestions = questionIds
    .map((id) => questionMap.get(id))
    .filter((q): q is QuizQuestion => Boolean(q));

  if (orderedQuestions.length === 0) {
    return (
      <KioskErrorCard
        title="No questions available"
        message="No questions could be loaded for this exam attempt."
      />
    );
  }

  const matchingBinding =
    binding && binding.active && binding.quizId === quizId ? binding : null;
  const effectiveCategories =
    matchingBinding?.categoryWeights?.length
      ? matchingBinding.categoryWeights
      : quiz.categories;
  const computed = computeQuestionMarks(orderedQuestions, effectiveCategories, quiz.totalMarks);
  const useScaled = computed.total > 0;

  const shouldRandomize = randomize ?? quiz.randomize !== false;
  const displayQuestions = orderedQuestions.map((base, qi) => {
    const options = shouldRandomize
      ? shuffleAnswers(base.options, base.correctOptionIndex, `${seed}:a:${base.questionId}:${qi}`).options
      : base.options;
    const points =
      useScaled && computed.marksByQuestion[base.questionId] !== undefined
        ? computed.marksByQuestion[base.questionId]
        : base.points;
    return {
      questionId: base.questionId,
      text: base.text,
      type: base.type,
      options,
      blanksCount: base.blanks.length,
      points,
    };
  });

  return (
    <main className="min-h-screen bg-[var(--background)] text-[var(--text)] py-6">
      <div className="max-w-3xl mx-auto px-4 mb-2 flex items-center justify-between text-xs text-[var(--muted)]">
        <span className="font-mono uppercase tracking-wider text-[var(--telemetry)]">
          ITI Assessment Kiosk
        </span>
        <span>{quiz.title} · {course}</span>
      </div>
      <ExamKiosk
        attemptId={payload.attemptId}
        token={token}
        questions={displayQuestions}
        deadlineAt={deadlineAt}
        standalone
      />
    </main>
  );
}
