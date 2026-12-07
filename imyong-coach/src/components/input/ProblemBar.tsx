"use client";

import { useEffect, useId, useMemo, useState } from "react";
import clsx from "clsx";
import { Archive, BookMarked, Check, Pencil, Save, Search, Trash2, Unlink, X } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import { useHistoryStore } from "@/lib/history/store";
import type { HistoryRecord } from "@/lib/history/types";
import { cleanTitle, defaultProblemTitle, differsFromProblem } from "@/lib/problems/files";
import { inputDiffersFrom, inputIsEmpty, linkCandidates, linkRecords, loadProblemIntoSession } from "@/lib/problems/session";
import { useProblemsStore } from "@/lib/problems/store";
import { PROBLEM_TITLE_MAX, type Problem } from "@/lib/problems/types";
import { getRubric, overallScore } from "@/lib/rubrics";
import { useSessionStore } from "@/lib/store";
import { limitsForMode } from "@/lib/timeLimits";

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });

type Notice = { tone: "ok" | "warn" | "error"; text: string } | null;

/** 문제별 연습 현황: 횟수·마지막 날짜·최근 점수 */
function useProblemStats() {
  const records = useHistoryStore((s) => s.records);
  return useMemo(() => {
    const map = new Map<string, { count: number; last: HistoryRecord }>();
    for (const r of records) {
      if (!r.problemId) continue;
      const cur = map.get(r.problemId);
      map.set(r.problemId, { count: (cur?.count ?? 0) + 1, last: !cur || r.createdAt > cur.last.createdAt ? r : cur.last });
    }
    return map;
  }, [records]);
}

function statsText(stat: { count: number; last: HistoryRecord } | undefined, mode: Problem["mode"]) {
  if (!stat) return "아직 연습 기록 없음";
  return `연습 ${stat.count}회 · 최근 ${overallScore(getRubric(mode), stat.last.report.scores)}점 (${fmtDay(stat.last.createdAt)})`;
}

function timeText(p: Problem) {
  const t = p.timeLimits;
  if (!t) return null;
  if (p.mode === "demo") return t.lessonMin ? `${t.lessonMin}분` : null;
  const parts = [t.preparedMin && `구상형 ${t.preparedMin}분`, t.instantMin && `즉답형 ${t.instantMin}분`].filter(Boolean);
  return parts.length ? parts.join("·") : null;
}

function contentText(p: Problem) {
  const images = p.attachments.filter((a) => a.kind === "image").length;
  const pdfs = p.attachments.filter((a) => a.kind === "pdf").length;
  return [images && `사진 ${images}`, pdfs && `PDF ${pdfs}`, timeText(p)].filter(Boolean).join(" · ");
}

/**
 * 문제 보관함: 지금 입력한 문제(글·문제지·시간 조건)를 보관하고, 다음 연습 때 불러옵니다.
 * 보관함 문제로 분석하면 기록이 그 문제에 연결되어 '연습 n회'와 지난 피드백 비교에 쓰입니다.
 */
