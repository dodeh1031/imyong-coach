"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { BookOpenCheck, Clock, FilePenLine, History, LoaderCircle, Pause, Play, RotateCcw, ScanSearch, Sparkles, Trash2, X } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { HandwritingImport } from "@/components/lessonPlan/HandwritingImport";
import { LessonPlanResultView } from "@/components/lessonPlan/LessonPlanResultView";
import { ENGINE_LABEL } from "@/lib/ai/types";
import { formatSeconds } from "@/lib/format";
import { GeminiClientError, lessonPlanWithGemini } from "@/lib/gemini/api";
import { localNotes, overLimit } from "@/lib/lessonPlan/check";
import { lessonPlanAverage, lessonPlanPoints } from "@/lib/lessonPlan/normalize";
import { LESSON_PLAN_FACTS, LESSON_PLAN_SOURCE } from "@/lib/lessonPlan/rubric";
import { findUnclear, mergeTranscription, nextUnclear } from "@/lib/lessonPlan/transcribe";
import { addAttempt, clearDraft, loadAttempts, loadDraft, removeAttempt, saveDraft, useLessonPlanRevision } from "@/lib/lessonPlan/store";
import { LESSON_PLAN_MAX_CHARS, LESSON_PLAN_MAX_PROMPT, type LessonPlanAttempt, type LessonPlanMeta, type LessonPlanResult } from "@/lib/lessonPlan/types";
import { SAMPLE_LESSON_PLAN, SAMPLE_LESSON_PROMPT } from "@/lib/mock/sampleLessonPlan";
import { COST_NOTE, MODEL_OPTIONS, estimateCostUsd, formatUsd, modelLabel } from "@/lib/models";
import { useSessionStore } from "@/lib/store";

const LIMIT_SEC = LESSON_PLAN_FACTS.minutes * 60;
const MIN_CHARS = 30;
const subscribeNothing = () => () => {};
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

interface Shown {
  result: LessonPlanResult;
  planText: string;
  meta: Pick<LessonPlanMeta, "model" | "mock"> | null;
  costUsd: number | null;
  /** 지난 연습을 열어 본 것이면 그 기록 id */
  fromAttempt: string | null;
}

/** 교수·학습과정안 쓰기 (인천): 60분 타이머로 쓰고, 연습용 점검표로 피드백 받기 */
export function LessonPlanWorkbench() {
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  return mounted ? <Workbench /> : <div className="h-96" aria-hidden />;
}

