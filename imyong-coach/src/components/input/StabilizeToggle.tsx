"use client";

import { Scale } from "lucide-react";
import { saveStabilize } from "@/lib/modelChoice";
import { useSessionStore } from "@/lib/store";

/** 점수 안정화 — 같은 영상을 두 번 채점해 평균 (값은 ModelPicker가 불러옴) */
export function StabilizeToggle() {
  const stabilize = useSessionStore((s) => s.stabilize);
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={stabilize}
        onChange={(e) => {
          useSessionStore.getState().setStabilize(e.target.checked);
          saveStabilize(e.target.checked);
        }}
        className="mt-0.5 size-4 accent-indigo-600"
      />
      <span>
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-medium text-slate-700">
          <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            <Scale className="size-4 text-indigo-600" aria-hidden /> 점수 안정화
          </span>
          <span className="font-normal text-slate-600">— 같은 영상을 두 번 채점해 평균 내요</span>
        </span>
        <span className="mt-0.5 block text-xs text-slate-500">
          점수가 덜 흔들리고, 두 번의 판단이 크게 갈린 기준을 따로 알려 줘요. 비용은 약 2배, 시간은 조금 더 걸려요.
        </span>
      </span>
    </label>
  );
}
