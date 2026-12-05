"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import type { QuizDefinition, QuizQuestion, QuizSection, QuizVariant } from "@/lib/quizBank";
import type { CourseQuiz } from "@/lib/courseQuiz";
import { DefinitionTab } from "./definition-tab";
import { SectionsTab } from "./sections-tab";
import { QuestionsTab } from "./questions-tab";
import { VariantsTab } from "./variants-tab";
import { BindingTab } from "./binding-tab";

type TabKey = "definition" | "sections" | "questions" | "variants" | "binding";

const TABS: { key: TabKey; label: string }[] = [
  { key: "definition", label: "Definition" },
  { key: "sections", label: "Sections" },
  { key: "questions", label: "Questions" },
  { key: "variants", label: "Variants" },
  { key: "binding", label: "Course binding" },
];

export type QuizEditorProps = {
  quiz: QuizDefinition;
  sections: QuizSection[];
  questions: QuizQuestion[];
  variants: QuizVariant[];
  bindings: CourseQuiz[];
  courses: string[];
};

export function QuizEditorClient(props: QuizEditorProps) {
  const [tab, setTab] = useState<TabKey>("definition");

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/quizzes" className="btn-ghost-dark h-9 px-3 text-xs">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">{props.quiz.title}</h1>
            <p className="text-xs text-zinc-500">
              {props.quiz.quizId} · v{props.quiz.version} · {props.quiz.status}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === item.key
                ? "bg-itiAccent/15 text-itiAccent"
                : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "definition" ? <DefinitionTab quiz={props.quiz} /> : null}
      {tab === "sections" ? (
        <SectionsTab quiz={props.quiz} sections={props.sections} />
      ) : null}
      {tab === "questions" ? (
        <QuestionsTab
          quiz={props.quiz}
          sections={props.sections}
          questions={props.questions}
          courses={props.courses}
        />
      ) : null}
      {tab === "variants" ? (
        <VariantsTab
          quiz={props.quiz}
          sections={props.sections}
          questions={props.questions}
          variants={props.variants}
        />
      ) : null}
      {tab === "binding" ? (
        <BindingTab quiz={props.quiz} bindings={props.bindings} courses={props.courses} />
      ) : null}
    </div>
  );
}
