import { z } from "zod";
import { create } from "zustand";
import { MODE_META } from "@/lib/constants";
import type { Alternative, EvalMode, SegmentFeedback } from "@/lib/schema/report";
import { touchSetting } from "@/lib/settingsMeta";

/**
 * 모범 피드백 예시: 리포트에서 선생님이 "이런 피드백이 좋다"고 고른 장면 피드백·대체 표현.
 * 다음 분석 때 AI에게 '문체·구체성·깊이만 참고'하라는 예시로 함께 보냅니다(내용은 옮기지 않음).
 * 모드마다 최대 3개, 이 컴퓨터(localStorage)에 저장합니다.
 */
export const EXEMPLAR_MAX = 3;

const s = (max: number) => z.string().max(max);
export const exemplarSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("segment"),
    id: s(300),
    title: s(200),
    stage: s(80).optional(),
    quote: s(600).optional(),
    observation: s(1200),
    why: s(1200).optional(),
    suggestion: s(1200),
    example: s(1200).optional(),
  }),
  z.object({
    kind: z.literal("alternative"),
    id: s(300),
    context: s(600).optional(),
    original: s(600),
    problem: s(1200),
    alternative: s(1200),
    why: s(1200).optional(),
    ifStuck: s(1200).optional(),
  }),
]);
export type Exemplar = z.infer<typeof exemplarSchema>;

const clip = (v: string | undefined, max: number) => (v ? v.slice(0, max) : undefined);

export function exemplarFromSegment(seg: SegmentFeedback): Exemplar {
  return {
    kind: "segment",
    id: `seg:${seg.title}|${seg.suggestion.slice(0, 60)}`.slice(0, 300),
    title: seg.title.slice(0, 200),
    stage: clip(seg.stage, 80),
    quote: clip(seg.quote, 600),
    observation: seg.observation.slice(0, 1200),
    why: clip(seg.why, 1200),
    suggestion: seg.suggestion.slice(0, 1200),
    example: clip(seg.example, 1200),
  };
}

export function exemplarFromAlternative(alt: Alternative): Exemplar {
  return {
    kind: "alternative",
    id: `alt:${alt.original.slice(0, 80)}|${alt.alternative.slice(0, 60)}`.slice(0, 300),
    context: clip(alt.context, 600),
    original: alt.original.slice(0, 600),
    problem: alt.problem.slice(0, 1200),
    alternative: alt.alternative.slice(0, 1200),
    why: clip(alt.why, 1200),
    ifStuck: clip(alt.ifStuck, 1200),
  };
}

export const exemplarTitle = (e: Exemplar) => (e.kind === "segment" ? e.title : `“${e.original}” → “${e.alternative}”`);

/** AI 지시문에 넣을 예시 블록 (서버에서 사용) */
export function exemplarPromptLines(list: Exemplar[] | undefined, mode: EvalMode): string[] {
  if (!list?.length) return [];
  const altName = MODE_META[mode].alternativeLabel;
  const lines = [
    "[선생님이 고른 좋은 피드백 예시 — 피드백의 문체·구체성·깊이만 참고하세요. 다른 영상에서 나온 내용이므로 그대로 옮기거나 이번 영상의 근거·점수로 쓰지 마세요.]",
  ];
  list.slice(0, EXEMPLAR_MAX).forEach((e, i) => {
    if (e.kind === "segment") {
      const parts = [
        `제목: ${e.title}`,
        e.stage && `단계: ${e.stage}`,
        e.quote && `실제 발화: "${e.quote}"`,
        `관찰: ${e.observation}`,
        e.why && `왜 중요한가: ${e.why}`,
        `개선 방법: ${e.suggestion}`,
        e.example && `그대로 해 보기: ${e.example}`,
      ].filter(Boolean);
      lines.push(`예시 ${i + 1} (구간 피드백) ${parts.join(" / ")}`);
    } else {
      const parts = [
        e.context && `상황: ${e.context}`,
        `기존 표현: "${e.original}"`,
        `바꿔야 하는 이유: ${e.problem}`,
        `추천 ${altName}: "${e.alternative}"`,
        e.why && `왜 더 나은가: ${e.why}`,
        e.ifStuck && `막힐 때: ${e.ifStuck}`,
      ].filter(Boolean);
      lines.push(`예시 ${i + 1} (${altName}) ${parts.join(" / ")}`);
    }
  });
  lines.push("");
  return lines;
}

