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
      description="점수가 덜 흔들리고, 두 번의 판단이 크게 갈린 기준을 따로 알려 줘요. 비용은 약 2배, 시간은 조금 더 걸려요."
      value={stabilize}
      onChange={(checked) => {
        useSessionStore.getState().setStabilize(checked);
        saveStabilize(checked);
      }}
    />
  );
}
