import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { createTombstoneList } from "@/lib/history/tombstones";
import { MAX_ATTEMPTS, byNewest, planAttemptMerge } from "@/lib/lessonPlan/merge";
import { lessonPlanAttemptSchema, type LessonPlanAttempt } from "@/lib/lessonPlan/types";

/**
 * 교수·학습과정안 연습의 이 컴퓨터 저장소 (localStorage).
 *  - draft: 쓰는 중인 글·시간 (새로고침·실수로 창을 닫아도 이어서 쓰기). 컴퓨터마다 따로이며 옮기지 않음
 *  - attempts: 피드백까지 받은 연습 기록 (최근 20개). 전체 백업·드라이브 폴더 동기화로 옮김
 * 영상 기록(IndexedDB)과는 따로 두었습니다.
 */
const DRAFT_KEY = "imyong.lessonPlan.draft.v1";
const ATTEMPTS_KEY = "imyong.lessonPlan.attempts.v1";
export { MAX_ATTEMPTS };

/** 지운 연습 기록 표시 — 폴더 동기화 때 다른 컴퓨터에 남은 같은 기록을 지우고, 지운 기록이 되살아나지 않게 함 */
export const lessonPlanTombstones = createTombstoneList("imyong-coach:lessonplan-deleted");

/**
 * 연습 기록이 바뀐 횟수.
 *  - revision: 어떤 이유로든 바뀜 (화면 목록 새로 읽기용)
 *  - localRevision: 이 컴퓨터에서 직접 바꿈 (저장·지우기·백업 불러오기) — 폴더 자동 동기화 신호. 동기화로 받은 변경에는 올리지 않음
 */
export const useLessonPlanRevision = create<{ revision: number; localRevision: number }>(() => ({ revision: 0, localRevision: 0 }));

const bump = (local: boolean) =>
  useLessonPlanRevision.setState((s) => ({ revision: s.revision + 1, localRevision: s.localRevision + (local ? 1 : 0) }));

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
    .sort(byNewest)
    .slice(0, MAX_ATTEMPTS);
}

/** 화면용: 이 컴퓨터에 남은 지도안 연습 기록 수 (서버 렌더링 때는 0, 바뀌면 다시 읽음) */
let countedRaw: string | null | undefined;
let countedValue = 0;
function snapshotCount(): number {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(ATTEMPTS_KEY);
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
  if (raw !== countedRaw) {
    countedRaw = raw;
    countedValue = loadAttempts().length; // 같은 값이면 다시 해석하지 않음
  }
  return countedValue;
}
export const useLessonAttemptCount = () =>
  useSyncExternalStore((onChange) => useLessonPlanRevision.subscribe(onChange), snapshotCount, () => 0);

export function addAttempt(a: LessonPlanAttempt): boolean {
  const ok = write(ATTEMPTS_KEY, [a, ...loadAttempts().filter((x) => x.id !== a.id)].sort(byNewest).slice(0, MAX_ATTEMPTS));
  if (ok) bump(true);
  return ok;
}

export function removeAttempt(id: string): boolean {
  const ok = write(ATTEMPTS_KEY, loadAttempts().filter((a) => a.id !== id));
  if (ok) {
    lessonPlanTombstones.add(id);
    bump(true);
  }
  return ok;
}

/** 폴더 동기화로 합친 결과를 그대로 저장 (동기화 신호는 보내지 않음) */
export function applySyncedAttempts(list: LessonPlanAttempt[]): boolean {
  const ok = write(ATTEMPTS_KEY, [...list].sort(byNewest).slice(0, MAX_ATTEMPTS));
  if (ok) bump(false);
  return ok;
}

/**
 * 백업 파일의 연습 기록 불러오기. 이 컴퓨터에서 지웠던 기록도 파일에 있으면 되살림:
 * 지운 표시를 없애고 '방금 되살림'(updatedAt)으로 남겨 동기화에서도 유지.
 */
export function importAttempts(incoming: LessonPlanAttempt[]): { added: number; updated: number } {
  const local = loadAttempts();
  const plan = planAttemptMerge(local, incoming);
  if (plan.added + plan.updated === 0) return { added: 0, updated: 0 };
  const localIds = new Set(local.map((a) => a.id));
  const deleted = new Set(lessonPlanTombstones.load().map((t) => t.id));
  const restored = plan.merged.filter((a) => !localIds.has(a.id) && deleted.has(a.id)).map((a) => a.id);
  const now = new Date().toISOString();
  const merged = plan.merged.map((a) => (restored.includes(a.id) ? { ...a, updatedAt: now } : a));
  if (!write(ATTEMPTS_KEY, merged)) return { added: 0, updated: 0 };
  lessonPlanTombstones.forget(restored);
  bump(true);
  return { added: plan.added, updated: plan.updated };
}
