import { z } from "zod";
import type { ErrorEvent, StatusEvent } from "@/lib/gemini/events";
import { ENGINE_IDS } from "@/lib/ai/types";
import { LESSON_PLAN_CRITERIA } from "@/lib/lessonPlan/rubric";

/**
 * 인천 교수·학습과정안 작성 연습: 문제와 쓴 과정안(글)을 보내 연습용 점검표로 피드백을 받습니다.
 * 영상이 없어 분석 리포트(타임스탬프 기반)와 따로 두었고, 이 화면의 기록은 이 컴퓨터에 남으며
 * 전체 백업 파일·드라이브 폴더 동기화로 다른 컴퓨터에 옮깁니다 (lessonPlan/merge.ts · folderSync.ts).
 * (브라우저·서버 공용 형식)
 */

export const LESSON_PLAN_MAX_CHARS = 12000;
export const LESSON_PLAN_MAX_PROMPT = 8000;

export const lessonPlanPayloadSchema = z.object({
  model: z.string().max(100).nullable().catch(null),
  engine: z.enum(ENGINE_IDS).optional().catch(undefined),
  /** 시험 문제 (연습할 때 직접 적은 것 — 인천 2차 문제는 비공개) */
  promptText: z.string().max(LESSON_PLAN_MAX_PROMPT).catch(""),
  /** 쓴 교수·학습과정안 */
  planText: z.string().min(1).max(LESSON_PLAN_MAX_CHARS),
  /** 쓰는 데 걸린 시간(초). 모르면 null */
  spentSec: z.number().int().min(0).max(24 * 3600).nullable().catch(null),
  customInstructions: z.string().max(1000).optional().catch(""),
});
export type LessonPlanPayload = z.infer<typeof lessonPlanPayloadSchema>;

export const REQUIREMENT_STATUS = ["met", "partial", "missed"] as const;
export type RequirementStatus = (typeof REQUIREMENT_STATUS)[number];
export const RULE_STATUS = ["ok", "warn", "bad"] as const;
export type RuleStatus = (typeof RULE_STATUS)[number];

const criterionIds = LESSON_PLAN_CRITERIA.map((c) => c.id) as [string, ...string[]];

/**
 * 응답 형식 (속성 순서 = 작성 순서). 기준 id를 어떤 스키마로 받을지만 다름:
 *  - AI 응답: 지금 점검표의 id만 (enum)
 *  - 저장된 연습 기록: 예전 점검표로 저장된 기록도 읽혀야 하므로 아무 문자열
 */
function buildResultSchema(idOf: () => z.ZodType<string>) {
  return z.object({
    requirements: z
      .array(
        z.object({
          requirement: z.string().describe("문제가 요구한 항목·조건 한 가지 (문제 글에서 그대로 옮겨 짧게)"),
          status: z.enum(REQUIREMENT_STATUS).describe("met=충분히 반영, partial=일부만, missed=빠짐"),
          evidence: z.string().describe("과정안에서 그 요구를 반영한 부분을 글자 그대로 인용 (빠졌으면 빈 문자열)"),
          advice: z.string().describe("보완 방법 한 문장 (met이면 빈 문자열)"),
        }),
      )
      .describe("문제가 명시한 요구 조건별 반영 여부 (문제에 요구가 없으면 빈 배열)"),
    scores: z
      .array(
        z.object({
          id: idOf().describe("세부 기준 id (영역.기준)"),
          score: z.number().int().min(1).max(5).describe("1~5점"),
          reason: z.string().describe("점수의 근거 1~2문장 (과정안의 구체적 부분 언급)"),
        }),
      )
      .describe("점검표의 모든 세부 기준 점수"),
    rules: z
      .array(
        z.object({
          rule: z.string().describe("점검한 작성 규정 (예: 개인정보 없음, 요구 가짓수, 강조 기호 없음)"),
          status: z.enum(RULE_STATUS).describe("ok=지킴, warn=확인 필요, bad=어김"),
          note: z.string().describe("근거 한 문장"),
        }),
      )
      .describe("공고의 답안 작성 규정 점검 결과"),
    fixes: z
      .array(
        z.object({
          quote: z.string().describe("과정안에서 고칠 부분을 글자 그대로 인용"),
          problem: z.string().describe("무엇이 문제인지 한 문장"),
          rewrite: z.string().describe("그 부분을 이렇게 고쳐 쓰면 좋다는 예시 (학생 이름은 '학생 A'처럼)"),
          criterion: idOf().describe("관련 세부 기준 id"),
        }),
      )
      .describe("우선순위대로 고쳐 쓸 곳 3~6개"),
    strengths: z.array(z.string()).describe("잘한 점 2~3개 (과정안 인용 포함)"),
    summary: z.string().describe("총평 3~4문장: 강점 → 시급한 보완 2가지 → 다음 연습 목표"),
  });
}

export const lessonPlanResultSchema = buildResultSchema(() => z.enum(criterionIds));
/** 저장된 연습 기록용: 기준 id를 가리지 않음 (점검표가 바뀌기 전 기록 호환) */
export const storedLessonPlanResultSchema = buildResultSchema(() => z.string());
export type LessonPlanResult = z.infer<typeof lessonPlanResultSchema>;

export interface LessonPlanMeta {
  model: string;
  mock: boolean;
  elapsedMs: number;
  usage: { prompt: number | null; output: number | null; thoughts: number | null; total: number | null } | null;
}

/** POST /api/lesson-plan 스트리밍 이벤트 */
export type LessonPlanEvent = StatusEvent | ErrorEvent | { type: "done"; result: LessonPlanResult; meta: LessonPlanMeta };

/** 이 컴퓨터에 남기는 연습 1회 */
export const lessonPlanAttemptSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  /** 지웠던 기록을 백업에서 되살렸을 때만 남김 (동기화에서 삭제 표시보다 최근으로 치기 위함) */
  updatedAt: z.string().min(1).optional().catch(undefined),
  promptText: z.string().max(LESSON_PLAN_MAX_PROMPT),
  planText: z.string().max(LESSON_PLAN_MAX_CHARS),
  spentSec: z.number().int().min(0).nullable(),
  result: storedLessonPlanResultSchema,
  model: z.string().max(100),
  mock: z.boolean(),
});
export type LessonPlanAttempt = z.infer<typeof lessonPlanAttemptSchema>;

export const REQUIREMENT_META: Record<RequirementStatus, { label: string; className: string }> = {
  met: { label: "반영", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  partial: { label: "일부", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  missed: { label: "빠짐", className: "bg-rose-50 text-rose-700 ring-rose-200" },
};
export const RULE_META: Record<RuleStatus, { label: string; className: string }> = {
  ok: { label: "지킴", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  warn: { label: "확인", className: "bg-amber-50 text-amber-800 ring-amber-200" },
  bad: { label: "어김", className: "bg-rose-50 text-rose-700 ring-rose-200" },
};
