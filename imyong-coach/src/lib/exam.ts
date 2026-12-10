import { MAX_VIDEO_SECONDS } from "@/lib/constants";
import type { EvalMode } from "@/lib/schema/report";
import type { TimeLimits } from "@/lib/timeLimits";

/**
 * 실전 모드 — 문제 보기·구상 시간 → 자동 녹화 → 제한 시간에 종료.
 * 심층면접은 구상형만 먼저 보여 주고, 즉답형은 녹화 중에 화면에 띄웁니다.
 */

export interface ExamTimes {
  /** 구상 시간(분) */
  planMin: number;
  /** 수업실연 제한 시간(분) */
  lessonMin: number | null;
  /** 심층면접 구상형·즉답형 답변 시간(분) */
  preparedMin: number | null;
  instantMin: number | null;
}

export const PLAN_PRESETS: Record<EvalMode, number[]> = { demo: [10, 20, 30, 60], interview: [5, 10, 15, 20], share: [5, 10, 20] };
const DEFAULT_TIMES: Record<EvalMode, ExamTimes> = {
  demo: { planMin: 20, lessonMin: 15, preparedMin: null, instantMin: null },
  interview: { planMin: 10, lessonMin: null, preparedMin: 10, instantMin: 5 },
  // 경기 수업설계역량(2026학년도~): 구상형 1문항 답변 5분. 구상실 20분은 수업실연 문항과 함께 쓰는 시간이라 혼자 연습할 땐 10분으로
  share: { planMin: 10, lessonMin: null, preparedMin: 5, instantMin: null },
};

/** 문제의 시간 조건 + 이 컴퓨터에 기억한 구상 시간으로 기본값 */
export function initialTimes(mode: EvalMode, limits: TimeLimits | null | undefined, savedPlanMin: number | null): ExamTimes {
  const d = DEFAULT_TIMES[mode];
  return mode === "demo"
    ? { ...d, planMin: savedPlanMin ?? d.planMin, lessonMin: limits?.lessonMin ?? d.lessonMin }
    : {
        ...d,
        planMin: savedPlanMin ?? d.planMin,
        preparedMin: limits?.preparedMin ?? d.preparedMin,
        instantMin: limits?.instantMin ?? d.instantMin,
      };
}

/** 녹화 제한(초): 수업실연은 실연 시간, 면접은 구상형+즉답형. 프로그램 최대 길이(15분)를 넘지 않게 */
export function recordLimitSec(mode: EvalMode, t: ExamTimes): { sec: number | null; capped: boolean } {
  const min = mode === "demo" ? t.lessonMin : (t.preparedMin ?? 0) + (t.instantMin ?? 0) || null;
  if (!min) return { sec: null, capped: false };
  const sec = Math.round(min * 60);
  return sec > MAX_VIDEO_SECONDS ? { sec: MAX_VIDEO_SECONDS, capped: true } : { sec, capped: false };
}

/** 분석에 넘길 시간 조건 (이 모드 값만) */
export function examTimeLimits(mode: EvalMode, t: ExamTimes): Partial<TimeLimits> {
  return mode === "demo" ? { lessonMin: t.lessonMin } : { preparedMin: t.preparedMin, instantMin: t.instantMin };
}

/**
 * 면접 문항 글을 구상형(구상 시간에 보여 줌)과 즉답형(녹화 중에 보여 줌)으로 나눕니다.
 * '즉답형'이 들어간 첫 줄부터를 즉답형으로 봅니다. 첫 줄부터 즉답형이거나 없으면 나누지 않음.
 */
export function splitInstant(text: string): { prepared: string; instant: string } {
  const lines = text.split(/\r?\n/);
  const i = lines.findIndex((l) => /즉답형/.test(l));
  if (i <= 0) return { prepared: text.trim(), instant: "" };
  return { prepared: lines.slice(0, i).join("\n").trim(), instant: lines.slice(i).join("\n").trim() };
}

/** 무작위로 하나 (방금 뽑은 것은 다른 게 있으면 피함) */
export function pickRandom<T extends { id: string }>(items: T[], avoidId?: string | null, rand: () => number = Math.random): T | null {
  if (items.length === 0) return null;
  const pool = items.length > 1 && avoidId ? items.filter((x) => x.id !== avoidId) : items;
  return pool[Math.floor(rand() * pool.length)] ?? pool[0];
}

/** 초 → "12:05" (음수는 0). 남은 시간은 올림(기본), 지난 시간은 내림(up: true) */
export function clock(sec: number, { up = false }: { up?: boolean } = {}): string {
  const s = Math.max(0, up ? Math.floor(sec) : Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/* ───────────── 이 컴퓨터에 기억 (구상 시간, 자동 종료) — 실패해도 무시 ───────────── */

const PREFS_KEY = "imyong-coach:exam-prefs";
interface ExamPrefs {
  planMin: Partial<Record<EvalMode, number>>;
  autoStop: boolean;
  /** 심층면접 즉답형을 소리로 읽어 주기 */
  readAloud: boolean;
}

export function loadExamPrefs(): ExamPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null") as Partial<ExamPrefs> | null;
    const planMin: ExamPrefs["planMin"] = {};
    for (const m of ["demo", "interview", "share"] as const) {
      const v = raw?.planMin?.[m];
      if (typeof v === "number" && v > 0 && v <= 180) planMin[m] = v;
    }
    return { planMin, autoStop: raw?.autoStop !== false, readAloud: raw?.readAloud !== false };
  } catch {
    return { planMin: {}, autoStop: true, readAloud: true };
  }
}

export function saveExamPrefs(mode: EvalMode, planMin: number, autoStop: boolean, readAloud: boolean) {
  try {
    const prev = loadExamPrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ planMin: { ...prev.planMin, [mode]: planMin }, autoStop, readAloud }));
  } catch {
    /* 사생활 보호 모드 등 */
  }
}

/** 짧은 알림음 (구상 끝·즉답형 제시). 시작 버튼을 누를 때 만든 AudioContext로 재생 */
export function beep(ctx: AudioContext | null, freq = 880, ms = 180, times = 2) {
  if (!ctx) return;
  try {
    void ctx.resume();
    for (let i = 0; i < times; i++) {
      const at = ctx.currentTime + i * (ms / 1000 + 0.12);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + ms / 1000);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + ms / 1000 + 0.02);
    }
  } catch {
    /* 소리는 없어도 화면 안내로 충분 */
  }
}

/* ───────────── 즉답형 읽어 주기 (브라우저·OS의 한국어 음성, 비용 없음) ───────────── */

/** 읽을 글: 줄 앞의 '[즉답형 1]', '즉답형:' 같은 표시는 면접관이 읽지 않으므로 뺌 */
export function speechText(instant: string): string {
  return instant
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[[(<【〈]?\s*즉답형\s*\d*\s*[\])>】〉]?\s*[:.)]?\s*/, "").trim())
    .filter(Boolean)
    .join(" ");
}

/** 한국어 음성 고르기 (이 컴퓨터에 깔린 음성을 먼저 — 인터넷 없이도 읽음) */
export function pickKoreanVoice<V extends { lang: string; localService: boolean }>(voices: V[]): V | null {
  const ko = voices.filter((v) => v.lang?.toLowerCase().replace("_", "-").startsWith("ko"));
  return ko.find((v) => v.localService) ?? ko[0] ?? null;
}

/** 음성 목록은 처음에 비어 있다가 나중에 채워지기도 해서 잠깐 기다림 */
export function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      clearTimeout(timer);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener("voiceschanged", done);
  });
}
