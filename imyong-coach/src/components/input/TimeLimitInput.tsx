"use client";

import { useEffect } from "react";
import { Timer } from "lucide-react";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { TAP_32_BUTTONS } from "@/components/ui/tapTarget";
import { useSessionStore } from "@/lib/store";
import { TIME_PRESETS, loadSavedTimeLimits, saveTimeLimits } from "@/lib/timeLimits";

/** 시간 조건 입력 — 시간 관리 채점의 기준이 됩니다. 마지막 입력값은 이 컴퓨터에 기억합니다. */
export function TimeLimitInput() {
  const mode = useSessionStore((s) => s.mode);
  const t = useSessionStore((s) => s.timeLimits);
  const loaded = useSessionStore((s) => s.timeLimitsLoaded);
  const setTimeLimits = useSessionStore((s) => s.setTimeLimits);

  // 처음 한 번: 이 컴퓨터에 기억해 둔 값 불러오기
  useEffect(() => {
    if (loaded) return;
    setTimeLimits(loadSavedTimeLimits() ?? {}, { loaded: true });
  }, [loaded, setTimeLimits]);

  // 바뀔 때마다 기억
  useEffect(() => {
    if (loaded) saveTimeLimits(t);
  }, [t, loaded]);

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
        <Timer className="size-4 text-indigo-600" aria-hidden />
        시간 조건 <span className="font-normal text-slate-500">(선택 · 시간 관리 채점 기준)</span>
      </p>

      {mode === "demo" ? (
        <MinuteField
          label="수업실연 제한 시간"
          value={t.lessonMin}
          presets={TIME_PRESETS.lesson}
          onChange={(lessonMin) => setTimeLimits({ lessonMin })}
        />
      ) : (
        <>
          {mode === "share" ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-0.5">
                {[
                  { label: "수업설계역량 (구상형 1문항 · 5분)", prepared: 5, instant: null },
                  { label: "수업나눔 (즉답형 · 10분)", prepared: null, instant: 10 },
                ].map((p) => {
                  const on = t.preparedMin === p.prepared && t.instantMin === p.instant;
                  return (
                    <ToggleButton
                      key={p.label}
                      label={p.label}
                      isPressed={on}
                      onPressedChange={() => setTimeLimits({ preparedMin: p.prepared, instantMin: p.instant })}
                    />
                  );
                })}
              </div>
              <span className="text-slate-500">경기도 공고 기준 (2026학년도~ 수업설계역량 · 2024학년도 수업나눔)</span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="rounded-lg bg-slate-100 p-0.5">
                <ToggleButton
                  label="평가원 10분형"
                  isPressed={t.preparedMin === 4 && t.instantMin === 5}
                  onPressedChange={() => setTimeLimits({ preparedMin: 4, instantMin: 5 })}
                />
              </div>
              {/* 단추 글자는 줄바꿈이 안 돼 길면 휴대폰 화면이 가로로 넘치므로, 자세한 시간은 줄바꿈되는 글로 */}
              <span className="min-w-0 flex-1 text-slate-500 basis-48">
                구상형 1문항 4분 · 즉답형 2문항 각 2분 30초 · 지역마다 달라요 (예: 경기 15분)
              </span>
            </div>
          )}
          <MinuteField
            label="구상형 답변 시간"
            hint="구상형 문항 전체 합계"
            value={t.preparedMin}
            presets={TIME_PRESETS.prepared}
            onChange={(preparedMin) => setTimeLimits({ preparedMin })}
          />
          <MinuteField
            label="즉답형 답변 시간"
            hint="즉답형 문항 전체 합계"
            value={t.instantMin}
            presets={TIME_PRESETS.instant}
            onChange={(instantMin) => setTimeLimits({ instantMin })}
          />
        </>
      )}

      <TextArea
        label="시도교육청 조건 메모 (선택)"
        value={t.note}
        onChange={(note) => setTimeLimits({ note })}
        rows={2}
        placeholder={
          mode === "demo"
            ? "예) 구상 60분 후 실연 20분, 판서 가능, 학생 없이 진행"
            : "예) 구상 10분 → 구상형 3문항 답변 10분, 즉답형 1문항은 구상 없이 바로 답변"
        }
      />
    </div>
  );
}

function MinuteField({
  label,
  hint,
  value,
  presets,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  presets: readonly number[];
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      {/* 숫자 칸은 입력을 마치고 칸을 벗어나거나 Enter를 누르면 반영돼요(Astryx NumberInput). 비우면 '정하지 않음' */}
      <NumberInput
        label={label}
        description={hint}
        value={value}
        onChange={(v) => onChange(v !== null && Number.isFinite(v) && v > 0 ? v : null)}
        hasClear
        min={0.01}
        max={180}
        step={0.5}
        units="분"
        placeholder="-"
        width={160}
        controlClassName={TAP_32_BUTTONS}
      />
      <div className="flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-0.5" role="group" aria-label={`${label} 빠른 선택`}>
        {presets.map((p) => (
          <ToggleButton
            key={p}
            label={`${p}분`}
            isPressed={value === p}
            onPressedChange={() => onChange(value === p ? null : p)}
          />
        ))}
      </div>
    </div>
  );
}
