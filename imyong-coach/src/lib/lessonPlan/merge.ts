import { mergeTombstones } from "@/lib/history/merge";
import type { Tombstone } from "@/lib/history/types";
import type { LessonPlanAttempt } from "@/lib/lessonPlan/types";

/**
 * 두 컴퓨터의 지도안 연습 기록 합치기 (순수 함수 — 저장은 store/folderSync가 함)
 *  - 연습 기록은 한 번 만들면 고치지 않으므로 같은 id는 같은 기록. 더 최근 사본(updatedAt)이 있으면 그것을 남김
 *  - 지운 표시(tombstone)가 그 기록의 마지막 시각 이상이면 삭제가 이김 (분석 기록과 같은 규칙)
 *  - 합친 뒤 최근 순으로 MAX_ATTEMPTS개만 남김. 두 컴퓨터가 같은 규칙으로 자르므로 같은 결과로 맞춰짐
 */
export const MAX_ATTEMPTS = 20;

const time = (iso: string | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? 0 : t;
};

/** 기록을 마지막으로 만들거나 되살린 시각 (ms) */
export const attemptTime = (a: LessonPlanAttempt) => Math.max(time(a.createdAt), time(a.updatedAt));

/** 최근에 만든 연습이 먼저 (같은 시각이면 id로 정해 두 컴퓨터가 같은 순서) */
export const byNewest = (a: LessonPlanAttempt, b: LessonPlanAttempt) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

export interface AttemptMergePlan {
  /** 합친 결과 (최근 순, 최대 limit개) */
  merged: LessonPlanAttempt[];
  /** 이 컴퓨터에 새로 들어오는 기록 */
  added: number;
  /** 더 최근 사본으로 바뀌는 기록 */
  updated: number;
  /** 다른 컴퓨터에서 지워서 이 컴퓨터에서도 지우는 기록 */
  removed: number;
}

export function planAttemptMerge(
  local: LessonPlanAttempt[],
  incoming: LessonPlanAttempt[],
  tombstones: Tombstone[] = [],
  limit = MAX_ATTEMPTS,
): AttemptMergePlan {
  const deletedAt = new Map(mergeTombstones(tombstones).map((t) => [t.id, time(t.deletedAt)]));
  const localById = new Map(local.map((a) => [a.id, a]));
  const best = new Map(localById);
  for (const a of incoming) {
    const cur = best.get(a.id);
    if (!cur || attemptTime(a) > attemptTime(cur)) best.set(a.id, a);
  }

  let removed = 0;
  const alive: LessonPlanAttempt[] = [];
  for (const [id, a] of best) {
    const gone = deletedAt.get(id);
    if (gone !== undefined && gone >= attemptTime(a)) {
      if (localById.has(id)) removed++;
      continue;
    }
    alive.push(a);
  }
  const merged = alive.sort(byNewest).slice(0, limit);

  let added = 0;
  let updated = 0;
  for (const a of merged) {
    const cur = localById.get(a.id);
    if (!cur) added++;
    else if (a !== cur) updated++;
  }
  return { merged, added, updated, removed };
}

/** 삭제 뒤에 되살린(더 최근) 기록의 삭제 표시는 지움 */
export function pruneAttemptTombstones(attempts: LessonPlanAttempt[], tombstones: Tombstone[]): Tombstone[] {
  const alive = new Map(attempts.map((a) => [a.id, attemptTime(a)]));
  return tombstones.filter((t) => !(alive.has(t.id) && alive.get(t.id)! > time(t.deletedAt)));
}

/** 파일 내용이 바뀌었는지 판단하는 요약 (기록별 시각 + 삭제 표시) */
export function attemptSignature(attempts: LessonPlanAttempt[], tombstones: Tombstone[]): string {
  const items = attempts.map((a) => `${a.id}@${attemptTime(a)}`).sort();
  const dels = mergeTombstones(tombstones).map((t) => `${t.id}@${time(t.deletedAt)}`);
  return JSON.stringify([items, dels]);
}
