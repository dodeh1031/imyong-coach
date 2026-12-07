"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { scrollBehavior } from "@/lib/motion";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
  /** "more": 자주 보지 않는 탭 — 구분선 뒤에 작게 (모두 같은 탭 목록이라 키보드·화면 읽기는 그대로) */
  group?: "more";
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idPrefix,
  moreLabel = "자세히",
}: {
  tabs: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  idPrefix: string;
  moreLabel?: string;
}) {
  const firstMore = tabs.findIndex((t) => t.group === "more");
  // 휴대폰: 탭을 한 줄로 두고 옆으로 밀어 보기 (더 있으면 오른쪽 끝을 흐리게)
  const listRef = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // 키보드: ←/→로 이웃 탭, Home/End로 처음·끝 탭 (바로 선택됨). Tab 키는 탭 줄을 한 번에 지나감(선택된 탭만 Tab 순서에 있음)
  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const last = tabs.length - 1;
    const next =
      e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i <= 0 ? last : i - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = tabs[next].id;
    onChange(id);
    const el = buttons.current.get(id);
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const focusable = tabs.some((t) => t.id === value) ? value : tabs[0]?.id;
  const [moreRight, setMoreRight] = useState(false);
  const measure = () => {
    const el = listRef.current;
    if (el) setMoreRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4);
  };
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="relative">
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        onScroll={measure}
        onKeyDown={onKeyDown}
        className="flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden"
      >
      {tabs.map((tab, i) => {
        const selected = tab.id === value;
        const more = tab.group === "more";
        return (
          <Fragment key={tab.id}>
            {i === firstMore && (
              <span className="flex items-center gap-1 pl-1 pr-0.5 text-xs font-medium text-slate-600" aria-hidden>
                <span className="h-4 w-px bg-slate-300" />
                {moreLabel}
              </span>
            )}
            <button
              type="button"
              role="tab"
              id={`${idPrefix}-tab-${tab.id}`}
              ref={(el) => {
                if (el) buttons.current.set(tab.id, el);
                else buttons.current.delete(tab.id);
              }}
              tabIndex={tab.id === focusable ? 0 : -1}
              aria-selected={selected}
              aria-controls={`${idPrefix}-panel`}
              data-group={more ? "more" : "main"}
              onClick={(e) => {
                onChange(tab.id);
                e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: scrollBehavior() });
              }}
              className={clsx(
                "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-colors",
                more ? "px-2.5 py-2 text-xs sm:py-1" : "px-3 py-2.5 text-sm sm:py-1.5",
                selected ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-800",
              )}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={clsx(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    selected ? "bg-indigo-50 text-indigo-700" : "bg-slate-200 text-slate-700",
                  )}
                >
                  {tab.count}
                </span>
              )}
            </button>
          </Fragment>
        );
      })}
      </div>
      {moreRight && (
        <span
          className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-xl bg-gradient-to-l from-slate-100 to-transparent sm:hidden"
          aria-hidden
        />
      )}
    </div>
  );
}
