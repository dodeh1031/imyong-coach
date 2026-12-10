import { LESSON_PLAN_CRITERIA } from "@/lib/lessonPlan/rubric";
import { lessonPlanResultSchema, type LessonPlanResult } from "@/lib/lessonPlan/types";

const KNOWN = new Set(LESSON_PLAN_CRITERIA.map((c) => c.id));
const squash = (s: string) => s.replace(/\s+/g, "").replace(/[“”"'‘’]/g, "");

/** 모델 응답을 다듬어 검증 (모르는 기준 제거·중복 제거·점수 범위·목록 길이). 형식이 크게 어긋나면 null */
export function toLessonPlanResult(raw: unknown): LessonPlanResult | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  const seen = new Set<string>();
  const scores = arr(r.scores, 40)
    .map((s) => {
      const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
      return { id: String(o.id ?? ""), score: Math.max(1, Math.min(5, Math.round(Number(o.score)))), reason: String(o.reason ?? "") };
    })
    .filter((s) => KNOWN.has(s.id) && Number.isFinite(s.score) && !seen.has(s.id) && seen.add(s.id));
  const shaped = {
    ...r,
    requirements: arr(r.requirements, 12),
    scores,
    rules: arr(r.rules, 8),
    fixes: arr(r.fixes, 8).filter((f) => f && typeof f === "object" && KNOWN.has(String((f as { criterion?: unknown }).criterion))),
    strengths: arr(r.strengths, 4).filter((x) => typeof x === "string" && x.trim()),
  };
  const parsed = lessonPlanResultSchema.safeParse(shaped);
  // 세부 기준의 대부분이 빠졌으면 믿을 수 없는 응답
  if (!parsed.success || parsed.data.scores.length < Math.ceil(KNOWN.size * 0.7)) return null;
  return parsed.data;
}

/** 세부 기준 평균(1~5, 소수 첫째 자리). 점수가 없으면 null */
export function lessonPlanAverage(result: LessonPlanResult): number | null {
  if (!result.scores.length) return null;
  return Math.round((result.scores.reduce((a, s) => a + s.score, 0) / result.scores.length) * 10) / 10;
}

/** 영역(goal·learner·…)별 평균 */
export function areaAverages(result: LessonPlanResult): { area: string; label: string; avg: number }[] {
  const byArea = new Map<string, { label: string; sum: number; n: number }>();
  for (const s of result.scores) {
    const c = LESSON_PLAN_CRITERIA.find((x) => x.id === s.id);
    if (!c) continue;
    const key = s.id.split(".")[0];
    const cur = byArea.get(key) ?? { label: c.area, sum: 0, n: 0 };
    cur.sum += s.score;
    cur.n += 1;
    byArea.set(key, cur);
  }
  return [...byArea].map(([area, v]) => ({ area, label: v.label, avg: Math.round((v.sum / v.n) * 10) / 10 }));
}

/** 인용이 과정안에 실제로 있는지 (공백·따옴표 차이는 무시). 길이 4자 미만은 판단 안 함(true) */
export function quoteInPlan(quote: string, plan: string): boolean {
  const q = squash(quote);
  return q.length < 4 || squash(plan).includes(q);
}

/** 응답 품질 점검: 사람이 읽을 수 있는 문제 목록 (비면 깨끗함) */
export function lintLessonPlanResult(result: LessonPlanResult, plan: string): string[] {
  const out: string[] = [];
  const have = new Set(result.scores.map((s) => s.id));
  for (const id of KNOWN) if (!have.has(id)) out.push(`세부 기준 ${id} 점수가 없음`);
  for (const f of result.fixes) if (!quoteInPlan(f.quote, plan)) out.push(`고칠 곳 인용이 과정안에 없음: ${f.quote.slice(0, 20)}`);
  for (const q of result.requirements) {
    if (q.status !== "missed" && q.evidence && !quoteInPlan(q.evidence, plan)) out.push(`요구 반영 근거 인용이 과정안에 없음: ${q.evidence.slice(0, 20)}`);
    if (q.status === "missed" && !q.advice.trim()) out.push(`빠진 요구에 보완 방법이 없음: ${q.requirement.slice(0, 20)}`);
  }
  const bad = result.rules.filter((r) => r.status === "bad").length;
  const rulesScore = result.scores.find((s) => s.id === "writing.rules")?.score;
  if (bad > 0 && rulesScore != null && rulesScore > 3) out.push("작성 규정을 어겼는데 '문제 요구·작성 규정 준수' 점수가 4점 이상");
  const missed = result.requirements.filter((q) => q.status === "missed").length;
  if (missed > 0 && (lessonPlanAverage(result) ?? 0) >= 4.5) out.push("요구가 빠졌는데 평균이 4.5점 이상");
  if (!result.summary.trim()) out.push("총평이 비어 있음");
  return out;
}
