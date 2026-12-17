"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { FileText, ImagePlus, LoaderCircle, PenLine, X } from "lucide-react";
import { MAX_ATTACHMENTS, attachmentKind, checkAttachmentFiles, prepareAttachment } from "@/lib/attachments";
import { GeminiClientError, transcribeLessonPlanWithGemini } from "@/lib/gemini/api";
import { COST_NOTE, estimateCostUsd, formatUsd } from "@/lib/models";
import type { Transcription } from "@/lib/lessonPlan/transcribe";

interface Photo {
  id: string;
  file: File;
  kind: "image" | "pdf";
  url: string | null;
}

interface Pending {
  result: Transcription;
}

/**
 * 손글씨로 쓴 과정안을 사진·PDF로 올려 글로 옮겨 적기.
 * AI가 옮긴 글은 틀린 글자가 있을 수 있어서, 글칸에 넣은 뒤 선생님이 사진과 비교해 고치도록 안내합니다(사진은 저장하지 않음).
 * 글칸에 이미 쓴 글이 있으면 '뒤에 붙이기·바꾸기'를 고르게 하고, 없으면 바로 넣습니다.
 */
export function HandwritingImport({
  model,
  hasText,
  disabled,
  onInsert,
}: {
  /** 확인에 쓸 Gemini 모델 (null이면 기본) */
  model: string | null;
  /** 글칸에 이미 쓴 글이 있는지 */
  hasText: boolean;
  disabled?: boolean;
  onInsert: (text: string, mode: "replace" | "append") => void;
}) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 오류의 기술 정보(HTTP 번호 등) — 원인을 가릴 때 쓰도록 작게 보임 */
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [done, setDone] = useState<{ pages: number; unclear: number; warnings: string[]; truncated: boolean; mock: boolean; costUsd: number | null; inserted: "replace" | "append" } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  /** '글칸에 이미 글이 있을 때' 고르기를 기다리는 동안 보관하는 모의 여부·비용 */
  const costRef = useRef<{ mock: boolean; costUsd: number | null }>({ mock: false, costUsd: null });

  useEffect(
    () => () => {
      abortRef.current?.abort();
      for (const u of urls.current) URL.revokeObjectURL(u);
    },
    [],
  );

  async function addFiles(list: File[]) {
    setProblem(null);
    setError(null);
    setErrorDetail(null);
    if (list.length === 0) return;
    const notes: string[] = [];
    const accepted = list.filter((f) => {
      if (attachmentKind(f)) return true;
      notes.push(`'${f.name}'은(는) 사진이나 PDF가 아니라서 뺐어요.`);
      return false;
    });
    const room = MAX_ATTACHMENTS - photos.length;
    if (accepted.length > room) notes.push(`답안 사진은 ${MAX_ATTACHMENTS}개까지 올릴 수 있어서 ${accepted.length - room}개는 뺐어요.`);
    setReading(true);
    try {
      const prepared = await Promise.all(accepted.slice(0, Math.max(0, room)).map(prepareAttachment));
      const next = [...photos.map((p) => p.file), ...prepared];
      const tooBig = checkAttachmentFiles(next, "답안 사진");
      if (tooBig) {
        notes.push(tooBig);
      } else {
        setPhotos((cur) =>
          cur.concat(
            prepared.map((file) => {
              const kind = attachmentKind(file)!;
              const url = kind === "image" ? URL.createObjectURL(file) : null;
              if (url) urls.current.push(url);
              return { id: crypto.randomUUID(), file, kind, url };
            }),
          ),
        );
        setPending(null);
        setDone(null);
      }
    } finally {
      setReading(false);
      if (notes.length) setProblem(notes.join(" "));
    }
  }

  function removePhoto(id: string) {
    setPhotos((cur) => {
      const gone = cur.find((p) => p.id === id);
      if (gone?.url) URL.revokeObjectURL(gone.url);
      return cur.filter((p) => p.id !== id);
    });
    setPending(null);
    setDone(null);
  }

  function finish(result: Transcription, mode: "replace" | "append", meta: { mock: boolean; costUsd: number | null }) {
    onInsert(result.text, mode);
    setPending(null);
    setDone({ pages: result.pages, unclear: result.unclear, warnings: result.warnings, truncated: result.truncated, mock: meta.mock, costUsd: meta.costUsd, inserted: mode });
  }

  async function transcribe() {
    const ac = new AbortController();
    abortRef.current = ac;
    setError(null);
    setErrorDetail(null);
    setDone(null);
    setPending(null);
    setBusy(`AI가 손글씨를 읽는 중… (${photos.length}쪽, 30초~1분)`);
    try {
      const { result, meta } = await transcribeLessonPlanWithGemini({ model }, photos.map((p) => p.file), { signal: ac.signal, onStatus: setBusy });
      const costUsd = meta.mock ? null : estimateCostUsd(meta.model, meta.usage);
      if (hasText) {
        setPending({ result });
        setDone(null);
        // 어느 쪽을 고르든 비용·모의 여부는 같이 보여 줌
        costRef.current = { mock: meta.mock, costUsd };
      } else {
        finish(result, "replace", { mock: meta.mock, costUsd });
      }
    } catch (err) {
      setError(ac.signal.aborted ? "옮겨 적기를 취소했어요." : err instanceof GeminiClientError || err instanceof Error ? err.message : String(err));
      setErrorDetail(!ac.signal.aborted && err instanceof GeminiClientError && err.detail ? err.detail : null);
    } finally {
      setBusy(null);
      abortRef.current = null;
    }
  }

  return (
    <section aria-label="손글씨 답안 올리기" className="space-y-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <PenLine className="size-4 text-indigo-600" aria-hidden />
        <h3 className="text-sm font-semibold text-slate-800">손글씨로 썼나요? 사진·PDF로 올려 글로 옮기기</h3>
      </div>
      <p className="text-xs leading-relaxed text-slate-600">
        종이에 쓰는 동안 위의 타이머를 켜 두고, 다 쓰면 멈춘 뒤 답안지를 찍어 올리세요. AI(Gemini)가 사진을 읽어 글칸에 옮겨 적어요. 사진은 옮겨 적는 요청에만 쓰이고 이 앱에는 저장하지 않아요. 수험번호·이름이 찍히지 않게 해 주세요.
      </p>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.pdf,.heic,.heif"
        aria-label="손글씨 답안 사진·PDF 고르기"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          e.target.value = "";
          void addFiles(list);
        }}
      />

      {photos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="올린 답안 사진">
          {photos.map((p, i) => (
            <li key={p.id} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-white">
              {p.url ? (
                <div className="relative aspect-[3/4]">
                  <Image src={p.url} alt={`손글씨 답안 ${i + 1}쪽`} fill unoptimized className="object-cover" />
                </div>
              ) : (
                <div className="flex aspect-[3/4] flex-col items-center justify-center gap-1 p-2 text-center">
                  <FileText className="size-6 text-rose-500" aria-hidden />
                  <span className="text-xs font-semibold text-slate-600">PDF</span>
                </div>
              )}
              <p className="truncate border-t border-slate-200 px-1.5 py-1 text-xs text-slate-600" title={p.file.name}>
                {i + 1}. {p.file.name}
              </p>
              <button
                type="button"
                onClick={() => removePhoto(p.id)}
                disabled={!!busy}
                aria-label={`답안 ${i + 1}쪽 지우기`}
                className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-slate-500 shadow-sm hover:text-rose-600 disabled:opacity-40"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {photos.length < MAX_ATTACHMENTS && (
          <button
            type="button"
            disabled={disabled || !!busy}
            onClick={() => inputRef.current?.click()}
            className={clsx(
              "inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-white disabled:opacity-40",
              photos.length === 0 && "bg-white text-indigo-700",
            )}
          >
            {reading ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
            {photos.length ? "답안 더 올리기" : "답안 사진·PDF 올리기"}
          </button>
        )}
        {photos.length > 0 &&
          (busy ? (
            <>
              <p role="status" aria-live="polite" className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-sm font-medium">
                <LoaderCircle className="size-4 animate-spin text-indigo-500" aria-hidden /> {busy}
              </p>
              <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
                <X className="size-3.5" aria-hidden /> 취소
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void transcribe()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300"
            >
              <PenLine className="size-4" aria-hidden /> 글로 옮겨 적기
            </button>
          ))}
        <span className="text-xs text-slate-500">
          사진·PDF {MAX_ATTACHMENTS}개까지{photos.length ? ` · ${photos.length}개 올림` : ""}
        </span>
      </div>

      {problem && (
        <p role="alert" className="text-xs text-rose-700">
          {problem}
        </p>
      )}
      {error && (
        <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <p>{error}</p>
          {errorDetail && <p className="mt-1 break-words text-xs text-rose-700/80">기술 정보: {errorDetail}</p>}
        </div>
      )}

      {pending && (
        <div role="group" aria-label="옮겨 적은 글을 어떻게 넣을지" className="space-y-2 rounded-lg bg-white px-3 py-3 text-sm ring-1 ring-indigo-200">
          <p className="text-slate-800">
            글칸에 이미 쓴 글이 있어요. 옮겨 적은 글({pending.result.text.length.toLocaleString("ko-KR")}자)을 어떻게 할까요?
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => finish(pending.result, "append", costRef.current)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-300 hover:bg-indigo-50"
            >
              지금 글 뒤에 붙이기
            </button>
            <button
              type="button"
              onClick={() => finish(pending.result, "replace", costRef.current)}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"
            >
              지금 글을 이걸로 바꾸기
            </button>
            <button type="button" onClick={() => setPending(null)} className="rounded-lg px-3 py-1.5 text-xs text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
              넣지 않기
            </button>
          </div>
        </div>
      )}

      {done && (
        <div role="status" className="space-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {done.mock && <p className="text-amber-800">모의 결과예요(GEMINI_MOCK=1). 실제 AI가 읽은 것이 아닙니다.</p>}
          <p>
            {done.pages}쪽을 글로 옮겨 {done.inserted === "append" ? "글칸의 글 뒤에 붙였어요" : "글칸에 넣었어요"}.{" "}
            <b>AI가 옮긴 글이라 틀린 글자가 있을 수 있어요.</b> 위 사진과 비교하면서 고친 뒤 피드백을 받으세요.
            {done.unclear > 0 && ` 읽기 어려워 표시한 곳이 ${done.unclear}곳 있어요([낱말?]·[판독불가]).`}
          </p>
          {done.truncated && <p className="text-amber-800">글이 너무 길어 뒷부분은 잘렸어요. 나머지는 직접 입력해 주세요.</p>}
          {done.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-emerald-800">
              {done.warnings.map((w, i) => (
                <li key={i}>AI 메모: {w}</li>
              ))}
            </ul>
          )}
          {done.costUsd != null && (
            <p className="text-xs text-emerald-800">
              이번 옮겨 적기 약 {formatUsd(done.costUsd)} · {COST_NOTE}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
