import { LEGACY_LESSON_PLAN_CRITERIA } from "@/lib/lessonPlan/legacyRubric";
import { LESSON_PLAN_AREAS, LESSON_PLAN_CRITERIA, isLegacyLessonPlanScores } from "@/lib/lessonPlan/rubric";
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

/** 영역(goal·activity·…)별 평균. 예전 점검표로 저장된 기록도 그 점검표의 영역으로 묶음 */
export function areaAverages(result: LessonPlanResult): { area: string; label: string; avg: number }[] {
  const criteria = isLegacyLessonPlanScores(result.scores) ? LEGACY_LESSON_PLAN_CRITERIA : LESSON_PLAN_CRITERIA;
  const byArea = new Map<string, { label: string; sum: number; n: number }>();
  for (const s of result.scores) {
    const c = criteria.find((x) => x.id === s.id);
    if (!c) continue;
    const key = s.id.split(".")[0];
    const cur = byArea.get(key) ?? { label: c.area, sum: 0, n: 0 };
    cur.sum += s.score;
    cur.n += 1;
    byArea.set(key, cur);
  }
  return [...byArea].map(([area, v]) => ({ area, label: v.label, avg: Math.round((v.sum / v.n) * 10) / 10 }));
}

export interface LessonPlanAreaPoints {
  area: string;
  label: string;
  /** 점수를 받은 기준 수 / 영역의 기준 수 */
  scored: number;
  count: number;
  /** 표의 '소계' (받은 기준 점수의 합)와 그 만점 */
  subtotal: number;
  subtotalMax: number;
  /** 표의 '점수화' (소계 × 0.2) — 일부 기준이 빠졌으면 받은 기준의 평균으로 영역 만점에 맞춰 환산 */
  points: number;
  max: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 제공받은 채점기준표의 환산: 기준마다 1~5점, 영역 소계 × 0.2 = 점수화, 25개 기준 합 25점 만점.
 * 예전 점검표로 저장된 기록이면 null. complete=false면 일부 기준의 점수가 없어 참고용.
 */
export function lessonPlanPoints(result: LessonPlanResult): { areas: LessonPlanAreaPoints[]; total: number; max: number; complete: boolean } | null {
  if (isLegacyLessonPlanScores(result.scores) || result.scores.length === 0) return null;
  const score = new Map(result.scores.map((s) => [s.id, s.score]));
  const areas = LESSON_PLAN_AREAS.map((a) => {
    const got = a.criteria.flatMap((c) => (score.has(`${a.id}.${c.id}`) ? [score.get(`${a.id}.${c.id}`)!] : []));
    const subtotal = got.reduce((x, y) => x + y, 0);
    return {
      area: a.id,
      label: a.label,
      scored: got.length,
      count: a.criteria.length,
      subtotal,
      subtotalMax: a.criteria.length * 5,
      points: got.length ? round1((subtotal / got.length / 5) * a.maxPoints) : 0,
      max: a.maxPoints,
    };
  });
  return {
    areas,
    total: round1(areas.reduce((x, a) => x + a.points, 0)),
    max: areas.reduce((x, a) => x + a.max, 0),
    complete: areas.every((a) => a.scored === a.count),
  };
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
  // 작성 규정(공고)은 점검표 점수와 따로 rules에서 보므로, 어긴 규정이 있는데 총평이 '모두 지켰다'고 하지 않는지만 봄
  if (bad > 0 && /규정[^.]{0,12}(모두|다) 지켰/.test(result.summary)) out.push("작성 규정을 어겼는데 총평은 모두 지켰다고 함");
  const missed = result.requirements.filter((q) => q.status === "missed").length;
  if (missed > 0 && (lessonPlanAverage(result) ?? 0) >= 4.5) out.push("요구가 빠졌는데 평균이 4.5점 이상");
  if (!result.summary.trim()) out.push("총평이 비어 있음");
  return out;
}
