"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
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
  const reduceMotion = useReducedMotion();

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/quizzes" className="btn-ghost-dark h-9 px-3 text-xs">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <p className="text-xs text-zinc-500">
            {props.quiz.quizId} · v{props.quiz.version} · {props.quiz.status}
          </p>
        </div>
      </div>

      <div role="tablist" aria-label="Quiz editor sections" className="isolate flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1">
        {TABS.map((item) => {
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={`relative rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "text-itiAccent"
                  : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
              }`}
            >
              {active ? (
                <motion.span
                  layoutId="quiz-editor-tab"
                  className="absolute inset-0 -z-10 rounded-lg bg-itiAccent/15 ring-1 ring-inset ring-itiAccent/30"
                  transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
                />
              ) : null}
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "definition" ? (
        <DefinitionTab
          key={`${props.quiz.quizId}:${props.quiz.status}:${props.quiz.updatedAt}`}
          quiz={props.quiz}
        />
      ) : null}
      {tab === "sections" ? (
        <SectionsTab
          key={props.sections.map((s) => `${s.sectionId}:${s.order}:${s.weight}:${s.questionCount}`).join("|")}
          quiz={props.quiz}
          sections={props.sections}
        />
      ) : null}
      {tab === "questions" ? (
        <QuestionsTab
          quiz={props.quiz}
          sections={props.sections}
          questions={props.questions}
          courses={props.courses}
          boundCourses={props.bindings.filter((b) => b.active).map((b) => b.course)}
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
