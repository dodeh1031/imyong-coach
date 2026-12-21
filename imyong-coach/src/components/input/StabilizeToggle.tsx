"use client";

import { Scale } from "lucide-react";
import { Switch } from "@astryxdesign/core/Switch";
import { saveStabilize } from "@/lib/modelChoice";
import { useSessionStore } from "@/lib/store";

/** 점수 안정화 — 같은 영상을 두 번 채점해 평균 (값은 ModelPicker가 불러옴) */
export function StabilizeToggle() {
  const stabilize = useSessionStore((s) => s.stabilize);
  return (
    <Switch
      label="점수 안정화 — 같은 영상을 두 번 채점해 평균 내요"
      labelIcon={<Scale className="size-4 text-indigo-600" aria-hidden />}
      description="점수가 덜 흔들리고, 두 번의 판단이 크게 갈린 기준을 따로 알려 줘요. Gemini로 바로 분석하면 영상을 두 번 보내 비용이 약 2배, 다른 채점 엔진을 고르면 영상 인식은 한 번만 하고 채점만 두 번 해서 채점 비용만 2배예요."
      value={stabilize}
      onChange={(checked) => {
        useSessionStore.getState().setStabilize(checked);
        saveStabilize(checked);
      }}
    />
  );
}
