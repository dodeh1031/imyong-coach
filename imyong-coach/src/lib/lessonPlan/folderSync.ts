import { mergeTombstones } from "@/lib/history/merge";
import { LESSON_PLANS_FILE_NAME, buildAttemptsFile, parseAttemptsFile } from "@/lib/lessonPlan/files";
import { attemptSignature, planAttemptMerge, pruneAttemptTombstones } from "@/lib/lessonPlan/merge";
import { applySyncedAttempts, lessonPlanTombstones, loadAttempts } from "@/lib/lessonPlan/store";
import type { Tombstone } from "@/lib/history/types";
import type { LessonPlanAttempt } from "@/lib/lessonPlan/types";

/**
 * 지도안 연습 기록 폴더 동기화 (분석 기록 동기화와 같은 폴더, 파일은 imyong-lessonplans.json 하나)
 * 쓰던 글(draft)은 컴퓨터마다 따로라 옮기지 않습니다.
 */
export interface LessonPlanSyncResult {
  added: number;
  updated: number;
  removed: number;
  wrote: boolean;
}

export async function syncLessonPlansInFolder(h: FileSystemDirectoryHandle, fail: (msg: string) => Error): Promise<LessonPlanSyncResult> {
  let incoming: { attempts: LessonPlanAttempt[]; deleted: Tombstone[] } | null = null;
  try {
    const text = await (await (await h.getFileHandle(LESSON_PLANS_FILE_NAME)).getFile()).text();
    try {
      incoming = parseAttemptsFile(text);
    } catch {
      throw fail(
        `폴더의 ${LESSON_PLANS_FILE_NAME} 파일을 읽지 못했어요. 드라이브가 아직 받는 중일 수 있으니 잠시 후 다시 시도하세요. ` +
          "계속 이러면 그 파일의 이름을 바꾸거나 지운 뒤 다시 동기화하세요 (이 컴퓨터의 지도안 기록은 그대로 있어요).",
      );
    }
  } catch (err) {
    if (!(err instanceof DOMException && err.name === "NotFoundError")) throw err;
  }
  const remoteSig = incoming ? attemptSignature(incoming.attempts, incoming.deleted) : null;

  const local = loadAttempts();
  const allTombstones = mergeTombstones(lessonPlanTombstones.load(), incoming?.deleted ?? []);
  const plan = planAttemptMerge(local, incoming?.attempts ?? [], allTombstones);
  const tombstones = pruneAttemptTombstones(plan.merged, allTombstones);
  if (attemptSignature(plan.merged, []) !== attemptSignature(local, [])) applySyncedAttempts(plan.merged);
  lessonPlanTombstones.save(tombstones);

  // 폴더에 아직 파일이 없고 이 컴퓨터에도 기록·지운 표시가 없으면 빈 파일을 만들지 않음
  const hasAnything = incoming !== null || plan.merged.length > 0 || tombstones.length > 0;
  const wrote = hasAnything && attemptSignature(plan.merged, tombstones) !== remoteSig;
  if (wrote) {
    const w = await (await h.getFileHandle(LESSON_PLANS_FILE_NAME, { create: true })).createWritable();
    await w.write(new Blob([buildAttemptsFile(plan.merged, tombstones)], { type: "application/json" }));
    await w.close();
  }
  return { added: plan.added, updated: plan.updated, removed: plan.removed, wrote };
}