export function ProblemBar() {
  const mode = useSessionStore((s) => s.mode);
  const active = useSessionStore((s) => s.activeProblem);
  const promptText = useSessionStore((s) => s.promptText);
  const promptFiles = useSessionStore((s) => s.promptFiles);
  const timeLimits = useSessionStore((s) => s.timeLimits);
  const problems = useProblemsStore((s) => s.problems);
  const status = useProblemsStore((s) => s.status);
  const stats = useProblemStats();
  const [panel, setPanel] = useState<"none" | "list" | "save">("none");
  const [saveAsNew, setSaveAsNew] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void useProblemsStore.getState().load();
    void useHistoryStore.getState().load();
  }, []);

  const activeProblem = active ? (problems.find((p) => p.id === active.id) ?? null) : null;
  // 다른 컴퓨터에서 지워진 문제면 연결 해제
  useEffect(() => {
    if (status === "ready" && active && !activeProblem) useSessionStore.getState().setActiveProblem(null);
  }, [status, active, activeProblem]);

  const modeProblems = useMemo(
    () =>
      problems
        .filter((p) => p.mode === mode)
        .sort((a, b) => (stats.get(b.id)?.last.createdAt ?? b.updatedAt).localeCompare(stats.get(a.id)?.last.createdAt ?? a.updatedAt)),
    [problems, mode, stats],
  );
  const otherCount = problems.length - modeProblems.length;
  const hasInput = promptText.trim().length > 0 || promptFiles.length > 0;
  const changed = activeProblem
    ? differsFromProblem(activeProblem, { promptText, files: promptFiles.map((f) => f.file), timeLimits })
    : false;

  async function handleLoad(problem: Problem) {
    if (!inputIsEmpty() && inputDiffersFrom(problem) && active?.id !== problem.id) {
      if (!window.confirm(`지금 입력한 문제 내용을 '${problem.title}'(으)로 바꿀까요?`)) return;
    }
    setBusy(true);
    try {
      const { missing } = await loadProblemIntoSession(problem);
      setPanel("none");
      setNotice(
        missing
          ? { tone: "warn", text: `문제지 ${missing}개를 이 컴퓨터에서 찾지 못했어요. 폴더 동기화가 끝난 뒤 다시 불러오세요.` }
          : { tone: "ok", text: `'${problem.title}'을(를) 불러왔어요.` },
      );
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateActive() {
    if (!activeProblem) return;
    setBusy(true);
    try {
      const s = useSessionStore.getState();
      await useProblemsStore.getState().replaceContent(activeProblem.id, {
        promptText: s.promptText,
        files: s.promptFiles.map((f) => f.file),
        timeLimits: limitsForMode(s.timeLimits, s.mode),
      });
      setNotice({ tone: "ok", text: "바뀐 내용을 보관함에 반영했어요." });
    } catch (err) {
      setNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm">
      {activeProblem ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <BookMarked className="size-4 shrink-0 text-indigo-600" aria-hidden />
            <p className="min-w-0 flex-1">
              <span className="text-xs text-slate-500">보관함 문제 </span>
              <b className="text-slate-800">{activeProblem.title}</b>
              <span className="ml-2 text-xs text-slate-500">{statsText(stats.get(activeProblem.id), activeProblem.mode)}</span>
            </p>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setPanel(panel === "list" ? "none" : "list")}
                className="rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                다른 문제
              </button>
              <button
                type="button"
                onClick={() => {
                  useSessionStore.getState().setActiveProblem(null);
                  setNotice({ tone: "ok", text: "보관함 문제와 연결을 끊었어요. 입력한 내용은 그대로예요." });
                }}
                className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                <Unlink className="size-3.5" aria-hidden /> 연결 끊기
              </button>
            </div>
          </div>
          {changed && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              <span className="flex-1">보관함에 저장된 내용과 달라졌어요. 이대로 분석해도 이 문제의 기록으로 남아요.</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUpdateActive()}
                className="rounded-md bg-white px-2 py-1 font-medium text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
              >
                보관함에 반영
              </button>
              <button
                type="button"
                onClick={() => {
                  setSaveAsNew(true);
                  setPanel("save");
                }}
                className="rounded-md bg-white px-2 py-1 font-medium text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100"
              >
                새 문제로 보관
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex min-w-0 flex-1 items-start gap-1.5">
            <Archive className="mt-0.5 size-4 shrink-0 text-indigo-600" aria-hidden />
            <span>
              <b className="font-medium text-slate-800">문제 보관함</b>
              <span className="block text-xs text-slate-500">같은 문제를 다시 연습할 때 문제지까지 한 번에 불러오고, 기록을 문제별로 모아 봐요.</span>
            </span>
          </p>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => setPanel(panel === "list" ? "none" : "list")}
              aria-expanded={panel === "list"}
              className="rounded-lg bg-white px-2.5 py-2.5 text-xs font-medium text-slate-700 sm:py-1.5 ring-1 ring-slate-200 hover:bg-slate-50"
            >
              보관함에서 불러오기 ({modeProblems.length})
            </button>
            <button
              type="button"
              disabled={!hasInput}
              onClick={() => {
                setSaveAsNew(false);
                setPanel(panel === "save" ? "none" : "save");
              }}
              title={hasInput ? undefined : "문제 글을 적거나 문제지를 첨부하면 보관할 수 있어요"}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-2.5 text-xs sm:py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Save className="size-3.5" aria-hidden /> 이 문제 보관하기
            </button>
          </div>
        </div>
      )}

      {panel === "list" && (
        <ProblemList
          problems={modeProblems}
          otherCount={otherCount}
          mode={mode}
          activeId={activeProblem?.id ?? null}
          stats={stats}
          busy={busy}
          loading={status !== "ready" && status !== "error"}
          onLoad={(p) => void handleLoad(p)}
          onNotice={setNotice}
          onClose={() => setPanel("none")}
        />
      )}
      {panel === "save" && (
        <SaveForm
          key={saveAsNew ? "new" : "first"}
          suggestedTitle={saveAsNew && activeProblem ? `${activeProblem.title} (수정)` : defaultProblemTitle(promptText, promptFiles.map((f) => f.file), mode)}
          onDone={(text) => {
            setPanel("none");
            setNotice({ tone: "ok", text });
          }}
          onError={(text) => setNotice({ tone: "error", text })}
          onCancel={() => setPanel("none")}
        />
      )}

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={clsx(
            "mt-2 text-xs",
            notice.tone === "ok" ? "text-emerald-700" : notice.tone === "warn" ? "text-amber-700" : "text-rose-600",
          )}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
}

