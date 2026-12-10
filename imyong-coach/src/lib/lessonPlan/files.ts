import { z } from "zod";
import { HISTORY_FILE_APP, tombstoneSchema, type Tombstone } from "@/lib/history/types";
import { lessonPlanAttemptSchema, type LessonPlanAttempt } from "@/lib/lessonPlan/types";

/** 폴더 동기화 파일: 지도안 연습 기록 + 지운 표시 (분석 기록 파일과 따로, 같은 폴더) */
export const LESSON_PLANS_FILE_NAME = "imyong-lessonplans.json";

export function buildAttemptsFile(attempts: LessonPlanAttempt[], deleted: Tombstone[]): string {
  return JSON.stringify(
    { app: HISTORY_FILE_APP, kind: "lessonplans", version: 1, exportedAt: new Date().toISOString(), attempts, deleted },
    null,
    2,
  );
}

const fileSchema = z.object({
  app: z.literal(HISTORY_FILE_APP),
  kind: z.literal("lessonplans"),
  attempts: z.array(z.unknown()),
  deleted: z.array(z.unknown()).optional(),
});

/** 모르는 형식이면 던지고, 형식이 틀린 기록·표시만 건너뜀 */
export function parseAttemptsFile(text: string): { attempts: LessonPlanAttempt[]; deleted: Tombstone[] } {
  const file = fileSchema.parse(JSON.parse(text));
  return {
    attempts: parseAttempts(file.attempts),
    deleted: (file.deleted ?? []).flatMap((t) => {
      const p = tombstoneSchema.safeParse(t);
      return p.success ? [p.data] : [];
    }),
  };
}

/** 백업·동기화 파일에서 읽은 값 중 형식이 맞는 연습 기록만 */
export function parseAttempts(raw: unknown): LessonPlanAttempt[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((a) => {
    const p = lessonPlanAttemptSchema.safeParse(a);
    return p.success ? [p.data] : [];
  });
}
