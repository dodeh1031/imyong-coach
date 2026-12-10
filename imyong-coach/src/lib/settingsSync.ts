import { z } from "zod";
import { exemplarSchema, useExemplarStore, type Exemplar } from "@/lib/exemplars";
import { loadRequests, saveRequest } from "@/lib/requests";
import type { EvalMode } from "@/lib/schema/report";
import { readSettingTimes, writeSettingTimes, type SettingKey } from "@/lib/settingsMeta";
import { useSessionStore } from "@/lib/store";

/**
 * 컴퓨터끼리 맞추는 설정: AI 요청 사항, 모범 피드백 예시(사용 여부 포함) — 모드별.
 * 폴더 동기화(imyong-settings.json)와 전체 백업 파일로 옮기며, 항목마다 더 최근에 고친 쪽을 남깁니다.
 */
const MODES: EvalMode[] = ["demo", "interview", "share"];
export const SETTINGS_FILE_NAME = "imyong-settings.json";

export interface SyncedSettings {
  requests: Record<EvalMode, { text: string; updatedAt: string | null }>;
  exemplars: Record<EvalMode, { items: Exemplar[]; on: boolean; updatedAt: string | null }>;
}

const requestEntry = z.object({ text: z.string().max(2000).catch(""), updatedAt: z.string().nullable().catch(null) });
const exemplarEntry = z.object({
  items: z.array(z.unknown()).max(10).catch([]),
  on: z.boolean().catch(true),
  updatedAt: z.string().nullable().catch(null),
});
const empty = (): SyncedSettings => ({
  requests: { demo: { text: "", updatedAt: null }, interview: { text: "", updatedAt: null }, share: { text: "", updatedAt: null } },
  exemplars: {
    demo: { items: [], on: true, updatedAt: null },
    interview: { items: [], on: true, updatedAt: null },
    share: { items: [], on: true, updatedAt: null },
  },
});

/** 파일에서 읽은 값을 검사 (모르는 항목은 빈 값으로) */
export function parseSettings(raw: unknown): SyncedSettings {
  const out = empty();
  const r = (raw && typeof raw === "object" ? raw : {}) as { requests?: Record<string, unknown>; exemplars?: Record<string, unknown> };
  for (const mode of MODES) {
    const req = requestEntry.safeParse(r.requests?.[mode]);
    if (req.success) out.requests[mode] = req.data;
    const ex = exemplarEntry.safeParse(r.exemplars?.[mode]);
    if (ex.success) {
      out.exemplars[mode] = {
        items: ex.data.items.flatMap((x) => {
          const p = exemplarSchema.safeParse(x);
          return p.success ? [p.data] : [];
        }),
        on: ex.data.on,
        updatedAt: ex.data.updatedAt,
      };
    }
  }
  return out;
}

/** 이 컴퓨터의 설정 */
export function readLocalSettings(): SyncedSettings {
  const times = readSettingTimes();
  const requests = loadRequests();
  const ex = useExemplarStore.getState();
  ex.load();
  const st = useExemplarStore.getState();
  const out = empty();
  for (const mode of MODES) {
    out.requests[mode] = { text: requests[mode], updatedAt: times[`requests.${mode}`] ?? null };
    out.exemplars[mode] = { items: st.byMode[mode], on: st.on[mode], updatedAt: times[`exemplars.${mode}`] ?? null };
  }
  return out;
}

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0);

/** 항목마다 더 최근에 고친 쪽. localChanged: 이 컴퓨터에 반영할 것이 있는지 */
export function mergeSettings(local: SyncedSettings, incoming: SyncedSettings): { merged: SyncedSettings; localChanged: boolean } {
  const merged = empty();
  let localChanged = false;
  for (const mode of MODES) {
    const takeReq = time(incoming.requests[mode].updatedAt) > time(local.requests[mode].updatedAt);
    merged.requests[mode] = takeReq ? incoming.requests[mode] : local.requests[mode];
    const takeEx = time(incoming.exemplars[mode].updatedAt) > time(local.exemplars[mode].updatedAt);
    merged.exemplars[mode] = takeEx ? incoming.exemplars[mode] : local.exemplars[mode];
    if (takeReq || takeEx) localChanged = true;
  }
  return { merged, localChanged };
}

/** 합친 설정을 이 컴퓨터에 반영 (동기화 신호는 보내지 않음) */
export function applySettings(s: SyncedSettings) {
  const times = readSettingTimes();
  for (const mode of MODES) {
    saveRequest(mode, s.requests[mode].text);
    useExemplarStore.getState().replace(mode, s.exemplars[mode].items, s.exemplars[mode].on);
    const rk: SettingKey = `requests.${mode}`;
    const ek: SettingKey = `exemplars.${mode}`;
    if (s.requests[mode].updatedAt) times[rk] = s.requests[mode].updatedAt!;
    if (s.exemplars[mode].updatedAt) times[ek] = s.exemplars[mode].updatedAt!;
  }
  writeSettingTimes(times);
  // 입력 화면의 요청 칸도 새 값으로
  useSessionStore.getState().loadRequests(loadRequests());
}

/** 바뀌었는지 비교용 (항목별 고친 시각) */
export function settingsSignature(s: SyncedSettings): string {
  return JSON.stringify(MODES.map((m) => [s.requests[m].updatedAt, s.exemplars[m].updatedAt]));
}

export const hasAnySetting = (s: SyncedSettings) => MODES.some((m) => s.requests[m].updatedAt || s.exemplars[m].updatedAt);

export function buildSettingsFile(s: SyncedSettings): string {
  return JSON.stringify({ app: "imyong-coach", kind: "settings", version: 1, exportedAt: new Date().toISOString(), settings: s }, null, 2);
}

export function parseSettingsFile(text: string): SyncedSettings {
  const raw = JSON.parse(text) as { app?: string; kind?: string; settings?: unknown };
  if (raw?.app !== "imyong-coach" || raw.kind !== "settings") throw new Error("설정 파일 형식이 아닙니다.");
  return parseSettings(raw.settings);
}

/* ───────────── 동기화 폴더 ───────────── */

export async function syncSettingsInFolder(h: FileSystemDirectoryHandle, fail: (msg: string) => Error): Promise<{ updated: boolean; wrote: boolean }> {
  let incoming: SyncedSettings | null = null;
  let remoteSig: string | null = null;
  try {
    const text = await (await (await h.getFileHandle(SETTINGS_FILE_NAME)).getFile()).text();
    try {
      incoming = parseSettingsFile(text);
      remoteSig = settingsSignature(incoming);
    } catch {
      throw fail(
        `폴더의 ${SETTINGS_FILE_NAME} 파일을 읽지 못했어요. 드라이브가 아직 받는 중일 수 있으니 잠시 후 다시 시도하세요 (이 컴퓨터의 설정은 그대로 있어요).`,
      );
    }
  } catch (err) {
    if (!(err instanceof DOMException && err.name === "NotFoundError")) throw err;
  }
  const local = readLocalSettings();
  const { merged, localChanged } = incoming ? mergeSettings(local, incoming) : { merged: local, localChanged: false };
  if (localChanged) applySettings(merged);
  const wrote = (incoming !== null || hasAnySetting(merged)) && settingsSignature(merged) !== remoteSig;
  if (wrote) {
    const w = await (await h.getFileHandle(SETTINGS_FILE_NAME, { create: true })).createWritable();
    await w.write(new Blob([buildSettingsFile(merged)], { type: "application/json" }));
    await w.close();
  }
  return { updated: localChanged, wrote };
}
