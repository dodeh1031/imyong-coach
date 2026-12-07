"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Card, CardHeader } from "@/components/ui/Card";
import { Delta } from "@/components/history/Delta";
import {
  WEAK_MAX,
  buildCriterionTrend,
  sortTrendRows,
  trendHighlights,
  type CriterionTrendRow,
  type TrendSort,
} from "@/lib/history/criterionTrend";
import type { HistoryRecord } from "@/lib/history/types";
import type { Rubric } from "@/lib/rubrics";

/*
 * 1~5점 칸 색: 3점(보통)을 회색 가운데로 두고 낮으면 빨강, 높으면 파랑 (발산형 2단계씩).
 * 칸 안에 숫자를 함께 적어 색만으로 구분하지 않음. 진한 칸은 흰 글자(대비 4.9:1).
 */
const CELL: Record<number, { bg: string; text: string; label: string }> = {
  1: { bg: "#cf3637", text: "#ffffff", label: "매우 미흡" },
  2: { bg: "#f9c9c9", text: "#0f172a", label: "미흡" },
  3: { bg: "#efefef", text: "#334155", label: "보통" },
  4: { bg: "#b6d5f8", text: "#0f172a", label: "우수" },
  5: { bg: "#2370cd", text: "#ffffff", label: "매우 우수" },
};

const WINDOWS = [
  { id: 5, label: "최근 5회" },
  { id: 8, label: "최근 8회" },
  { id: 0, label: "전체" },
] as const;

const SORTS: { id: TrendSort; label: string }[] = [
  { id: "rubric", label: "채점표 순서" },
  { id: "weakFirst", label: "최근 점수 낮은 순" },
  { id: "change", label: "변화 큰 순" },
];

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });

interface Tip {
  row: CriterionTrendRow;
  col: number;
  left: number;
  top: number;
}

