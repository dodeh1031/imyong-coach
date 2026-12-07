import { Brain } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { SCORE_MAX, TONE_CLASS, toneFor5 } from "@/lib/rubrics";
import { INTERVIEW_DOMAINS } from "@/lib/rubrics/interview";
import type { RubricScores } from "@/lib/schema/report";

/** 심층면접 평가영역 관점 (인지적·정의적) — 세부 기준 점수를 교재의 평가영역으로 다시 묶어 본 것 */
export function DomainSummary({ scores }: { scores: RubricScores }) {
  return (
    <Card>
      <CardHeader
        icon={Brain}
        title="평가영역별 보기"
        description="교재의 심층면접 평가영역(인지적·정의적)으로 세부 기준을 묶은 평균 · 종합 점수 계산은 그대로"
      />
      <div className="grid gap-5 p-5 sm:grid-cols-2">
        {INTERVIEW_DOMAINS.map((domain) => (
          <section key={domain.id}>
            <h3 className="text-sm font-semibold text-slate-800">{domain.label}</h3>
            <ul className="mt-2 space-y-3">
              {domain.parts.map((part) => {
                const values = part.refs
                  .map(([a, c]) => scores[a]?.[c]?.score)
                  .filter((v): v is number => typeof v === "number");
                const avg = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
                return (
                  <li key={part.label}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span>
                        <span className="font-medium">{part.label}</span>
                        <span className="ml-1.5 text-xs text-slate-500">{part.description}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {avg === null ? (
                          <span className="text-xs text-slate-500">기록 없음</span>
                        ) : (
                          <>
                            <b>{avg.toFixed(1)}</b>
                            <span className="text-slate-500"> / {SCORE_MAX}</span>
                          </>
                        )}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                      {avg !== null && (
                        <div
                          className={`h-full rounded-full ${TONE_CLASS[toneFor5(avg)].bg}`}
                          style={{ width: `${(avg / SCORE_MAX) * 100}%` }}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  );
}
