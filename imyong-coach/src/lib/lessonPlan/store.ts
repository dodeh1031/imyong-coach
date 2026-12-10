import { lessonPlanAttemptSchema, type LessonPlanAttempt } from "@/lib/lessonPlan/types";

/**
 * 교수·학습과정안 연습의 이 컴퓨터 저장소 (localStorage).
 *  - draft: 쓰는 중인 글·시간 (새로고침·실수로 창을 닫아도 이어서 쓰기)
 *  - attempts: 피드백까지 받은 연습 기록 (최근 20개)
 * 영상 기록(IndexedDB·폴더 동기화)과는 따로 두었습니다.
 */
const DRAFT_KEY = "imyong.lessonPlan.draft.v1";
const ATTEMPTS_KEY = "imyong.lessonPlan.attempts.v1";
export const MAX_ATTEMPTS = 20;

export interface LessonPlanDraft {
  promptText: string;
  planText: string;
  /** 지금까지 쓴 시간(초) */
  elapsedSec: number;
  savedAt: string;
}

export const EMPTY_DRAFT: LessonPlanDraft = { promptText: "", planText: "", elapsedSec: 0, savedAt: "" };

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false; // 저장 공간 부족·사생활 보호 모드
  }
}

export function loadDraft(): LessonPlanDraft {
  const d = read<Partial<LessonPlanDraft>>(DRAFT_KEY);
  if (!d || typeof d !== "object") return EMPTY_DRAFT;
  return {
    promptText: typeof d.promptText === "string" ? d.promptText : "",
    planText: typeof d.planText === "string" ? d.planText : "",
    elapsedSec: typeof d.elapsedSec === "number" && d.elapsedSec >= 0 ? Math.floor(d.elapsedSec) : 0,
    savedAt: typeof d.savedAt === "string" ? d.savedAt : "",
  };
}

export function saveDraft(d: Omit<LessonPlanDraft, "savedAt">): boolean {
  return write(DRAFT_KEY, { ...d, savedAt: new Date().toISOString() });
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
}

export function loadAttempts(): LessonPlanAttempt[] {
  const raw = read<unknown[]>(ATTEMPTS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((a) => lessonPlanAttemptSchema.safeParse(a))
    .flatMap((p) => (p.success ? [p.data] : []))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_ATTEMPTS);
}

export function addAttempt(a: LessonPlanAttempt): boolean {
  return write(ATTEMPTS_KEY, [a, ...loadAttempts().filter((x) => x.id !== a.id)].slice(0, MAX_ATTEMPTS));
}

export function removeAttempt(id: string): boolean {
  return write(ATTEMPTS_KEY, loadAttempts().filter((a) => a.id !== id));
}
