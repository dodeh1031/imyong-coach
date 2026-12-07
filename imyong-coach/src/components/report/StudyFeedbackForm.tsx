import clsx from "clsx";
import { NotebookPen } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { TimestampButton } from "@/components/report/TimestampButton";
import { QUESTION_FORMAT_LABEL, STUDY_FORM_ROWS, toLevel } from "@/lib/rubrics/interview";
import type { InterviewReport } from "@/lib/schema/report";

const LEVELS = ["상", "중", "하"] as const;

/**
 * 심층면접 스터디 피드백 양식 (교재 양식 그대로)
 *  - 목소리(크기·속도·정확성)·논리성·자세: 해당 세부 기준 점수를 상(4~5)·중(3)·하(1~2)로 표시
 *  - 평가사항(공통부문): 문항별 내용 피드백
 *  - 종합적인 의견: 총평
 */
export function StudyFeedbackForm({ report }: { report: InterviewReport }) {
  const seen: Record<string, number> = {};
  const questions = [...report.questions]
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((q) => {
      seen[q.format] = (seen[q.format] ?? 0) + 1;
      return { q, label: `${QUESTION_FORMAT_LABEL[q.format]} ${seen[q.format]}` };
    });

  return (
    <Card>
      <CardHeader
        icon={NotebookPen}
        title="심층면접 피드백 (스터디 양식)"
        description="교재의 스터디 피드백 양식 형식 · 상(4~5점) · 중(3점) · 하(1~2점)"
      />

      <ul className="divide-y divide-slate-100">
        {STUDY_FORM_ROWS.map((row) => {
          const result = report.scores[row.ref[0]]?.[row.ref[1]];
          const level = result ? toLevel(result.score) : null;
          const text = { 상: row.high, 중: "보통", 하: row.low } as const;
          return (
            <li key={row.ref.join(".")} className="px-5 py-3">
              <p className="text-sm font-semibold text-slate-800">
                {row.group ? `${row.group} · ` : ""}
                {row.label}
                {!result && <span className="ml-2 text-xs font-normal text-slate-500">기록 없음</span>}
              </p>
              <div className="mt-1.5 grid gap-1.5 sm:grid-cols-[1fr_auto_1fr]">
                {LEVELS.map((l) => (
                  <span
                    key={l}
                    className={clsx(
                      "flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-xs ring-1",
                      level === l
                        ? l === "상"
                          ? "bg-emerald-50 font-semibold text-emerald-800 ring-emerald-300"
                          : l === "중"
                            ? "bg-sky-50 font-semibold text-sky-800 ring-sky-300"
                            : "bg-rose-50 font-semibold text-rose-800 ring-rose-300"
                        : "text-slate-500 ring-slate-100",
                    )}
                    aria-current={level === l ? "true" : undefined}
                  >
                    <b className="shrink-0">{l}</b> {text[l]}
                    {level === l && <span className="sr-only"> (해당)</span>}
                  </span>
                ))}
              </div>
              {result?.evidence && (
                <div className="mt-1.5 flex flex-wrap items-start gap-2">
                  <TimestampButton start={result.at} />
                  <p className="min-w-0 flex-1 text-xs leading-relaxed text-slate-600">{result.evidence}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-slate-100">
        <p className="bg-slate-50/70 px-5 py-2.5 text-sm font-semibold">평가사항 (공통부문) · 내용 피드백</p>
        {questions.length === 0 ? (
          <p className="px-5 py-3 text-sm text-slate-500">영상에서 문항을 구분하지 못했어요.</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {questions.map(({ q, label }) => (
              <li key={`${q.number}-${q.start}`} className="flex gap-3 px-5 py-3">
                <span className="w-16 shrink-0 text-sm font-semibold text-slate-700">{label}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">{q.question}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-slate-800">{q.feedback}</p>
                </div>
                <TimestampButton start={q.start} />
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="border-t border-slate-100 px-5 py-3">
        <p className="text-sm font-semibold">☞ 종합적인 의견</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-700">{report.summary}</p>
      </div>
    </Card>
  );
}
