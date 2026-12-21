"use client";

import { useEffect } from "react";
import { MessageSquarePlus, Plus } from "lucide-react";
import { TextArea } from "@astryxdesign/core/TextArea";
import { MODE_META } from "@/lib/constants";
import { REQUEST_CHIPS, REQUEST_MAX, loadRequests, saveRequest } from "@/lib/requests";
import { touchSetting } from "@/lib/settingsMeta";
import { useSessionStore } from "@/lib/store";

/** AI에게 추가로 요청할 점 (모드별로 이 컴퓨터에 기억, 분석마다 지시문에 덧붙음) */
export function CustomRequestInput() {
  const mode = useSessionStore((s) => s.mode);
  const text = useSessionStore((s) => s.requests[s.mode]);
  const loaded = useSessionStore((s) => s.requestsLoaded);
  const setRequest = useSessionStore((s) => s.setRequest);
  const loadAll = useSessionStore((s) => s.loadRequests);

  useEffect(() => {
    if (!loaded) loadAll(loadRequests());
  }, [loaded, loadAll]);

  const update = (value: string) => {
    const next = value.slice(0, REQUEST_MAX);
    setRequest(mode, next);
    saveRequest(mode, next);
    touchSetting(`requests.${mode}`);
  };
  const add = (chip: string) => {
    if (text.includes(chip)) return;
    update(text.trim() ? `${text.trim()}\n${chip}` : chip);
  };

  return (
    <details className="group" open={Boolean(text.trim())}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-slate-700">
        <MessageSquarePlus className="size-4 text-indigo-600" aria-hidden />
        AI에게 추가로 요청할 점
        <span className="font-normal text-slate-500">
          (선택 · {MODE_META[mode].label}용{text.trim() ? " · 입력됨" : ""})
        </span>
        <span className="ml-auto text-slate-500 transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="mt-2.5 space-y-2">
        <TextArea
          label="AI에게 추가로 요청할 점"
          isLabelHidden
          value={text}
          onChange={update}
          rows={3}
          placeholder="예) 예시 대사는 짧게 써 줘. / 학생 이름은 학생 A·B로 써 줘. / 판서 활용을 특히 자세히 봐 줘."
          description={`분석할 때마다 AI 지시문 끝에 붙어요. 채점표와 근거 원칙은 그대로 지키면서 피드백의 초점·말투·분량·엄격함에 반영돼요. 이 컴퓨터에 ${MODE_META[mode].label}용으로 기억돼요. (${text.length}/${REQUEST_MAX}자)`}
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="예시 요청 넣기">
          {REQUEST_CHIPS[mode].map((chip) => (
            // 예시 문장은 길어서 Astryx 단추로 두면 휴대폰에서 '…'로 잘림(단추 글자는 줄바꿈이 안 됨) → 줄바꿈되는 단추로
            <button
              key={chip}
              type="button"
              disabled={text.includes(chip)}
              onClick={() => add(chip)}
              className="inline-flex min-h-8 max-w-full items-start gap-1.5 rounded-lg px-3 py-1.5 text-left text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {chip}
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}
