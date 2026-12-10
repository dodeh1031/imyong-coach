import type { PreviousFeedback } from "@/lib/gemini/events";
import type { HistoryRecord } from "@/lib/history/types";
import { getRubric, overallScore } from "@/lib/rubrics";
import { DEMO_FLOW_CHECKLIST } from "@/lib/rubrics/demo";
import { INTERVIEW_CHECKLIST } from "@/lib/rubrics/interview";
import type { AnalysisReport, EvalMode } from "@/lib/schema/report";

/**
 * 지난 피드백 반영 확인
 *  - 같은 문제로 다시 연습할 때, 지난 기록의 핵심 피드백을 골라 AI에게 '이번에 고쳐졌는지' 묻습니다.
 *  - 지난 기록 찾기: 같은 모드에서 문제 문구가 거의 같은 가장 최근 기록을 자동 제안합니다(직접 바꿀 수 있음).
 */

const MAX_ITEMS = 8;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** 보완점 한 항목 (source는 AI에게 보내는 출처, label은 화면에 보이는 종류, at은 장면) */
export interface PriorityPoint {
  label: string;
  source: string;
  text: string;
  at: string;
}

/**
 * 리포트에서 보완이 시급한 점을 중요한 순서로 고르기
 *  1) 지난번 비교에서도 아직 고쳐지지 않은 항목 → 2) 반드시 보완할 장면 → 3) 수업 조건 미충족·수업 흐름에서 빠진 단계 / 자기점검표 보완
 *  → 4) 2점 이하 세부 기준 → 5) 개선 권장 장면 → 6) 만능틀 표현
 * '다음 연습에서 집중할 점'(상위 3개)과 '지난 피드백 반영 확인'(최대 8개)이 같은 기준을 씁니다.
 */
export function pickPriorities(report: AnalysisReport, max = MAX_ITEMS): PriorityPoint[] {
  const rubric = getRubric(report.mode);
  const seen = new Set<string>();
  const buckets: PriorityPoint[][] = [];
  const bucket = (limit: number, list: PriorityPoint[]) => {
    const picked: PriorityPoint[] = [];
    for (const item of list) {
      const text = item.text.replace(/\s+/g, " ").trim();
      if (!text || seen.has(text) || picked.length >= limit) continue;
      seen.add(text);
      picked.push({ ...item, text });
    }
    buckets.push(picked);
  };
  const withTime = (label: string, at: string) => (at ? `${label} ${at}` : label);

  bucket(
    2,
    (report.followUp?.items ?? [])
      .filter((f) => f.status === "not_yet" || f.status === "partly")
      .map((f) => {
        const label = f.status === "not_yet" ? "지난번에도 미반영" : "지난번에 일부 반영";
        return { label, source: label, text: f.point, at: f.at };
      }),
  );
  bucket(
    3,
    report.segments
      .filter((s) => s.sentiment === "critical")
      .map((s) => ({ label: "반드시 보완", source: withTime("구간 피드백", s.start), text: `${s.title} — ${s.suggestion}`, at: s.start })),
  );
  if (report.mode === "demo" || report.mode === "share") {
    const flowLabels = new Map(DEMO_FLOW_CHECKLIST.flatMap((g) => g.items.map((i) => [i.id, `${g.label} · ${i.label}`] as const)));
    bucket(3, [
      ...report.conditionChecks
        .filter((c) => c.status !== "met")
        .map((c) => {
          const noun = report.mode === "share" ? "문항 요구" : "수업 조건";
          const label = c.status === "missed" ? `${noun} 미충족` : `${noun} 부분 충족`;
          return { label, source: label, text: `${c.condition} — ${c.evidence}`, at: c.at };
        }),
      ...Object.entries(report.mode === "demo" ? (report.flowChecklist ?? {}) : {})
        .filter(([, r]) => r.status === "missing")
        .map(([id, r]) => ({
          label: "수업 흐름에서 빠짐",
          source: "수업 흐름 점검 ×",
          text: `${flowLabels.get(id) ?? id}${r.note ? ` — ${r.note}` : ""}`,
          at: r.at,
        })),
    ]);
  } else {
    const labels = new Map(INTERVIEW_CHECKLIST.flatMap((g) => g.items.map((i) => [i.id, i.label] as const)));
    bucket(
      2,
      Object.entries(report.checklist)
        .filter(([, r]) => r.status === "fail")
        .map(([id, r]) => ({
          label: "자기점검표",
          source: "자기점검표",
          text: `${labels.get(id) ?? id}${r.note ? ` — ${r.note}` : ""}`,
          at: r.at,
        })),
    );
  }
  bucket(
    2,
    rubric.areas.flatMap((area) =>
      area.criteria
        .map((c) => ({ c, s: report.scores[area.id]?.[c.id] }))
        .filter(({ s }) => s && s.score <= 2)
        .sort((a, b) => (a.s?.score ?? 0) - (b.s?.score ?? 0))
        .map(({ c, s }) => ({
          label: `낮은 점수 · ${area.label}`,
          source: `채점 기준 · ${area.label}`,
          text: `${c.label}: ${s?.evidence ?? ""}`,
          at: s?.at ?? "",
        })),
    ),
  );
  bucket(
    max,
    report.segments
      .filter((s) => s.sentiment === "improve")
      .map((s) => ({ label: "개선 권장", source: withTime("구간 피드백", s.start), text: `${s.title} — ${s.suggestion}`, at: s.start })),
  );
  bucket(
    2,
    report.alternatives.map((a) => ({
      label: "만능틀 표현",
      source: withTime("만능틀 표현", a.at),
      text: `"${a.original}" 같은 표현 대신 → ${a.alternative}`,
      at: a.at,
    })),
  );

  // 우선순위대로 채우되(많이 고를 때는) 만능틀 표현 자리를 하나쯤 남겨 둠
  const [carry, critical, conditions, lowScores, improve, alternatives] = buckets;
  const ordered = [...carry, ...critical, ...conditions, ...lowScores];
  const reserve = max >= 5 ? Math.min(1, alternatives.length) : 0;
  const roomForImprove = Math.max(0, max - ordered.length - reserve);
  return [...ordered, ...improve.slice(0, roomForImprove), ...alternatives].slice(0, max);
}

