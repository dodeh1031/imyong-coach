import { MODE_META } from "@/lib/constants";
import type { PracticeTarget } from "@/lib/practice/types";
import type { Rubric } from "@/lib/rubrics";
import type { Alternative, EvalMode, SegmentFeedback } from "@/lib/schema/report";

/** 리포트의 장면 → 다시 연습할 대상 */

export function criterionLabelOf(rubric: Rubric, ref: string | undefined): string | undefined {
  if (!ref) return undefined;
  const [a, c] = ref.split(".");
  const area = rubric.areas.find((x) => x.id === a);
  const crit = area?.criteria.find((x) => x.id === c);
  return area && crit ? `${area.label} · ${crit.label}` : undefined;
}

export function segmentTarget(seg: SegmentFeedback, rubric: Rubric): PracticeTarget {
  return {
    key: `seg:${seg.start}-${seg.end}`,
    kind: "segment",
    label: seg.title || `구간 ${seg.start}`,
    at: seg.start,
    end: seg.end,
    stage: seg.stage || undefined,
    criterion: seg.criterion || undefined,
    criterionLabel: criterionLabelOf(rubric, seg.criterion),
    original: seg.quote ?? "",
    feedback: [seg.observation, seg.why].filter(Boolean).join(" "),
    suggestion: seg.suggestion,
    example: seg.example || undefined,
  };
}

export function alternativeTarget(alt: Alternative, mode: EvalMode): PracticeTarget {
  const variants = alt.variants?.map((v) => (v.label ? `${v.label}: ${v.text}` : v.text)).join(" / ");
  return {
    key: `alt:${alt.at}:${alt.original.slice(0, 16)}`,
    kind: "alternative",
    label: `${MODE_META[mode].alternativeLabel} ${alt.at}`,
    at: alt.at,
    stage: alt.context || undefined,
    original: alt.original,
    feedback: alt.problem,
    suggestion: [alt.alternative, alt.ifStuck && `막히면: ${alt.ifStuck}`].filter(Boolean).join(" "),
    example: [alt.alternative, variants].filter(Boolean).join(" / ") || undefined,
  };
}

