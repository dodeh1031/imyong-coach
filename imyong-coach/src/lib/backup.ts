import { markBackupDone } from "@/lib/backupReminder";
import { timeStamp } from "@/lib/format";
import { HISTORY_FILE_APP, type HistoryRecord } from "@/lib/history/types";
import { parseAttempts } from "@/lib/lessonPlan/files";
import { importAttempts, loadAttempts } from "@/lib/lessonPlan/store";
import * as problemsDb from "@/lib/problems/db";
import { sha256Hex } from "@/lib/problems/files";
import { planProblemMerge } from "@/lib/problems/merge";
import { problemTombstones, useProblemsStore } from "@/lib/problems/store";
import { problemSchema, type Problem } from "@/lib/problems/types";
import { downloadBlob } from "@/lib/saveFile";
import { useSettingsRevision } from "@/lib/settingsMeta";
import { applySettings, mergeSettings, parseSettings, readLocalSettings } from "@/lib/settingsSync";

/**
 * 전체 백업 파일 = 분석 기록 + 문제 보관함(문제지 파일 포함) + 설정(요청 사항·모범 예시) + 지도안 연습 기록.
 * 예전 형식(기록만)과 같은 파일 종류라, 예전 버전에서 불러와도 기록은 그대로 읽힙니다.
 */

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(data: string, type: string): Blob {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function buildFullBackup(records: HistoryRecord[]): Promise<string> {
  const store = useProblemsStore.getState();
  await store.load();
  const problems = useProblemsStore.getState().problems;
  const metas = new Map(problems.flatMap((p) => p.attachments).map((a) => [a.hash, a]));
  const blobs = await problemsDb.getFiles([...metas.keys()]).catch(() => new Map<string, Blob>());
  const problemFiles: Record<string, { type: string; data: string }> = {};
  for (const [hash, blob] of blobs) problemFiles[hash] = { type: metas.get(hash)?.type || blob.type, data: await blobToBase64(blob) };
  return JSON.stringify(
    {
      app: HISTORY_FILE_APP,
      kind: "history",
      version: 1,
      exportedAt: new Date().toISOString(),
      records: records.map((r) => ({ ...r, hasVideo: false })),
      problems,
      problemFiles,
      settings: readLocalSettings(),
      lessonPlanAttempts: loadAttempts(),
    },
    null,
    2,
  );
}

export async function downloadFullBackup(records: HistoryRecord[]) {
  downloadBlob(new Blob([await buildFullBackup(records)], { type: "application/json" }), `imyong-history-${timeStamp()}.json`);
  markBackupDone(); // 백업 알림이 마지막 백업 시각을 알 수 있게
}

export interface BackupExtrasResult {
  problemsAdded: number;
  problemsUpdated: number;
  /** 문제지 파일이 빠져 있어 건너뛴 문제 */
  problemsSkipped: number;
  settingsUpdated: boolean;
  /** 지도안(인천) 연습 기록: 새로 들어온 것 · 더 최근 사본으로 바뀐 것 */
  lessonPlansAdded: number;
  lessonPlansUpdated: number;
}

/**
 * 백업 파일의 보관함·설정 불러오기 (기록은 따로 importRecords로).
 * 지웠던 문제도 파일에 있으면 되살리고(기록과 같은 규칙), 설정은 항목마다 더 최근 것을 남깁니다.
 */
export async function importBackupExtras(text: string): Promise<BackupExtrasResult> {
  const result: BackupExtrasResult = { problemsAdded: 0, problemsUpdated: 0, problemsSkipped: 0, settingsUpdated: false, lessonPlansAdded: 0, lessonPlansUpdated: 0 };
  let raw: { problems?: unknown; problemFiles?: unknown; settings?: unknown; lessonPlanAttempts?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    return result;
  }

  if (Array.isArray(raw.problems) && raw.problems.length) {
    const incoming = raw.problems.flatMap((p) => {
      const parsed = problemSchema.safeParse(p);
      return parsed.success ? [parsed.data as Problem] : [];
    });
    const files = (raw.problemFiles && typeof raw.problemFiles === "object" ? raw.problemFiles : {}) as Record<string, { type?: string; data?: string }>;
    const store = useProblemsStore.getState();
    await store.load();
    const plan = planProblemMerge(useProblemsStore.getState().problems, incoming);
    const blobs = new Map<string, Blob>();
    const ready: Problem[] = [];
    for (const p of [...plan.add, ...plan.update]) {
      const missing = await problemsDb.missingFiles(p.attachments.map((a) => a.hash));
      let ok = true;
      for (const hash of missing) {
        const f = files[hash];
        if (!f?.data) {
          ok = false;
          break;
        }
        const blob = base64ToBlob(f.data, f.type ?? "");
        if ((await sha256Hex(blob)) !== hash) {
          ok = false;
          break;
        }
        blobs.set(hash, blob);
      }
      if (ok) ready.push(p);
      else result.problemsSkipped++;
    }
    const readyIds = new Set(ready.map((p) => p.id));
    const add = plan.add.filter((p) => readyIds.has(p.id));
    const update = plan.update.filter((p) => readyIds.has(p.id));
    if (add.length || update.length) {
      // 지웠던 문제를 되살리는 경우: 삭제 표시를 지우고 '방금 고침'으로 남겨 동기화에서도 유지
      const deleted = new Set(problemTombstones.load().map((t) => t.id));
      const now = new Date().toISOString();
      const restoredIds = add.filter((p) => deleted.has(p.id)).map((p) => p.id);
      await store.importMerge(
        { add: add.map((p) => (deleted.has(p.id) ? { ...p, updatedAt: now } : p)), update, remove: [] },
        blobs,
      );
      problemTombstones.forget(restoredIds);
    }
    result.problemsAdded = add.length;
    result.problemsUpdated = update.length;
  }

  if (raw.settings) {
    const { merged, localChanged } = mergeSettings(readLocalSettings(), parseSettings(raw.settings));
    if (localChanged) {
      applySettings(merged);
      useSettingsRevision.setState((s) => ({ revision: s.revision + 1 }));
      result.settingsUpdated = true;
    }
  }

  if (Array.isArray(raw.lessonPlanAttempts) && raw.lessonPlanAttempts.length) {
    const { added, updated } = importAttempts(parseAttempts(raw.lessonPlanAttempts));
    result.lessonPlansAdded = added;
    result.lessonPlansUpdated = updated;
  }
  return result;
}