function Workbench() {
  const engine = useSessionStore((s) => s.engine);
  const [draft] = useState(loadDraft);
  const [promptText, setPromptText] = useState(draft.promptText);
  const [planText, setPlanText] = useState(draft.planText);
  const [elapsed, setElapsed] = useState(draft.elapsedSec);
  const [running, setRunning] = useState(false);
  const [model, setModel] = useState<string>(MODEL_OPTIONS[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [attempts, setAttempts] = useState<LessonPlanAttempt[]>(loadAttempts);
  // 폴더 동기화·백업 불러오기로 다른 컴퓨터의 기록이 들어오면 목록을 다시 읽음
  const attemptsRevision = useLessonPlanRevision((s) => s.revision);
  const [seenRevision, setSeenRevision] = useState(attemptsRevision);
  if (seenRevision !== attemptsRevision) {
    setSeenRevision(attemptsRevision);
    setAttempts(loadAttempts());
  }
  const [saveFailed, setSaveFailed] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const anchor = useRef<{ at: number; base: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const planRef = useRef<HTMLTextAreaElement>(null);
  /** 손글씨 사진 올리기 부분을 새로 시작하려고 바꾸는 값 (새로 쓰기·이어서 고쳐 쓰기) */
  const [photoKey, setPhotoKey] = useState(0);

  // 시계: 시작한 순간 기준으로 계산해, 탭이 뒤에 가려져 타이머가 느려져도 시간이 틀어지지 않게
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const a = anchor.current;
      if (a) setElapsed(Math.floor(a.base + (Date.now() - a.at) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  // 쓰는 중인 글 자동 저장 (5초 단위 시간 + 글이 바뀔 때)
  const tick = Math.floor(elapsed / 5);
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!promptText && !planText && elapsed === 0) return;
      setSaveFailed(!saveDraft({ promptText, planText, elapsedSec: elapsed }));
    }, 400);
    return () => window.clearTimeout(id);
    // elapsed는 5초 단위(tick)로만 반영
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptText, planText, tick]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const left = LIMIT_SEC - elapsed;
  const over = left < 0;
  const notes = useMemo(() => localNotes(planText, promptText), [planText, promptText]);
  const unclear = useMemo(() => findUnclear(planText), [planText]);
  const canSubmit = planText.trim().length >= MIN_CHARS && !busy;
  const emptyDraft = !promptText.trim() && !planText.trim() && elapsed === 0;

  function toggleTimer() {
    if (running) {
      setRunning(false);
      return;
    }
    anchor.current = { at: Date.now(), base: elapsed };
    setRunning(true);
  }

  function resetAll() {
    if (!emptyDraft && !confirmReset) {
      setConfirmReset(true);
      return;
    }
    abortRef.current?.abort();
    setRunning(false);
    setElapsed(0);
    setPromptText("");
    setPlanText("");
    setShown(null);
    setError(null);
    setConfirmReset(false);
    setPhotoKey((k) => k + 1);
    clearDraft();
  }

  /** 손글씨에서 옮겨 적은 글을 글칸에 넣음 (이미 쓴 글은 지우지 않고, 고르면 뒤에 붙임) */
  function insertTranscription(text: string, mode: "replace" | "append") {
    setPlanText((cur) => mergeTranscription(cur, text, mode));
    setConfirmReset(false);
    setShown(null);
  }

  /** 글칸에서 AI가 읽기 어려워 표시한 다음 곳([낱말?]·[판독불가])을 골라 줌 */
  function goToUnclear() {
    const el = planRef.current;
    if (!el) return;
    const spot = nextUnclear(planText, el.selectionEnd ?? 0);
    if (!spot) return;
    el.focus();
    el.setSelectionRange(spot.start, spot.end);
    // 긴 글에서도 보이도록 그 줄 근처로 스크롤
    const line = planText.slice(0, spot.start).split("\n").length - 1;
    el.scrollTop = Math.max(0, line * 22 - el.clientHeight / 2);
  }

  function fillExample() {
    setPromptText(SAMPLE_LESSON_PROMPT);
    setPlanText(SAMPLE_LESSON_PLAN);
    setConfirmReset(false);
  }

  async function submit() {
    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(false);
    setError(null);
    setBusy("AI가 과정안을 읽는 중… (30초~1분)");
    const payloadPlan = planText.trim();
    try {
      const { result, meta } = await lessonPlanWithGemini(
        { model: engine === "gemini" ? model : null, engine, promptText: promptText.trim(), planText: payloadPlan, spentSec: elapsed > 0 ? elapsed : null },
        { signal: ac.signal, onStatus: setBusy },
      );
      const costUsd = meta.mock ? null : estimateCostUsd(meta.model, meta.usage);
      setShown({ result, planText: payloadPlan, meta, costUsd, fromAttempt: null });
      if (!meta.mock) {
        const attempt: LessonPlanAttempt = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          promptText: promptText.trim(),
          planText: payloadPlan,
          spentSec: elapsed > 0 ? elapsed : null,
          result,
          model: meta.model,
          mock: false,
        };
        const ok = addAttempt(attempt);
        setSaveFailed(!ok);
        setAttempts(loadAttempts());
      }
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (err) {
      setError(ac.signal.aborted ? "확인을 취소했어요." : err instanceof GeminiClientError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  }

  function openAttempt(a: LessonPlanAttempt) {
    setShown({ result: a.result, planText: a.planText, meta: { model: a.model, mock: a.mock }, costUsd: null, fromAttempt: a.id });
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function continueFrom(a: LessonPlanAttempt) {
    setPromptText(a.promptText);
    setPlanText(a.planText);
    setElapsed(0);
    setRunning(false);
    setShown(null);
    setConfirmReset(false);
    setPhotoKey((k) => k + 1);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">교수·학습과정안 쓰기 (인천)</h1>
        <p className="mt-2 text-slate-600">
          인천 2차 시험의 &lsquo;교수·학습과정안 작성&rsquo;(1문항 · {LESSON_PLAN_FACTS.minutes}분 · {LESSON_PLAN_FACTS.points}점)을 연습해요. 쓴 글을 AI가 연습용 점검표로 읽고, 문제가 요구한 것을 담았는지·고쳐 쓸 곳을 알려 줘요.
        </p>
      </div>

      <aside className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm leading-relaxed text-amber-950" aria-label="연습용 점검표 안내">
        <p className="font-semibold">연습용 점검표예요 — 실제 채점기준이 아닙니다</p>
        <p className="mt-1">{LESSON_PLAN_SOURCE}</p>
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          <li>
            시험: {LESSON_PLAN_FACTS.examDate} · {LESSON_PLAN_FACTS.sheets} · 검은색 필기구로 손글씨
          </li>
          <li>글(타자)로 쓰거나, 종이에 손으로 쓴 답안을 사진·PDF로 올려 글로 옮길 수 있어요. 시험은 손글씨이므로 답안지 2매에 들어가는지는 직접 써 보며 확인하세요.</li>
          <li>문제가 요구한 가짓수를 넘기면 초과분은 채점되지 않고, 개인정보를 드러내면 답안지 전체가 채점되지 않아요(공고).</li>
        </ul>
      </aside>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            icon={BookOpenCheck}
            title="문제"
            description="인천 2차 문제는 비공개예요. 연습할 문제를 직접 붙여 넣거나 적으세요."
            action={
              <button type="button" onClick={fillExample} className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50">
                예시로 채우기
              </button>
            }
          />
          <div className="p-5">
            <label htmlFor="lp-prompt" className="sr-only">
              연습 문제
            </label>
            <textarea
              id="lp-prompt"
              value={promptText}
              onChange={(e) => setPromptText(e.target.value.slice(0, LESSON_PLAN_MAX_PROMPT))}
              rows={9}
              placeholder={"예) 특수학급 3~4학년군 국어 …\n학생 A는 … 다음 조건을 반영하여 교수·학습과정안을 작성하시오.\n① … ② …"}
              className="block w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed placeholder:text-slate-400"
            />
            <p className="mt-1 text-xs text-slate-500">문제의 조건·가짓수까지 그대로 적을수록 &lsquo;문제 요구 반영&rsquo; 점검이 정확해져요.</p>
          </div>
        </Card>

        <Card>
          <CardHeader icon={Clock} title="시간" description={`${LESSON_PLAN_FACTS.minutes}분 안에 쓰는 연습이에요. 시간이 지나도 쓸 수는 있지만 '초과'로 기록돼요.`} />
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <p
                role="timer"
                aria-label={over ? "초과한 시간" : "남은 시간"}
                className={clsx("min-w-[7ch] text-4xl font-bold tabular-nums tracking-tight", over ? "text-rose-600" : left <= 300 && elapsed > 0 ? "text-amber-600" : "text-slate-900")}
              >
                {over ? "+" : ""}
                {formatSeconds(Math.abs(left))}
              </p>
              <button
                type="button"
                onClick={toggleTimer}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {running ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
                {running ? "일시정지" : elapsed > 0 ? "이어서 쓰기" : "시작"}
              </button>
              <button
                type="button"
                disabled={running || elapsed === 0}
                onClick={() => setElapsed(0)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                <RotateCcw className="size-4" aria-hidden /> 시간만 0으로
              </button>
            </div>
            {over && (
              <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {LESSON_PLAN_FACTS.minutes}분이 지났어요. 실제 시험이라면 여기서 끝나요(종료 뒤 작성은 부정행위로 처리돼요).
              </p>
            )}
            <p className="text-xs text-slate-500">쓰는 글과 시간은 이 컴퓨터에 자동으로 저장돼요. 새로고침해도 이어서 쓸 수 있어요.</p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader icon={FilePenLine} title="내 교수·학습과정안" description="문제의 조건 순서대로, 손글씨로 옮겨 쓸 수 있게 개조식으로 쓰면 좋아요." />
        <div className="space-y-3 p-5">
          <HandwritingImport key={photoKey} model={model} hasText={planText.trim().length > 0} disabled={!!busy} onInsert={insertTranscription} />
          <label htmlFor="lp-plan" className="sr-only">
            교수·학습과정안 쓰기
          </label>
          <textarea
            id="lp-plan"
            ref={planRef}
            value={planText}
            onChange={(e) => setPlanText(e.target.value.slice(0, LESSON_PLAN_MAX_CHARS))}
            rows={16}
            placeholder="여기에 교수·학습과정안을 쓰세요 (학습목표, 단계별 교수·학습 활동, 학생 지원, 평가 …)"
            className="block w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed placeholder:text-slate-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span aria-live="off">
              {planText.length.toLocaleString("ko-KR")}자 / {LESSON_PLAN_MAX_CHARS.toLocaleString("ko-KR")}자
            </span>
            {saveFailed && <span className="text-amber-700">이 컴퓨터에 저장하지 못했어요(저장 공간·사생활 보호 모드). 글을 따로 복사해 두세요.</span>}
          </div>
          {unclear.length > 0 && (
            <div role="status" aria-label="확인이 필요한 곳" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950">
              <span>
                AI가 읽기 어려워 표시한 곳이 <b>{unclear.length}곳</b> 있어요. 사진과 비교해 고쳐 주세요([낱말?]·[판독불가]).
              </span>
              <button
                type="button"
                onClick={goToUnclear}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-300 hover:bg-sky-100"
              >
                <ScanSearch className="size-3.5" aria-hidden /> 다음 확인할 곳
              </button>
            </div>
          )}
          {notes.length > 0 && (
            <ul aria-label="작성 규정 알림" aria-live="polite" className="space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {notes.map((n) => (
                <li key={n.id}>⚠ {n.text}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {engine === "gemini" ? (
              <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <legend className="sr-only">확인할 모델</legend>
                <span className="text-slate-600">모델</span>
                {MODEL_OPTIONS.map((m, i) => (
                  <label key={m.id} className="flex items-center gap-1.5">
                    <input type="radio" name="lp-model" value={m.id} checked={model === m.id} onChange={() => setModel(m.id)} />
                    {m.label}
                    {i === 0 && <span className="text-xs text-slate-500">(권장 · 빠르고 저렴)</span>}
                  </label>
                ))}
              </fieldset>
            ) : (
              <p className="text-slate-600">
                채점 엔진: <b>{ENGINE_LABEL[engine]}</b> <span className="text-xs text-slate-500">(&lsquo;AI 연결&rsquo;에서 바꿀 수 있어요)</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {busy ? (
              <>
                <p role="status" aria-live="polite" className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 px-4 py-2 text-sm font-medium">
                  <LoaderCircle className="size-4 animate-spin text-indigo-500" aria-hidden /> {busy}
                </p>
                <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
                  <X className="size-3.5" aria-hidden /> 취소
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => void submit()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Sparkles className="size-4" aria-hidden /> AI 피드백 받기
              </button>
            )}
            <button
              type="button"
              onClick={resetAll}
              disabled={!!busy}
              className={clsx(
                "inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-medium ring-1 disabled:opacity-40",
                confirmReset ? "bg-rose-50 text-rose-700 ring-rose-200" : "text-slate-700 ring-slate-200 hover:bg-slate-50",
              )}
            >
              <Trash2 className="size-4" aria-hidden /> {confirmReset ? "정말 지울까요? 한 번 더 누르세요" : "새로 쓰기"}
            </button>
            {!canSubmit && !busy && <span className="text-xs text-slate-500">{MIN_CHARS}자 이상 쓰면 피드백을 받을 수 있어요.</span>}
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </div>
      </Card>

      {shown && (
        <div ref={resultRef} className="scroll-mt-20 space-y-3" aria-label="피드백 결과">
          {shown.fromAttempt && (
            <p className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
              지난 연습을 보고 있어요.
              <button
                type="button"
                onClick={() => {
                  const a = attempts.find((x) => x.id === shown.fromAttempt);
                  if (a) continueFrom(a);
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
              >
                이 글로 이어서 고쳐 쓰기
              </button>
            </p>
          )}
          <LessonPlanResultView result={shown.result} planText={shown.planText} meta={shown.meta} />
          {shown.meta && !shown.meta.mock && (
            <p className="text-xs text-slate-500">
              {modelLabel(shown.meta.model)}
              {shown.costUsd != null && <> · 이번 확인 약 {formatUsd(shown.costUsd)}</>} · {COST_NOTE}
            </p>
          )}
        </div>
      )}

      <Card>
        <CardHeader icon={History} title="지난 연습" description="피드백을 받은 연습이 최근 20개까지 남아요. 다른 컴퓨터로는 드라이브 폴더 동기화나 전체 백업으로 옮겨요(쓰던 글은 옮기지 않아요)." />
        {attempts.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">아직 없어요. 과정안을 쓰고 &lsquo;AI 피드백 받기&rsquo;를 누르면 여기에 쌓여요.</p>
        ) : (
          <ul className="divide-y divide-slate-100" aria-label="지난 연습 목록">
            {attempts.map((a) => {
              const avg = lessonPlanAverage(a.result);
              const pts = lessonPlanPoints(a.result);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                  <span className="font-medium text-slate-800">{fmtWhen(a.createdAt)}</span>
                  <span className="text-slate-600">
                    평균 {avg ?? "-"}점{pts && <span className="text-slate-500"> · 표 기준 {pts.total}/{pts.max}점{!pts.complete && "(일부)"}</span>}
                  </span>
                  <span className="text-slate-500">{a.planText.length.toLocaleString("ko-KR")}자</span>
                  {a.spentSec != null && <span className={clsx(overLimit(a.spentSec) ? "text-rose-600" : "text-slate-500")}>{formatSeconds(a.spentSec)}{overLimit(a.spentSec) ? " (초과)" : ""}</span>}
                  <span className="ml-auto flex gap-2">
                    <button type="button" onClick={() => openAttempt(a)} className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                      열기
                    </button>
                    <button
                      type="button"
                      aria-label={`${fmtWhen(a.createdAt)} 연습 기록 지우기`}
                      onClick={() => {
                        removeAttempt(a.id);
                        setAttempts(loadAttempts());
                        setShown((s) => (s?.fromAttempt === a.id ? null : s));
                      }}
                      className="rounded-lg px-2.5 py-1 text-xs font-medium text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
                    >
                      지우기
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

