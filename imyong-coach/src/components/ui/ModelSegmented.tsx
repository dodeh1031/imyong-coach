"use client";

import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { TAP_32_BUTTONS } from "@/components/ui/tapTarget";
import { MODEL_OPTIONS } from "@/lib/models";

/** 지도안·구간 연습의 '확인할 모델' 고르기 (입력 화면의 카드형 고르기보다 좁은 자리용) */
export function ModelSegmented({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
      <span className="text-slate-600">모델</span>
      {/* SegmentedControl 안의 단추는 높이 24px라 휴대폰 누르기 기준(32px)에 못 미쳐 감싸는 div로 키움 */}
      <div className={TAP_32_BUTTONS}>
        <SegmentedControl label="확인할 모델" value={value} onChange={onChange}>
          {MODEL_OPTIONS.map((m) => (
            <SegmentedControlItem key={m.id} value={m.id} label={m.label} />
          ))}
        </SegmentedControl>
      </div>
      <span className="text-xs text-slate-500">{MODEL_OPTIONS[0].label}: 권장 · 빠르고 저렴</span>
    </div>
  );
}