/** 세부 기준 × 회차 점수표. 칸에 올리면 AI 근거, 누르면 그 기록을 엽니다. */
export function CriterionTrendCard({
  rubric,
  records,
  rounds,
  onOpen,
}: {
  rubric: Rubric;
  /** 이 모드의 기록 (오래된 것 → 최근) */
  records: HistoryRecord[];
  /** records와 같은 순서의 회차 번호 */
  rounds: number[];
  onOpen: (id: string) => void;
}) {
  const [windowSize, setWindowSize] = useState<number>(8);
  const [sort, setSort] = useState<TrendSort>("rubric");
  const [tip, setTip] = useState<Tip | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // 창 크기가 바뀌면 툴팁 위치가 어긋나므로 닫기
  useEffect(() => {
    const close = () => setTip(null);
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, []);

  const start = windowSize > 0 ? Math.max(0, records.length - windowSize) : 0;
  const visible = records.slice(start);
  const visibleRounds = rounds.slice(start);
  const trend = buildCriterionTrend(rubric, visible);
  const rows = sortTrendRows(trend, sort);
  const hl = trendHighlights(trend);
  const multi = visible.length > 1;
  const colCount = visible.length + 3;
  // 회차가 적을 때 표를 꽉 채우면 칸이 지나치게 넓어지므로 내용 너비로
  const fill = visible.length >= 4;

  function showTip(row: CriterionTrendRow, col: number, el: HTMLElement) {
    const box = boxRef.current;
    if (!box) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const half = 128; // 툴팁 너비(w-64)의 절반
    const left = Math.min(Math.max(r.left + r.width / 2 - b.left, half), Math.max(half, b.width - half));
    setTip({ row, col, left, top: r.bottom - b.top + 6 });
  }

  return (
    <Card>
      <CardHeader
        title="세부 기준별 변화"
        description="기준마다 회차별 점수(1~5점) · 칸에 마우스를 올리면 AI가 적은 근거, 누르면 그 기록을 열어요"
      />

      {/* 필터: 표 위 한 줄 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-100 px-5 py-3 text-sm">
        <label className="flex items-center gap-1.5 text-slate-600">
          보기
          <select
            value={windowSize}
            onChange={(e) => setWindowSize(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {WINDOWS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 text-slate-600">
          정렬
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as TrendSort)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <Legend />
      </div>

      {multi ? (
        <div className="grid gap-3 border-b border-slate-100 px-5 py-4 text-sm sm:grid-cols-3">
          <Highlight
            title={`계속 낮은 기준 (최근 2회 연속 ${WEAK_MAX}점 이하)`}
            empty="없어요. 최근 두 번 연속 낮은 기준은 없습니다."
            rows={hl.weak}
            more={hl.weakTotal - hl.weak.length}
            render={(r) => `${r.previous}→${r.latest}`}
            tone="weak"
          />
          <Highlight
            title="많이 오른 기준 (보이는 첫 회 → 최근)"
            empty="아직 오른 기준이 없어요."
            rows={hl.improved}
            render={(r) => `${r.first}→${r.latest}`}
            delta={(r) => r.change ?? 0}
            tone="up"
          />
          <Highlight
            title="최근 떨어진 기준 (직전 → 최근)"
            empty="직전보다 떨어진 기준이 없어요."
            rows={hl.dropped}
            render={(r) => `${r.previous}→${r.latest}`}
            delta={(r) => r.recentChange ?? 0}
            tone="down"
          />
        </div>
      ) : (
        <p className="border-b border-slate-100 px-5 py-3 text-xs text-slate-500">
          기록이 2회 이상 쌓이면 계속 낮은 기준·오른 기준·떨어진 기준을 정리해 보여 줘요.
        </p>
      )}

      <div ref={boxRef} className="relative" onMouseLeave={() => setTip(null)}>
        {/* relative: 화면 읽기용 숨은 글자(absolute)도 이 스크롤 영역 안에 가둬 페이지가 옆으로 밀리지 않게 */}
        <div className="relative overflow-x-auto" onScroll={() => setTip(null)}>
          <table className={clsx("border-separate text-sm", fill ? "w-full" : "w-auto")} style={{ borderSpacing: "2px" }}>
            <caption className="sr-only">
              세부 기준별 회차 점수표. 열은 회차, 행은 세부 기준이며 칸의 숫자가 1~5점 점수입니다.
            </caption>
            <thead>
              <tr className="text-xs text-slate-500">
                <th scope="col" className="sticky left-0 z-[1] w-56 min-w-[9rem] bg-white px-3 py-2 text-left font-medium">
                  기준
                </th>
                {visible.map((r, i) => (
                  <th key={r.id} scope="col" className="px-0.5 py-1 font-medium">
                    <button
                      type="button"
                      onClick={() => onOpen(r.id)}
                      title={`${visibleRounds[i]}회 기록 열기 · ${r.title}`}
                      className="w-full rounded px-1 py-0.5 leading-tight hover:bg-slate-100"
                    >
                      <span className="block font-semibold text-slate-700">{visibleRounds[i]}회</span>
                      <span className="block text-[10px] font-normal text-slate-500">{fmtDay(r.createdAt)}</span>
                    </button>
                  </th>
                ))}
                <th scope="col" className="w-14 px-2 py-2 text-right font-medium">
                  최근
                </th>
                <th scope="col" className="w-20 px-3 py-2 text-right font-medium">
                  {multi ? "첫 회 대비" : "변화"}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => {
                const groupStart = sort === "rubric" && (ri === 0 || rows[ri - 1].areaId !== row.areaId);
                return (
                  <Fragment key={row.key}>
                    {groupStart && (
                      <tr>
                        <th
                          scope="colgroup"
                          colSpan={colCount}
                          className="sticky left-0 bg-slate-50 px-3 py-1.5 text-left text-xs font-semibold text-slate-600"
                        >
                          {row.areaLabel}
                        </th>
                      </tr>
                    )}
                    <tr className="group">
                      <th scope="row" className="sticky left-0 z-[1] min-w-[9rem] bg-white px-3 py-1 text-left font-normal group-hover:bg-slate-50">
                        <span className="text-slate-800">{row.label}</span>
                        {sort !== "rubric" && <span className="block text-xs text-slate-500">{row.areaLabel}</span>}
                        {row.persistentWeak && (
                          <span className="ml-1.5 inline-block rounded bg-rose-50 px-1 py-px text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200">
                            계속 낮음
                          </span>
                        )}
                      </th>
                      {row.values.map((v, ci) => (
                        <td key={visible[ci].id} className="p-0 text-center">
                          {v === null ? (
                            <span
                              className="block h-8 min-w-9 leading-8 text-slate-300"
                              title="이 기록에는 없는 기준이에요 (채점표가 바뀌기 전 기록)"
                            >
                              –
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpen(visible[ci].id)}
                              onMouseEnter={(e) => showTip(row, ci, e.currentTarget)}
                              onFocus={(e) => showTip(row, ci, e.currentTarget)}
                              onBlur={() => setTip(null)}
                              aria-label={`${visibleRounds[ci]}회 ${row.label} ${v}점. 누르면 이 기록을 엽니다.`}
                              className="block h-8 w-full min-w-9 rounded font-semibold tabular-nums outline-none ring-indigo-500 ring-offset-1 hover:ring-2 focus-visible:ring-2"
                              style={{ background: CELL[Math.round(v)]?.bg, color: CELL[Math.round(v)]?.text }}
                            >
                              {v}
                            </button>
                          )}
                        </td>
                      ))}
                      <td className="px-2 text-right tabular-nums">
                        {row.latest !== null ? <b>{row.latest}</b> : <span className="text-slate-300">–</span>}
                      </td>
                      <td className="px-3 text-right text-xs tabular-nums">
                        {row.change !== null ? <Delta value={row.change} compact /> : <span className="text-slate-300">–</span>}
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-64 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: tip.left, top: tip.top }}
          >
            <p className="flex items-center gap-1.5">
              <span
                className="inline-block size-2.5 rounded-sm ring-1 ring-slate-300"
                style={{ background: CELL[Math.round(tip.row.values[tip.col] ?? 3)]?.bg }}
                aria-hidden
              />
              <b className="text-sm text-slate-900">{tip.row.values[tip.col]}점</b>
              <span className="text-slate-500">
                {visibleRounds[tip.col]}회 · {fmtDay(visible[tip.col].createdAt)}
              </span>
            </p>
            <p className="mt-0.5 font-medium text-slate-700">{tip.row.label}</p>
            {tip.row.evidence[tip.col]?.text && (
              <p className="mt-1 line-clamp-4 text-slate-600">
                {tip.row.evidence[tip.col].at && (
                  <span className="mr-1 font-mono text-xs text-indigo-600">{tip.row.evidence[tip.col].at}</span>
                )}
                {tip.row.evidence[tip.col].text}
              </p>
            )}
            <p className="mt-1 text-xs text-indigo-600">누르면 이 기록을 열어요</p>
          </div>
        )}
      </div>

      {windowSize > 0 && records.length > windowSize && (
        <p className="px-5 pb-4 pt-1 text-xs text-slate-500">
          전체 {records.length}회 중 최근 {windowSize}회를 보여 주고 있어요. &lsquo;첫 회 대비&rsquo;는 보이는 첫 회 기준이에요.
        </p>
      )}
    </Card>
  );
}

