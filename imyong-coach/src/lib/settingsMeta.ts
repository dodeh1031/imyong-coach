import { create } from "zustand";

/**
 * 컴퓨터끼리 맞추는 설정(AI 요청 사항·모범 피드백 예시)의 '마지막으로 고친 시각'.
 * 합칠 때 항목마다 더 최근에 고친 쪽을 남깁니다. 다른 모듈이 서로를 불러오지 않도록 따로 둠.
 */
export type SettingKey =
  | "requests.demo"
  | "requests.interview"
  | "requests.share"
  | "exemplars.demo"
  | "exemplars.interview"
  | "exemplars.share";

const META_KEY = "imyong-coach:settings-updated";

export function readSettingTimes(): Partial<Record<SettingKey, string>> {
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) ?? "{}");
    return raw && typeof raw === "object" ? (raw as Partial<Record<SettingKey, string>>) : {};
  } catch {
    return {};
  }
}

export function writeSettingTimes(times: Partial<Record<SettingKey, string>>) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(times));
  } catch {
    /* 저장 불가 — 동기화 때 이 컴퓨터 설정이 우선되지 않을 뿐 */
  }
}

/** 이 컴퓨터에서 설정을 고친 횟수 — 폴더 자동 동기화 신호 */
export const useSettingsRevision = create<{ revision: number }>(() => ({ revision: 0 }));

/** 사용자가 설정을 고쳤을 때 (동기화로 받은 변경에는 부르지 않음) */
export function touchSetting(key: SettingKey) {
  writeSettingTimes({ ...readSettingTimes(), [key]: new Date().toISOString() });
  useSettingsRevision.setState((s) => ({ revision: s.revision + 1 }));
}
