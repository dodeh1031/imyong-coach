"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { useHistoryStore } from "@/lib/history/store";
import { buildPracticePlan } from "@/lib/plan";
import { getRubric } from "@/lib/rubrics";
import { useSessionStore } from "@/lib/store";
import { useNow } from "@/lib/useNow";

/** 입력 화면 위: 이번 연습에서 집중할 기준 한 줄 (기록 화면의 '다음 연습 계획' 요약) */
export function PlanBanner() {
  const mode = useSessionStore((s) => s.mode);
  const problemId = useSessionStore((s) => (s.activeProblem?.mode === s.mode ? s.activeProblem.id : null));
  const records = useHistoryStore((s) => s.records);
  const now = useNow();
  useEffect(() => {
    void useHistoryStore.getState().load();
  }, []);

  const plan = useMemo(() => {
    if (!now) return null;
    const sameMode = records.filter((r) => r.mode === mode);
    // 보관함 문제로 연습 중이면 그 문제의 기록을 먼저 (2회 이상일 때)
    const linked = problemId ? sameMode.filter((r) => r.problemId === problemId) : [];
    return buildPracticePlan(linked.length >= 2 ? linked : sameMode, getRubric(mode), now);
  }, [records, mode, problemId, now]);

  if (!plan || plan.focus.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-indigo-50 px-4 py-2.5 text-sm text-indigo-950 ring-1 ring-indigo-100">
      <ListChecks className="size-4 shrink-0 text-indigo-600" aria-hidden />
      <span className="min-w-0 flex-1">
        이번 연습에서 집중할 점: <b>{plan.focus.map((f) => f.label).join(" · ")}</b>
      </span>
      <Link href="/history" className="inline-flex min-h-8 shrink-0 items-center text-xs font-medium text-indigo-700 hover:underline">
        다음 연습 계획 보기 →
      </Link>
    </div>
  );
}
