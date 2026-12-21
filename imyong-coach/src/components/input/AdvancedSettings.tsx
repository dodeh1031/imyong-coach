"use client";

import clsx from "clsx";
import { ChevronDown, Settings2 } from "lucide-react";
import { ConnectionCheck } from "@/components/input/ConnectionCheck";
import { CustomRequestInput } from "@/components/input/CustomRequestInput";
import { ExemplarManager } from "@/components/input/ExemplarManager";
import { StabilizeToggle } from "@/components/input/StabilizeToggle";
import { useLastCheck } from "@/lib/check/last";
import { useExemplarStore } from "@/lib/exemplars";
import { useSessionStore } from "@/lib/store";
import { useStoredFlag } from "@/lib/useStoredFlag";

const PANEL_ID = "advanced-settings";

type Tone = "on" | "ok" | "warn" | "bad";
const TONE: Record<Tone, string> = {
  on: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  bad: "bg-rose-50 text-rose-700 ring-rose-200",
};

/**
 * 입력 화면 1단계의 자주 쓰지 않는 설정 (점수 안정화 · 연결 점검 · AI 요청 사항 · 모범 예시)
 * 접혀 있어도 지금 켜진 것은 제목 줄에 보여 줌. 접어도 내용은 그대로 두어(숨김) 저장된 값을 계속 불러옴.
 */
export function AdvancedSettings() {
  const [open, setOpen] = useStoredFlag("imyong-coach:advanced-open", false);
  const mode = useSessionStore((s) => s.mode);
  const stabilize = useSessionStore((s) => s.stabilize);
  const hasRequest = useSessionStore((s) => s.requests[s.mode].trim().length > 0);
  const exemplars = useExemplarStore((s) => (s.on[mode] ? s.byMode[mode].length : 0));
  const last = useLastCheck();

  const chips: { label: string; tone: Tone; hint: string }[] = [];
  if (stabilize) chips.push({ label: "점수 안정화", tone: "on", hint: "같은 영상을 두 번 채점해 평균 내요 (채점 비용 약 2배)" });
  if (hasRequest) chips.push({ label: "요청 사항", tone: "on", hint: "AI에게 따로 적어 둔 요청이 있어요" });
  if (exemplars > 0) chips.push({ label: `모범 예시 ${exemplars}개`, tone: "on", hint: "저장해 둔 모범 피드백을 참고해서 채점해요" });
  if (!last) chips.push({ label: "연결 점검 전", tone: "warn", hint: "처음이면 열어서 ‘연결 점검’을 눌러, 키와 모델이 되는지 확인해 보세요" });
  else if (!last.mock)
    chips.push(
      last.ok
        ? { label: "연결 정상", tone: "ok", hint: "마지막 연결 점검에서 문제가 없었어요" }
        : { label: "연결 문제", tone: "bad", hint: "마지막 연결 점검에서 문제가 있었어요. 열어서 다시 점검해 보세요" },
    );

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        className="flex w-full flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl px-1 py-2.5 text-left hover:bg-slate-50 sm:py-1"
      >
        <Settings2 className="size-4 text-slate-500" aria-hidden />
        <span className="text-sm font-medium text-slate-700">고급 설정</span>
        <span className="hidden text-xs text-slate-500 sm:inline">점수 흔들림 줄이기 · 연결 확인 · AI에게 바라는 점 · 모범 예시</span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          {chips.map((c) => (
            <span key={c.label} title={c.hint} className={clsx("rounded-full px-2 py-0.5 text-xs font-medium ring-1", TONE[c.tone])}>
              {c.label}
            </span>
          ))}
          <ChevronDown className={clsx("size-4 text-slate-500 transition-transform", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      <div id={PANEL_ID} hidden={!open} className="mt-3 space-y-4 rounded-xl bg-slate-50/70 p-4 ring-1 ring-slate-100">
        {/* 제목 줄의 작은 표시가 무슨 뜻인지 — 마우스를 못 올리는 터치 화면에서도 읽을 수 있게 글로 */}
        {chips.length > 0 && (
          <ul aria-label="지금 설정 상태" className="space-y-1 text-xs text-slate-600">
            {chips.map((c) => (
              <li key={c.label}>
                <b className="font-semibold text-slate-700">{c.label}</b> — {c.hint}
              </li>
            ))}
          </ul>
        )}
        <StabilizeToggle />
        <ConnectionCheck />
        <div className="border-t border-slate-200/70 pt-4">
          <CustomRequestInput />
        </div>
        <div className="border-t border-slate-200/70 pt-4">
          <ExemplarManager />
        </div>
      </div>
    </div>
  );
}
