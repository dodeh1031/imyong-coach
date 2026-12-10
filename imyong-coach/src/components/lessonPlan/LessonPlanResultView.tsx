import clsx from "clsx";
import { CircleAlert, ListChecks, Lightbulb, ShieldCheck, Sparkles, ThumbsUp } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { LESSON_PLAN_AREAS, lessonPlanCriterionLabel } from "@/lib/lessonPlan/rubric";
import { areaAverages, lessonPlanAverage, quoteInPlan } from "@/lib/lessonPlan/normalize";
import { REQUIREMENT_META, RULE_META, type LessonPlanMeta, type LessonPlanResult } from "@/lib/lessonPlan/types";

const SCORE_TONE = (n: number) => (n >= 4 ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : n >= 3 ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-rose-50 text-rose-700 ring-rose-200");

function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={clsx("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1", className)}>{children}</span>;
}

/** AI가 읽은 교수·학습과정안 피드백 (연습용 점검표) */
export function LessonPlanResultView({ result, planText, meta }: { result: LessonPlanResult; planText: string; meta?: Pick<LessonPlanMeta, "model" | "mock"> | null }) {
  const avg = lessonPlanAverage(result);
  const areas = areaAverages(result);
  const scoreOf = new Map(result.scores.map((s) => [s.id, s]));
  return (
    <div className="space-y-4" data-testid="lesson-plan-result">
      <Card>
        <CardHeader icon={Sparkles} title="총평" description="연습용 점검표 기준이며 실제 채점이 아닙니다." />
        <div className="space-y-4 p-5 text-sm">
          {meta?.mock && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">모의 결과예요(GEMINI_MOCK=1). 실제 AI가 읽은 결과가 아닙니다.</p>}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div>
              <p className="text-xs text-slate-500">세부 기준 평균</p>
              <p className="text-3xl font-bold tabular-nums" aria-label={`평균 ${avg ?? "-"}점 (5점 만점)`}>
                {avg ?? "-"}
                <span className="ml-1 text-sm font-medium text-slate-500">/ 5</span>
              </p>
            </div>
            <ul className="flex flex-1 flex-wrap gap-2" aria-label="영역별 평균">
              {areas.map((a) => (
                <li key={a.area} className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                  <span className="text-slate-600">{a.label}</span> <b className={clsx("tabular-nums", a.avg < 3 && "text-rose-700")}>{a.avg}</b>
                </li>
              ))}
            </ul>
          </div>
          <p className="leading-relaxed text-slate-800">{result.summary}</p>
          {result.strengths.length > 0 && (
            <div>
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-emerald-700">
                <ThumbsUp className="size-4" aria-hidden /> 잘한 점
              </p>
              <ul className="list-disc space-y-1 pl-5 text-slate-700">
                {result.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>

      {result.fixes.length > 0 && (
        <Card>
          <CardHeader icon={Lightbulb} title="이렇게 고쳐 쓰세요" description="우선순위대로. 원문은 내가 쓴 글에서 그대로 가져왔어요." />
          <ol className="divide-y divide-slate-100">
            {result.fixes.map((f, i) => {
              const found = quoteInPlan(f.quote, planText);
              return (
                <li key={i} className="space-y-2 p-5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-full bg-indigo-600 text-xs font-semibold text-white">{i + 1}</span>
                    <Pill className="bg-slate-100 text-slate-600 ring-slate-200">{lessonPlanCriterionLabel(f.criterion)}</Pill>
                  </div>
                  <blockquote className="border-l-2 border-slate-300 pl-3 italic leading-relaxed text-slate-600">
                    “{f.quote}”{!found && <span className="ml-2 text-xs not-italic text-amber-700">(원문과 조금 달라요)</span>}
                  </blockquote>
                  <p className="leading-relaxed text-slate-800">{f.problem}</p>
                  <p className="rounded-lg bg-indigo-50/70 px-3 py-2 leading-relaxed text-indigo-950">
                    <span className="mb-0.5 block text-xs font-semibold text-indigo-700">고쳐 쓴 예시</span>
                    {f.rewrite}
                  </p>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {result.requirements.length > 0 && (
        <Card>
          <CardHeader icon={ListChecks} title="문제 요구 반영" description="문제가 요구한 항목을 내 글이 담았는지 봤어요." />
          <ul className="divide-y divide-slate-100">
            {result.requirements.map((q, i) => (
              <li key={i} className="space-y-1 p-5 text-sm">
                <div className="flex items-start gap-2">
                  <Pill className={REQUIREMENT_META[q.status].className}>{REQUIREMENT_META[q.status].label}</Pill>
                  <p className="font-medium text-slate-800">{q.requirement}</p>
                </div>
                {q.evidence && <p className="pl-1 text-slate-600">“{q.evidence}”</p>}
                {q.advice && <p className="pl-1 text-slate-800">→ {q.advice}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader icon={ShieldCheck} title="공고 작성 규정 점검" description="글로 옮긴 답안에서 확인되는 것만 봤어요. 손글씨 규정은 직접 확인하세요." />
        <ul className="divide-y divide-slate-100">
          {result.rules.map((r, i) => (
            <li key={i} className="flex items-start gap-2 p-4 text-sm">
              <Pill className={RULE_META[r.status].className}>{RULE_META[r.status].label}</Pill>
              <p>
                <span className="font-medium text-slate-800">{r.rule}</span>
                <span className="text-slate-600"> — {r.note}</span>
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader icon={CircleAlert} title="연습용 점검표 점수" description="세부 기준마다 1~5점" />
        <div className="space-y-5 p-5">
          {LESSON_PLAN_AREAS.map((a) => (
            <section key={a.id} aria-label={a.label}>
              <h3 className="text-sm font-semibold text-slate-800">{a.label}</h3>
              <ul className="mt-2 space-y-2">
                {a.criteria.map((c) => {
                  const s = scoreOf.get(`${a.id}.${c.id}`);
                  return (
                    <li key={c.id} className="flex items-start gap-3 text-sm">
                      {s ? <Pill className={clsx(SCORE_TONE(s.score), "tabular-nums")}>{s.score}점</Pill> : <Pill className="bg-slate-100 text-slate-500 ring-slate-200">-</Pill>}
                      <p>
                        <span className="font-medium text-slate-800">{c.label}</span>
                        {s?.reason && <span className="text-slate-600"> — {s.reason}</span>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}