/** 지난 기록에서 확인할 피드백 항목 고르기 (중요한 것부터, 최대 8개) */
export function buildPreviousFeedback(record: HistoryRecord): PreviousFeedback | null {
  const items = pickPriorities(record.report, MAX_ITEMS);
  if (items.length === 0) return null;
  return {
    recordId: record.id,
    createdAt: record.createdAt,
    overall: overallScore(getRubric(record.report.mode), record.report.scores),
    items: items.map((item, i) => ({ id: `p${i + 1}`, source: clip(item.source, 80), text: clip(item.text, 380) })),
  };
}

/* ───────── 같은 문제로 연습한 지난 기록 찾기 ───────── */

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

function bigrams(s: string): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    map.set(g, (map.get(g) ?? 0) + 1);
  }
  return map;
}

/** 두 문장의 글자 짝 겹침 정도 (0~1) */
export function promptSimilarity(a: string, b: string): number {
  const x = squash(a);
  const y = squash(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const bx = bigrams(x);
  const by = bigrams(y);
  let overlap = 0;
  for (const [g, n] of bx) overlap += Math.min(n, by.get(g) ?? 0);
  const total = Math.max(1, x.length - 1 + (y.length - 1));
  return (2 * overlap) / total;
}

/**
 * 비교할 지난 기록 제안: 보관함 문제로 연습 중이면 그 문제의 가장 최근 기록,
 * 아니면 같은 모드에서 문제 문구가 거의 같은(80% 이상) 가장 최근 기록
 */
export function suggestPreviousRecord(
  records: HistoryRecord[],
  mode: EvalMode,
  promptText: string,
  problemId?: string | null,
): HistoryRecord | null {
  const sameMode = records.filter((r) => r.mode === mode).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (problemId) {
    const linked = sameMode.find((r) => r.problemId === problemId);
    if (linked) return linked;
  }
  if (squash(promptText).length < 8) return null;
  return sameMode.find((r) => promptSimilarity(promptText, r.promptText) >= 0.8) ?? null;
}

/** 문제를 보관할 때 함께 묶을 만한 지난 기록 (같은 모드, 아직 문제에 연결되지 않았고 문구가 거의 같은 것) */
export function similarUnlinkedRecords(records: HistoryRecord[], mode: EvalMode, promptText: string, knownProblemIds: Set<string>): HistoryRecord[] {
  if (squash(promptText).length < 8) return [];
  return records.filter(
    (r) => r.mode === mode && !(r.problemId && knownProblemIds.has(r.problemId)) && promptSimilarity(promptText, r.promptText) >= 0.8,
  );
}
