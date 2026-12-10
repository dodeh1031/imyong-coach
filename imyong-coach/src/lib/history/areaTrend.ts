import type { HistoryRecord } from "@/lib/history/types";
import type { Rubric } from "@/lib/rubrics";

/**
 * 영역별 '가장 약한 영역' 추이 (AI 없이 기록으로 계산).
 *  - 회차마다 영역 점수(세부 기준 평균)가 가장 낮은 영역을 구하고, 그 영역이 최근 몇 회 연속 가장 낮았는지 셉니다.
 *  - 영역 점수가 모두 같거나 비교할 영역이 둘 미만이면 '가장 약한 영역'을 정하지 않습니다.
 *  - 점수가 거의 같으면(0.05점 이내) 공동으로 봅니다.
 */
export const TIE_EPS = 0.05;

export interface AreaTrendRow {
  areaId: string;
  label: string;
  /** 회차별 영역 점수(1~5). 그 기록에 이 영역의 점수가 하나도 없으면 null */
  values: (number | null)[];
  latest: number | null;
  /** 직전 점수 (점수가 있는 회차 기준) */
  previous: number | null;
  /** 점수가 있는 첫 회차 → 최근 */
  change: number | null;
  /** 이 영역이 가장 최근 회차에서 가장 낮은 영역(공동 포함)인지 */
  isWeakest: boolean;
  /** 최근 회차부터 거꾸로, 이 영역이 가장 낮은 영역이던 연속 회차 수 (공동 포함) */
  weakestStreak: number;
  /** 보이는 회차 중 이 영역이 가장 낮았던 횟수 */
  weakestCount: number;
}

export interface WeakCriterion {
  key: string;
  label: string;
  score: number;
}

export interface AreaTrend {
  rounds: number;
  rows: AreaTrendRow[];
  /** 가장 최근 회차에서 가장 낮은 영역 (공동이면 여러 개, 정하지 못하면 빈 배열) */
  weakest: AreaTrendRow[];
  /** 직전 회차에서 가장 낮았던 영역 */
  previousWeakest: AreaTrendRow[];
  /** 가장 약한 영역(공동이면 첫 번째)에서 가장 최근 기록의 점수가 낮은 세부 기준 (최대 2개) */
  weakCriteria: WeakCriterion[];
}

function areaScore(record: HistoryRecord, areaId: string, critIds: string[]): number | null {
  const v = critIds.map((c) => record.report.scores[areaId]?.[c]?.score).filter((s): s is number => typeof s === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** 한 회차에서 가장 낮은 영역의 위치들 (비교할 영역이 둘 미만이거나 모두 같으면 빈 배열) */
function weakestIndexes(round: (number | null)[]): number[] {
  const present = round.map((v, i) => ({ v, i })).filter((x): x is { v: number; i: number } => x.v !== null);
  if (present.length < 2) return [];
  const min = Math.min(...present.map((x) => x.v));
  const max = Math.max(...present.map((x) => x.v));
  if (max - min <= TIE_EPS) return [];
  return present.filter((x) => x.v - min <= TIE_EPS).map((x) => x.i);
}

/** 기록(회차 순서: 오래된 것 → 최근)에서 영역별 추이와 가장 약한 영역을 만듭니다. */
export function buildAreaTrend(rubric: Rubric, records: HistoryRecord[]): AreaTrend {
  const byRound = records.map((r) => rubric.areas.map((a) => areaScore(r, a.id, a.criteria.map((c) => c.id))));
  const weakestPerRound = byRound.map(weakestIndexes);

  const rows: AreaTrendRow[] = rubric.areas.map((area, ai) => {
    const values = byRound.map((round) => round[ai]);
    const present = values.filter((v): v is number => v !== null);
    const latest = present.at(-1) ?? null;
    let streak = 0;
    for (let k = weakestPerRound.length - 1; k >= 0 && weakestPerRound[k].includes(ai); k--) streak++;
    return {
      areaId: area.id,
      label: area.label,
      values,
      latest,
      previous: present.length > 1 ? present[present.length - 2] : null,
      change: present.length > 1 && latest !== null ? latest - present[0] : null,
      isWeakest: weakestPerRound.at(-1)?.includes(ai) ?? false,
      weakestStreak: streak,
      weakestCount: weakestPerRound.filter((w) => w.includes(ai)).length,
    };
  });

  const weakest = rows.filter((r) => r.isWeakest);
  const previousWeakest = (weakestPerRound.length > 1 ? weakestPerRound[weakestPerRound.length - 2] : []).map((i) => rows[i]);

  let weakCriteria: WeakCriterion[] = [];
  const last = records.at(-1);
  const target = weakest[0];
  if (last && target) {
    const area = rubric.areas.find((a) => a.id === target.areaId);
    weakCriteria = (area?.criteria ?? [])
      .map((c, order) => ({ key: `${area!.id}.${c.id}`, label: c.label, score: last.report.scores[area!.id]?.[c.id]?.score, order }))
      .filter((c): c is { key: string; label: string; score: number; order: number } => typeof c.score === "number")
      .sort((a, b) => a.score - b.score || a.order - b.order)
      .slice(0, 2)
      .map(({ key, label, score }) => ({ key, label, score }));
  }
  return { rounds: records.length, rows, weakest, previousWeakest, weakCriteria };
}

const fmt = (n: number) => n.toFixed(1);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(1)}`;

/** 화면에 보여 줄 요약 문장 (조사를 가리지 않도록 '이름 — 값' 꼴로 씀) */
export function describeAreaTrend(t: AreaTrend): { headline: string; streak: number; details: string[] } | null {
  if (t.rounds === 0) return null;
  const details: string[] = [];
  if (t.weakest.length === 0) {
    return { headline: t.rows.filter((r) => r.latest !== null).length >= 2 ? "영역 점수가 고르게 나왔어요" : "비교할 영역 점수가 부족해요", streak: 0, details };
  }
  const names = t.weakest.map((r) => `${r.label} ${fmt(r.latest ?? 0)}점`).join(" · ");
  const streak = Math.min(...t.weakest.map((r) => r.weakestStreak));
  // 지난 회차의 가장 약한 영역이 이번에는 바뀌었으면 어떻게 달라졌는지
  const stillWeak = t.previousWeakest.some((p) => t.weakest.some((w) => w.areaId === p.areaId));
  if (t.previousWeakest.length > 0 && !stillWeak) {
    for (const p of t.previousWeakest) {
      const was = p.previous;
      details.push(`지난 회차 가장 약했던 영역: ${p.label} → 이번 ${p.latest !== null ? fmt(p.latest) : "–"}점${p.latest !== null && was !== null ? ` (${signed(p.latest - was)})` : ""}`);
    }
  }
  const first = t.weakest[0];
  if (first.change !== null && t.rounds > 1) details.push(`${first.label}: 첫 회 대비 ${signed(first.change)}점, 보이는 ${t.rounds}회 중 ${first.weakestCount}회 가장 낮음`);
  if (t.weakCriteria.length) details.push(`먼저 볼 세부 기준: ${t.weakCriteria.map((c) => `${c.label} ${c.score}점`).join(" · ")}`);
  return { headline: `가장 약한 영역 — ${names}`, streak, details };
}
