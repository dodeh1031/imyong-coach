import clsx from "clsx";
import { ListOrdered } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { TimestampButton } from "@/components/report/TimestampButton";
import { FLOW_STATUS_META } from "@/lib/constants";
import { DEMO_FLOW_CHECKLIST, type FlowStatus } from "@/lib/rubrics/demo";
import type { FlowCheckResult } from "@/lib/schema/report";

/** 수업 흐름 점검 (초등특수 수업실연 평가 체크리스트: 도입–전개–정리 ○△×) */
export function FlowChecklistCard({ checklist }: { checklist: Record<string, FlowCheckResult> }) {
  const all = Object.values(checklist);
  const count = (s: FlowStatus) => all.filter((r) => r.status === s).length;

  return (
    <Card>
      <CardHeader
        icon={ListOrdered}
        title="수업 흐름 점검"
        description={`초등특수 수업실연 평가 체크리스트 · ○ 했음 ${count("done")} · △ 부분적으로 ${count("partial")} · × 빠짐 ${count("missing")}`}
      />
      <div className="divide-y divide-slate-100">
        {DEMO_FLOW_CHECKLIST.map((group) => {
          const rows = group.items.map((item) => ({ item, result: checklist[item.id] }));
          const allNa = rows.every(({ result }) => !result || result.status === "na");
          const missing = rows.filter(({ result }) => result?.status === "missing").length;
          return (
            <details key={group.id} open={!allNa} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 bg-slate-50/70 px-5 py-2.5 text-sm font-semibold">
                {group.label}
                {allNa ? (
                  <span className="text-xs font-normal text-slate-500">해당 없음</span>
                ) : (
                  missing > 0 && <span className="text-xs font-medium text-rose-600">빠짐 {missing}</span>
                )}
                <span className="ml-auto text-slate-500 transition-transform group-open:rotate-90" aria-hidden>
                  ›
                </span>
              </summary>
              <ul className="divide-y divide-slate-50">
                {rows.map(({ item, result }) => {
                  const status: FlowStatus = result?.status ?? "na";
                  const meta = FLOW_STATUS_META[status];
                  return (
                    <li key={item.id} className="flex items-start gap-3 px-5 py-2.5">
                      <span
                        className={clsx("w-5 shrink-0 text-center text-lg font-bold leading-6", meta.className)}
                        aria-label={meta.label}
                        title={meta.label}
                      >
                        {meta.mark}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={clsx("text-sm", status === "na" ? "text-slate-500" : "text-slate-800")}>{item.label}</p>
                        {result?.note && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{result.note}</p>}
                      </div>
                      {result && <TimestampButton start={result.at} />}
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </div>
    </Card>
  );
}