/* ───────────── 브라우저 저장 (모드별) ───────────── */

const listKey = (mode: EvalMode) => `imyong-coach:exemplars:${mode}`;
const onKey = (mode: EvalMode) => `imyong-coach:exemplars-on:${mode}`;

function read(mode: EvalMode): Exemplar[] {
  try {
    const raw = JSON.parse(localStorage.getItem(listKey(mode)) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((x) => {
      const p = exemplarSchema.safeParse(x);
      return p.success ? [p.data] : [];
    });
  } catch {
    return [];
  }
}
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 불가 — 이번 화면에서만 */
  }
};

interface ExemplarState {
  loaded: boolean;
  byMode: Record<EvalMode, Exemplar[]>;
  on: Record<EvalMode, boolean>;
  load: () => void;
  /** 추가·빼기. 가득 차서 못 넣으면 false */
  toggle: (mode: EvalMode, e: Exemplar) => boolean;
  remove: (mode: EvalMode, id: string) => void;
  setOn: (mode: EvalMode, on: boolean) => void;
  /** 다른 컴퓨터의 설정으로 바꿈 (동기화·불러오기, 고친 시각은 부른 쪽에서) */
  replace: (mode: EvalMode, items: Exemplar[], on: boolean) => void;
}

export const useExemplarStore = create<ExemplarState>()((set, get) => ({
  loaded: false,
  byMode: { demo: [], interview: [], share: [] },
  on: { demo: true, interview: true, share: true },
  load: () => {
    if (get().loaded || typeof window === "undefined") return;
    const onOf = (mode: EvalMode) => {
      try {
        return localStorage.getItem(onKey(mode)) !== "0";
      } catch {
        return true;
      }
    };
    set({
      loaded: true,
      byMode: { demo: read("demo"), interview: read("interview"), share: read("share") },
      on: { demo: onOf("demo"), interview: onOf("interview"), share: onOf("share") },
    });
  },
  toggle: (mode, e) => {
    const cur = get().byMode[mode];
    const exists = cur.some((x) => x.id === e.id);
    if (!exists && cur.length >= EXEMPLAR_MAX) return false;
    const next = exists ? cur.filter((x) => x.id !== e.id) : [...cur, e];
    write(listKey(mode), next);
    set((st) => ({ byMode: { ...st.byMode, [mode]: next } }));
    touchSetting(`exemplars.${mode}`);
    return true;
  },
  remove: (mode, id) => {
    const next = get().byMode[mode].filter((x) => x.id !== id);
    write(listKey(mode), next);
    set((st) => ({ byMode: { ...st.byMode, [mode]: next } }));
    touchSetting(`exemplars.${mode}`);
  },
  setOn: (mode, on) => {
    try {
      localStorage.setItem(onKey(mode), on ? "1" : "0");
    } catch {
      /* 무시 */
    }
    set((st) => ({ on: { ...st.on, [mode]: on } }));
    touchSetting(`exemplars.${mode}`);
  },
  replace: (mode, items, on) => {
    get().load();
    const list = items.slice(0, EXEMPLAR_MAX);
    write(listKey(mode), list);
    try {
      localStorage.setItem(onKey(mode), on ? "1" : "0");
    } catch {
      /* 무시 */
    }
    set((st) => ({ byMode: { ...st.byMode, [mode]: list }, on: { ...st.on, [mode]: on } }));
  },
}));

/** 이번 분석에 보낼 예시 (꺼 두었으면 빈 목록) */
export function exemplarsForAnalysis(mode: EvalMode): Exemplar[] {
  const st = useExemplarStore.getState();
  st.load();
  const now = useExemplarStore.getState();
  return now.on[mode] ? now.byMode[mode] : [];
}
