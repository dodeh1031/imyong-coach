import type { TokenUsage } from "@/lib/gemini/events";
import { sumUsage } from "@/lib/gemini/usage";
import { getRubric, type Rubric } from "@/lib/rubrics";
import type { AnalysisReport, EvalMode } from "@/lib/schema/report";

/**
 * 점수 안정화: 같은 영상을 여러 번 채점한 결과를 합칩니다.
 *  - 세부 기준 점수: 평균을 0.5점 단위로 반올림 (각 채점 점수는 runs에 남김)
 *  - 피드백·장면·점검표 등 글은 첫 번째 결과를 그대로 씀
 *  - 판단이 2점 이상 갈린 기준은 consistency.spread로 따로 알려 줌 (영상으로 직접 확인해 볼 항목)
 */
export const SPREAD_ALERT = 2;

const toHalf = (v: number) => Math.round(v * 2) / 2;

export function mergeRuns(reports: AnalysisReport[], rubric: Rubric): AnalysisReport {
  if (reports.length === 0) throw new Error("합칠 채점 결과가 없습니다.");
  const base = structuredClone(reports[0]);
  if (reports.length === 1) return base;
  const spread: { key: string; scores: number[] }[] = [];
  for (const area of rubric.areas) {
    for (const crit of area.criteria) {
      const cell = base.scores[area.id]?.[crit.id];
      if (!cell) continue;
      const values = reports.map((r) => r.scores[area.id]?.[crit.id]?.score).filter((v): v is number => typeof v === "number");
      if (values.length < 2) continue;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      base.scores[area.id][crit.id] = { ...cell, score: Math.min(5, Math.max(1, toHalf(mean))), runs: values };
      if (Math.max(...values) - Math.min(...values) >= SPREAD_ALERT) spread.push({ key: `${area.id}.${crit.id}`, scores: values });
    }
  }
  base.consistency = { runs: reports.length, spread };
  return base;
}

/**
 * 점수 안정화 실행: repeat가 2면 같은 채점(run)을 동시에 두 번 보내 mergeRuns로 합칩니다.
 * 한쪽이 실패하면 성공한 한 번만 쓰고(runs=1), 둘 다 실패하면 첫 오류를 그대로 던지며, 취소됐으면 결과를 쓰지 않고 취소 오류를 던집니다.
 * PC판 서버·웹판 브라우저, Gemini 직접 분석·2단계 채점이 모두 이 함수를 씁니다(합치는 규칙이 한 곳에 있도록).
 */
export async function runRepeated<R extends { report: AnalysisReport; usage: TokenUsage | null }>(opts: {
  repeat: 1 | 2;
  mode: EvalMode;
  signal: AbortSignal;
  run: (index: number) => Promise<R>;
}): Promise<{ report: AnalysisReport; usage: TokenUsage | null; runs: number }> {
  if (opts.repeat !== 2) {
    const one = await opts.run(0);
    return { report: one.report, usage: one.usage, runs: 1 };
  }
  const settled = await Promise.allSettled([opts.run(0), opts.run(1)]);
  if (opts.signal.aborted) throw new DOMException("취소됨", "AbortError");
  const ok = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (ok.length === 0) throw (settled[0] as PromiseRejectedResult).reason;
  if (ok.length < settled.length) console.warn("[consistency] one of two runs failed:", settled.find((r) => r.status === "rejected"));
  return {
    report: mergeRuns(
      ok.map((o) => o.report),
      getRubric(opts.mode),
    ),
    usage: sumUsage(ok.map((o) => o.usage)),
    runs: ok.length,
  };
}