function Legend() {
  return (
    <div className="ml-auto flex items-center gap-1.5 text-xs text-slate-500" aria-label="칸 색: 1점 빨강부터 3점 회색, 5점 파랑까지">
      <span>보완 필요</span>
      {[1, 2, 3, 4, 5].map((v) => (
        <span
          key={v}
          className="grid size-5 place-items-center rounded text-[11px] font-semibold"
          style={{ background: CELL[v].bg, color: CELL[v].text }}
          title={`${v}점 ${CELL[v].label}`}
        >
          {v}
        </span>
      ))}
      <span>잘함</span>
    </div>
  );
}

function Highlight({
  title,
  empty,
  rows,
  more = 0,
  render,
  delta,
  tone,
}: {
  title: string;
  empty: string;
  rows: CriterionTrendRow[];
  more?: number;
  render: (r: CriterionTrendRow) => string;
  delta?: (r: CriterionTrendRow) => number;
  tone: "weak" | "up" | "down";
}) {
  return (
    <div
      className={clsx(
        "rounded-xl px-3 py-2.5 ring-1",
        tone === "weak" ? "bg-rose-50/60 ring-rose-100" : tone === "up" ? "bg-emerald-50/60 ring-emerald-100" : "bg-amber-50/60 ring-amber-100",
      )}
    >
      <p className="text-xs font-semibold text-slate-700">{title}</p>
      {rows.length === 0 ? (
        <p className="mt-1 text-xs text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {rows.map((r) => (
            <li key={r.key} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate text-slate-800" title={`${r.areaLabel} · ${r.label}`}>
                {r.label}
              </span>
              <span className="shrink-0 tabular-nums text-slate-500">
                {render(r)}
                {delta && (
                  <span className="ml-1.5">
                    <Delta value={delta(r)} compact />
                  </span>
                )}
              </span>
            </li>
          ))}
          {more > 0 && <li className="text-xs text-slate-500">외 {more}개 — 아래 표에서 &lsquo;계속 낮음&rsquo; 표시를 확인하세요</li>}
        </ul>
      )}
    </div>
  );
}
