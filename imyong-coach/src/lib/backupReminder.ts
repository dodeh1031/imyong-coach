import { useSyncExternalStore } from "react";
import type { HistoryRecord } from "@/lib/history/types";

/**
 * 백업 알림 — 분석 기록은 이 컴퓨터의 브라우저에만 저장되므로, 드라이브 폴더 동기화도 백업도 안 하고 있으면 가끔 알려 줍니다.
 * 너무 자주 나오지 않게: 처음엔 기록이 7일 넘게 쌓였을 때, 백업한 뒤에는 30일 넘게 지나고 새 기록이 생겼을 때만.
 */
const LAST_KEY = "imyong-coach:last-backup";
const SNOOZE_KEY = "imyong-coach:backup-snooze";
const EVENT = "imyong-backup-reminder";
const DAY = 24 * 60 * 60 * 1000;

export const FIRST_AFTER_DAYS = 7;
export const REPEAT_AFTER_DAYS = 30;
export const SNOOZE_DAYS = 7;

export interface ReminderInput {
  records: Pick<HistoryRecord, "createdAt">[];
  /** 폴더 동기화를 연결해 두었는지 (연결되어 있으면 이미 안전) */
  folderConnected: boolean;
  /** 마지막 전체 백업 시각(ISO). 한 번도 안 했으면 빈 문자열 */
  lastBackup: string;
  /** 이 시각(ISO)까지는 알리지 않음. 없으면 빈 문자열 */
  snoozeUntil: string;
  now: number;
}

export type Reminder = { kind: "never"; days: number } | { kind: "stale"; days: number } | null;

export function backupReminder({ records, folderConnected, lastBackup, snoozeUntil, now }: ReminderInput): Reminder {
  if (records.length === 0 || folderConnected) return null;
  const snooze = Date.parse(snoozeUntil);
  if (Number.isFinite(snooze) && snooze > now) return null;
  const times = records.map((r) => Date.parse(r.createdAt)).filter((t) => Number.isFinite(t));
  if (times.length === 0) return null;
  const last = Date.parse(lastBackup);
  if (!Number.isFinite(last)) {
    const days = Math.floor((now - Math.min(...times)) / DAY);
    return days >= FIRST_AFTER_DAYS ? { kind: "never", days } : null;
  }
  const days = Math.floor((now - last) / DAY);
  return days >= REPEAT_AFTER_DAYS && Math.max(...times) > last ? { kind: "stale", days } : null;
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 사생활 보호 모드 등 — 이번 화면에서는 알림만 다시 나올 수 있음 */
  }
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}

/** 전체 백업 파일을 저장했을 때 부름 */
export function markBackupDone() {
  write(LAST_KEY, new Date().toISOString());
}
/** '나중에' — 일주일 동안 알리지 않음 */
export function snoozeBackupReminder() {
  write(SNOOZE_KEY, new Date(Date.now() + SNOOZE_DAYS * DAY).toISOString());
}

export function useBackupInfo(): { lastBackup: string; snoozeUntil: string } {
  const lastBackup = useSyncExternalStore(subscribe, () => read(LAST_KEY), () => "");
  const snoozeUntil = useSyncExternalStore(subscribe, () => read(SNOOZE_KEY), () => "");
  return { lastBackup, snoozeUntil };
}