function SaveForm({
  suggestedTitle,
  onDone,
  onError,
  onCancel,
}: {
  suggestedTitle: string;
  onDone: (text: string) => void;
  onError: (text: string) => void;
  onCancel: () => void;
}) {
  const inputId = useId();
  const [title, setTitle] = useState(suggestedTitle);
  // 함께 묶을 지난 기록은 폼을 열 때 한 번만 계산
  const [candidates] = useState(() => linkCandidates());
  const [link, setLink] = useState(true);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const s = useSessionStore.getState();
      const problem = await useProblemsStore.getState().create(s.mode, {
        title: cleanTitle(title, suggestedTitle),
        promptText: s.promptText,
        files: s.promptFiles.map((f) => f.file),
        timeLimits: limitsForMode(s.timeLimits, s.mode),
      });
      s.setActiveProblem({ id: problem.id, mode: problem.mode });
      const linked = link && candidates.length ? await linkRecords(candidates.map((r) => r.id), problem.id) : 0;
      onDone(`보관함에 '${problem.title}'을(를) 저장했어요.${linked ? ` 지난 기록 ${linked}개도 이 문제로 묶었어요.` : ""}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  }

  return (
    <form
      className="mt-3 space-y-2.5 border-t border-slate-200 pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
        문제 이름
      </label>
      <input
        id={inputId}
        value={title}
        maxLength={PROBLEM_TITLE_MAX}
        onChange={(e) => setTitle(e.target.value)}
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
      />
      {candidates.length > 0 && (
        <label className="flex items-start gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} className="mt-0.5" />
          <span>
            같은 문제로 보이는 지난 기록 {candidates.length}개도 이 문제로 묶기
            <span className="block text-slate-500">
              {candidates.map((r) => fmtDay(r.createdAt)).join(", ")} · 연습 횟수와 지난 피드백 비교에 쓰여요
            </span>
          </span>
        </label>
      )}
      <div className="flex gap-1.5">
        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
        >
          <Check className="size-3.5" aria-hidden /> 보관하기
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
          취소
        </button>
      </div>
    </form>
  );
}

function ProblemList({
  problems,
  otherCount,
  mode,
  activeId,
  stats,
  busy,
  loading,
  onLoad,
  onNotice,
  onClose,
}: {
  problems: Problem[];
  otherCount: number;
  mode: Problem["mode"];
  activeId: string | null;
  stats: Map<string, { count: number; last: HistoryRecord }>;
  busy: boolean;
  loading: boolean;
  onLoad: (p: Problem) => void;
  onNotice: (n: Notice) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? problems.filter((p) => `${p.title}\n${p.promptText}`.toLowerCase().includes(q)) : problems;

  async function rename(p: Problem) {
    const title = cleanTitle(draft, p.title);
    setEditing(null);
    try {
      await useProblemsStore.getState().rename(p.id, title);
    } catch (err) {
      onNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  async function remove(p: Problem) {
    const n = stats.get(p.id)?.count ?? 0;
    if (!window.confirm(`보관함에서 '${p.title}'을(를) 지울까요?${n ? ` 이 문제로 한 분석 기록 ${n}개는 그대로 남아요.` : ""}`)) return;
    try {
      await useProblemsStore.getState().remove(p.id);
      if (useSessionStore.getState().activeProblem?.id === p.id) useSessionStore.getState().setActiveProblem(null);
      onNotice({ tone: "ok", text: `'${p.title}'을(를) 보관함에서 지웠어요.` });
    } catch (err) {
      onNotice({ tone: "error", text: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <div className="mb-2 flex items-center gap-2">
        <p className="flex-1 text-xs font-medium text-slate-700">{MODE_META[mode].label} 문제 {problems.length}개</p>
        {problems.length > 5 && (
          <label className="relative">
            <span className="sr-only">문제 찾기</span>
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-500" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="문제 찾기"
              className="w-40 rounded-lg border border-slate-300 bg-white py-1 pl-7 pr-2 text-xs"
            />
          </label>
        )}
        <button type="button" onClick={onClose} aria-label="보관함 닫기" className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-600">
          <X className="size-4" />
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">보관함을 불러오는 중…</p>
      ) : problems.length === 0 ? (
        <p className="text-xs text-slate-500">
          아직 보관한 {MODE_META[mode].label} 문제가 없어요. 문제 글이나 문제지를 넣고 &lsquo;이 문제 보관하기&rsquo;를 눌러 보세요.
          {otherCount > 0 && ` (다른 모드 문제 ${otherCount}개는 그 모드에서 보여요)`}
        </p>
      ) : (
        <ul className="max-h-80 space-y-1.5 overflow-y-auto">
          {shown.map((p) => (
            <li
              key={p.id}
              className={clsx(
                "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-white px-3 py-2 ring-1",
                p.id === activeId ? "ring-indigo-300" : "ring-slate-200",
              )}
            >
              <div className="min-w-0 flex-1">
                {editing === p.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void rename(p);
                    }}
                    className="flex gap-1"
                  >
                    <input
                      autoFocus
                      aria-label="새 문제 이름"
                      value={draft}
                      maxLength={PROBLEM_TITLE_MAX}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                      className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-0.5 text-sm"
                    />
                    <button type="submit" className="rounded bg-indigo-600 px-2 text-xs font-semibold text-white">
                      저장
                    </button>
                  </form>
                ) : (
                  <p className="truncate font-medium text-slate-800" title={p.promptText || p.title}>
                    {p.title}
                  </p>
                )}
                <p className="mt-0.5 text-xs text-slate-500">
                  {[contentText(p), statsText(stats.get(p.id), p.mode)].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onLoad(p)}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
                >
                  {p.id === activeId ? "다시 불러오기" : "불러오기"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(p.id);
                    setDraft(p.title);
                  }}
                  aria-label={`${p.title} 이름 바꾸기`}
                  title="이름 바꾸기"
                  className="rounded-lg p-1.5 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-700"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void remove(p)}
                  aria-label={`${p.title} 삭제`}
                  title="보관함에서 지우기"
                  className="rounded-lg p-1.5 text-slate-500 ring-1 ring-slate-200 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </li>
          ))}
          {shown.length === 0 && <li className="text-xs text-slate-500">&lsquo;{query}&rsquo;에 맞는 문제가 없어요.</li>}
        </ul>
      )}
    </div>
  );
}
