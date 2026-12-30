import { getCollection, saveDb } from "@/lib/db";
import { getDocument, pgDocumentsEnabled, upsertDocument } from "@/lib/server/db/documentStore";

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

function toExamRuntime(doc: Record<string, unknown> | null): ExamRuntime | null {
  if (!doc) return null;
  const applicant = (doc.applicant as Record<string, unknown> | undefined) ?? {};
  return {
    attemptId: String(doc.attemptId || ""),
    quizId: String(doc.quizId || ""),
    quizVersion: Number(doc.quizVersion ?? 1),
    course: String(doc.course || ""),
    applicant: {
      name: String(applicant.name || ""),
      phone: String(applicant.phone || ""),
      nationalId: String(applicant.nationalId || ""),
    },
    startedAt: Number(doc.startedAt || 0),
    deadlineAt: Number(doc.deadlineAt || 0),
    seed: String(doc.seed || ""),
    questionIds: Array.isArray(doc.questionIds) ? (doc.questionIds as unknown[]).map(String) : [],
    ...(typeof doc.randomize === "boolean" ? { randomize: doc.randomize } : {}),
    nonce: String(doc.nonce || ""),
  };
}

export async function saveExamRuntime(runtime: ExamRuntime): Promise<void> {
  if (pgDocumentsEnabled()) {
    await upsertDocument("exam_runtimes", runtime.attemptId, runtime as unknown as Record<string, unknown>);
    return;
  }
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
    if (pgDocumentsEnabled()) {
      return toExamRuntime(await getDocument("exam_runtimes", attemptId));
    }
    const col = await getCollection("exam_runtimes");
    const doc = col.findOne({ attemptId } as never) as (Record<string, unknown> | null);
    return toExamRuntime(doc);
  } catch {
    return null;
  }
}
