"use client";

import { useRouter } from "next/navigation";
import { ListChecks, Mic } from "lucide-react";
import { loadTailQuestions, TAIL_MAX_COUNT, TAIL_MIN_PER_QUESTION } from "@/lib/sample";

function useStartTail(base: string) {
  const router = useRouter();
  return (questions: string[]) => {
    loadTailQuestions(questions, base);
    router.push("/exam");
  };
}

const BUTTON =
  "inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-50 print:hidden";

/**
 * 꼬리 질문 실전 연습: 그 질문을 즉답형 문항(구상 없이 바로 시작)으로 실전 모드에 넘김.
 * 실전 모드가 면접관처럼 소리로 읽어 주고 바로 녹화 → 분석.
 */
export function TailPracticeButton({ question, base }: { question: string; base: string }) {
  const start = useStartTail(base);
  return (
    <button type="button" onClick={() => start([question])} className={`mt-2 ml-5.5 ${BUTTON}`}>
      <Mic className="size-3.5" aria-hidden /> 이 질문으로 즉답 연습 ({TAIL_MIN_PER_QUESTION}분)
    </button>
  );
}

/** 한 문항의 꼬리 질문 여러 개를 한 번에 이어서 연습 (질문이 한꺼번에 나오고 순서대로 답함) */
export function TailPracticeAllButton({ questions, base }: { questions: string[]; base: string }) {
  const start = useStartTail(base);
  const count = Math.min(questions.length, TAIL_MAX_COUNT);
  if (count < 2) return null;
  return (
    <button type="button" onClick={() => start(questions)} className={`mt-2 ${BUTTON}`}>
      <ListChecks className="size-3.5" aria-hidden /> 꼬리 질문 {count}개 이어서 연습 ({count * TAIL_MIN_PER_QUESTION}분)
    </button>
  );
}
