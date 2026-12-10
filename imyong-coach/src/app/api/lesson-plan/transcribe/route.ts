import { MediaResolution, createPartFromBase64, createUserContent, type GenerateContentConfig } from "@google/genai";
import { createGeminiClient, getGeminiConfig, resolveModel } from "@/lib/gemini/server/config";
import { GeminiError, toGeminiError, transientRetryDelay } from "@/lib/gemini/server/errors";
import { ndjsonResponse } from "@/lib/gemini/server/ndjson";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { NO_KEY_MESSAGE, sleep, withRetry } from "@/lib/gemini/server/util";
import { guardFailNdjson, guardRequest, isSpentError, meterAi } from "@/lib/server/guard";
import { attachmentKind, attachmentMime, checkAttachmentFiles } from "@/lib/attachments";
import {
  buildTranscribeSystem,
  buildTranscribeUser,
  toTranscription,
  transcribePayloadSchema,
  transcribeResponseSchema,
  type LessonPlanTranscribeEvent,
  type TranscribePayload,
} from "@/lib/lessonPlan/transcribe";
import { SAMPLE_LESSON_PLAN_HANDWRITING } from "@/lib/mock/sampleLessonPlan";

/**
 * POST /api/lesson-plan/transcribe  (multipart: payload(JSON), files(손글씨 답안 사진·PDF))
 * 손으로 쓴 교수·학습과정안의 사진·스캔을 글로 옮겨 적습니다(평가 아님). 옮긴 글은 화면에서 선생님이 확인·고친 뒤
 * /api/lesson-plan으로 피드백을 받습니다. 사진을 읽는 일이라 Gemini로만 합니다(파일은 이 요청 안에서만 쓰고 저장하지 않음).
 */
const BAD_FORMAT = "AI 응답 형식이 맞지 않습니다. 다시 시도해 주세요.";
const NOTHING_READ = "손글씨를 읽지 못했어요. 글씨가 잘 보이게(밝은 곳에서 정면으로, 종이 전체가 나오게) 다시 찍어 올려 주세요.";

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailNdjson(guard);
  const config = getGeminiConfig();
  let payload: TranscribePayload | null = null;
  let files: File[] = [];
  let badRequest = "손글씨 옮겨 적기 요청 형식이 올바르지 않습니다.";
  try {
    const form = await request.formData();
    payload = transcribePayloadSchema.parse(JSON.parse(String(form.get("payload"))));
    files = form.getAll("files").filter((v): v is File => v instanceof File && v.size > 0);
    const problem = files.length === 0 ? "올린 사진이나 PDF가 없어요." : checkAttachmentFiles(files, "답안 사진");
    if (problem) {
      badRequest = problem;
      payload = null;
    }
  } catch {
    payload = null;
  }
  const model = resolveModel(config, payload?.model);
  // 사진 한 번 읽는 짧은 요청이라 '구간 다시 연습'과 같은 사용 종류·하루 한도로 셈
  const metered = payload && !config.mock ? await meterAi(guard.caller, { kind: "practice", engine: "gemini", paidBy: "server", model }) : null;
  if (metered && !metered.ok) return guardFailNdjson(metered);
  const ticket = metered?.ticket;

  return ndjsonResponse<LessonPlanTranscribeEvent>(request, async (send, signal) => {
    const started = Date.now();
    try {
      if (!payload) throw new GeminiError("BAD_REQUEST", badRequest);
      if (config.mock) {
        send({ type: "status", message: "모의로 옮겨 적는 중 (GEMINI_MOCK=1 — 실제 AI가 아닙니다)" });
        await sleep(600, signal);
        const result = toTranscription(SAMPLE_LESSON_PLAN_HANDWRITING);
        if (!result) throw new GeminiError("BAD_RESPONSE", BAD_FORMAT);
        send({ type: "done", result, meta: { model: "mock", mock: true, elapsedMs: Date.now() - started, usage: null } });
        return;
      }
      if (!config.apiKey) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
      const ai = createGeminiClient({ ...config, apiKey: config.apiKey });
      const attachments = await Promise.all(files.map(async (f) => ({ mime: attachmentMime(f), base64: Buffer.from(await f.arrayBuffer()).toString("base64") })));
      const user = buildTranscribeUser({
        images: files.filter((f) => attachmentKind(f) === "image").length,
        pdfs: files.filter((f) => attachmentKind(f) === "pdf").length,
      });
      const cfg: GenerateContentConfig = {
        systemInstruction: buildTranscribeSystem(),
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiJsonSchema(transcribeResponseSchema),
        // 손글씨는 작은 글씨라 해상도를 높여 읽음 (영상용 기본값은 낮음)
        mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
        maxOutputTokens: 16384,
        abortSignal: signal,
        ...(model.startsWith("gemini-2") ? { temperature: 0.1 } : {}),
        ...(config.thinkingLevel && !model.startsWith("gemini-2") ? { thinkingConfig: { thinkingLevel: config.thinkingLevel } } : {}),
      };
      send({ type: "status", message: `AI가 손글씨를 읽는 중… (${files.length}쪽, 30초~1분)` });
      const response = await withRetry(
        () => ai.models.generateContent({ model, contents: [createUserContent([...attachments.map((a) => createPartFromBase64(a.base64, a.mime)), { text: user }])], config: cfg }),
        {
          signal,
          retryDelay: transientRetryDelay,
          onRetry: (attempt, delayMs) => send({ type: "status", message: `Gemini가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)` }),
        },
      );
      const text = response.text ?? "";
      if (!text.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈습니다. 다시 시도해 주세요.");
      const u = response.usageMetadata;
      const usage = u ? { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null } : null;
      const result = toTranscription(parseModelJson(text));
      if (!result) throw new GeminiError("BAD_RESPONSE", NOTHING_READ);
      ticket?.finish({ ok: true, model, usage });
      send({ type: "done", result, meta: { model, mock: false, elapsedMs: Date.now() - started, usage } });
    } catch (err) {
      const e = toGeminiError(err, model, "analyze");
      ticket?.finish({ ok: false, spent: signal.aborted || isSpentError(e.code), model, usage: null });
      if (signal.aborted) return;
      console.error("[api/lesson-plan/transcribe]", e.code, err);
      send({ type: "error", code: e.code, message: e.message, detail: e.detail });
    }
  });
}
