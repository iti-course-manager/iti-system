import { getCollection, saveDb } from "@/lib/db";

export type ExamRuntime = {
  attemptId: string;
  quizId: string;
  quizVersion: number;
  course: string;
  applicant: { name: string; phone: string; nationalId: string };
  startedAt: number;
  deadlineAt: number;
  seed: string;
  questionIds: string[];
  randomize?: boolean;
  nonce: string;
};

export async function saveExamRuntime(runtime: ExamRuntime): Promise<void> {
  const col = await getCollection("exam_runtimes");
  const existing = col.findOne({ attemptId: runtime.attemptId } as never) as (Record<string, unknown> | null);
  if (existing) {
    Object.assign(existing, runtime);
    col.update(existing);
  } else {
    col.insert({ ...runtime } as never);
  }
  await saveDb();
}

export async function getExamRuntime(attemptId: string): Promise<ExamRuntime | null> {
  try {
    const col = await getCollection("exam_runtimes");
    const doc = col.findOne({ attemptId } as never) as (ExamRuntime & Record<string, unknown>) | null;
    if (!doc) return null;
    return {
      attemptId: String(doc.attemptId || ""),
      quizId: String(doc.quizId || ""),
      quizVersion: Number(doc.quizVersion ?? 1),
      course: String(doc.course || ""),
      applicant: {
        name: String(doc.applicant?.name || ""),
        phone: String(doc.applicant?.phone || ""),
        nationalId: String(doc.applicant?.nationalId || ""),
      },
      startedAt: Number(doc.startedAt || 0),
      deadlineAt: Number(doc.deadlineAt || 0),
      seed: String(doc.seed || ""),
      questionIds: Array.isArray(doc.questionIds) ? doc.questionIds.map(String) : [],
      ...(typeof doc.randomize === "boolean" ? { randomize: doc.randomize } : {}),
      nonce: String(doc.nonce || ""),
    };
  } catch {
    return null;
  }
}
