import { parseTimestamp } from "@/lib/format";
import { getRubric } from "@/lib/rubrics";
import type { AnalysisReport, TranscriptChunk } from "@/lib/schema/report";

/**
 * 발화 기록에서 '근거로 쓰인 발화' 찾기.
 * 리포트의 채점 근거·구간 피드백·만능틀 표현·면접 첫 문장이 가리키는 말을 발화 기록(시간순 조각)에 연결합니다.
 * AI가 적은 근거 글(evidence)은 요약이라 글자로 찾을 수 없으므로 '시각'으로, 인용문(quote)은 '글자'로 찾고
 * 글자로 못 찾으면 시각으로 대신합니다. 못 찾으면 연결하지 않습니다(틀린 곳에 표시하지 않음).
 */

export type CitationKind = "rubric" | "segment" | "alternative" | "opening";
export type CitationTone = "good" | "warn" | "bad" | "info";

export interface Citation {
  kind: CitationKind;
  /** 칩에 보이는 짧은 이름 */
  label: string;
  /** 왜 근거인지 (눈금 위에 올리면 보이는 설명) */
  note: string;
  tone: CitationTone;
}

/** 한 조각에 붙일 근거 최대 개수 (화면이 길어지지 않게) */
const MAX_PER_CHUNK = 4;
/** 시각이 조각 사이 틈에 떨어졌을 때 가까운 조각으로 보는 범위(초) */
const GAP_TOLERANCE_SEC = 3;
/** 글자로 찾을 인용문의 최소 길이 (너무 짧으면 흔한 말이라 엉뚱한 곳에 붙음) */
const MIN_QUOTE_LEN = 6;

/** 글자 비교용: 소문자 · 글자와 숫자만 (띄어쓰기·문장부호 차이 무시) */
function norm(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** 그 시각(초)에 해당하는 발화 조각 번호 (없으면 -1). 조각 사이 틈은 3초까지 가까운 조각으로 */
export function chunkAt(chunks: TranscriptChunk[], sec: number): number {
  let found = -1;
  chunks.forEach((c, i) => {
    if (parseTimestamp(c.start) <= sec + 1) found = i; // 1초 오차 허용 (근거 시각이 조각 시작보다 살짝 이를 수 있음)
  });
  if (found < 0) return parseTimestamp(chunks[0]?.start ?? "99:59") - sec <= GAP_TOLERANCE_SEC ? 0 : -1;
  return sec <= parseTimestamp(chunks[found].end) + GAP_TOLERANCE_SEC ? found : -1;
}

/**
 * 인용문이 들어 있는 발화 조각들 (시각 힌트가 있으면 가까운 것부터 최대 2개).
 * 인용문이 두 조각에 걸쳐 있을 수 있어 앞·뒤 8글자로도 찾습니다.
 */
export function chunksQuoting(chunks: TranscriptChunk[], quote: string, hintSec?: number): number[] {
  const q = norm(quote);
  if (q.length < MIN_QUOTE_LEN) return [];
  const head = q.slice(0, 8);
  const tail = q.slice(-8);
  const hits: number[] = [];
  chunks.forEach((c, i) => {
    const t = norm(c.text);
    if (t.length < MIN_QUOTE_LEN) return;
    if (t.includes(q) || q.includes(t) || (q.length >= 10 && (t.includes(head) || t.includes(tail)))) hits.push(i);
  });
  if (hintSec !== undefined && hits.length > 1) {
    hits.sort((a, b) => Math.abs(parseTimestamp(chunks[a].start) - hintSec) - Math.abs(parseTimestamp(chunks[b].start) - hintSec));
  }
  return hits.slice(0, 2).sort((a, b) => a - b);
}

/** 인용문으로 먼저 찾고, 못 찾으면 시각으로 */
function locate(chunks: TranscriptChunk[], quote: string | undefined, atSec: number | null): number[] {
  const hint = atSec ?? undefined;
  const byQuote = quote ? chunksQuoting(chunks, quote, hint) : [];
  if (byQuote.length > 0) return byQuote;
  if (atSec === null) return [];
  const i = chunkAt(chunks, atSec);
  return i >= 0 ? [i] : [];
}

/** 발화 조각 번호 → 그 말이 근거로 쓰인 곳들 */
export function citationsByChunk(report: AnalysisReport): Map<number, Citation[]> {
  const out = new Map<number, Citation[]>();
  const chunks = report.transcript ?? [];
  if (chunks.length === 0) return out;

  const add = (indexes: number[], c: Citation) => {
    for (const i of indexes) {
      const list = out.get(i) ?? [];
      if (list.length >= MAX_PER_CHUNK || list.some((x) => x.kind === c.kind && x.label === c.label)) continue;
      out.set(i, [...list, c]);
    }
  };
  const sec = (ts: string | undefined) => (ts && /^\d{1,2}:\d{2}$/.test(ts) ? parseTimestamp(ts) : null);

  // 1) 채점 근거: 영역·세부 기준마다 '근거 장면 시각'
  const rubric = getRubric(report.mode);
  for (const area of rubric.areas) {
    for (const crit of area.criteria) {
      const s = report.scores[area.id]?.[crit.id];
      const at = sec(s?.at);
      if (!s || at === null) continue;
      add(locate(chunks, undefined, at), {
        kind: "rubric",
        label: `${crit.label} ${s.score}점`,
        note: s.evidence || `${area.label} · ${crit.label}`,
        tone: s.score >= 4 ? "good" : s.score <= 2 ? "bad" : "info",
      });
    }
  }

  // 2) 구간 피드백: 인용문(실제로 한 말) → 못 찾으면 구간 시작 시각
  for (const seg of report.segments) {
    add(locate(chunks, seg.quote, sec(seg.start)), {
      kind: "segment",
      label: seg.title,
      note: seg.observation,
      tone: seg.sentiment === "strength" ? "good" : seg.sentiment === "critical" ? "bad" : "warn",
    });
  }

  // 3) 만능틀 탈피 제안: 실제로 한 상투 표현
  for (const alt of report.alternatives) {
    add(locate(chunks, alt.original, sec(alt.at)), {
      kind: "alternative",
      label: "만능틀 표현",
      note: alt.problem,
      tone: "warn",
    });
  }

  // 4) 심층면접: 문항마다 첫 문장(두괄식 판정)
  if (report.mode === "interview") {
    for (const q of report.questions) {
      if (!q.opening?.quote) continue;
      add(locate(chunks, q.opening.quote, sec(q.start)), {
        kind: "opening",
        label: `문항 ${q.number} 첫 문장 · ${q.opening.conclusionFirst ? "두괄식 ○" : "두괄식 ×"}`,
        note: q.opening.note || q.opening.quote,
        tone: q.opening.conclusionFirst ? "good" : "warn",
      });
    }
  }

  return out;
}
