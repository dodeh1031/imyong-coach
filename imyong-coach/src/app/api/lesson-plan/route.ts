import { createUserContent, type GenerateContentConfig } from "@google/genai";
import { createGeminiClient, getGeminiConfig, resolveModel } from "@/lib/gemini/server/config";
import { GeminiError, toGeminiError, transientRetryDelay } from "@/lib/gemini/server/errors";
import { ndjsonResponse } from "@/lib/gemini/server/ndjson";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { NO_KEY_MESSAGE, sleep, withRetry } from "@/lib/gemini/server/util";
import { judgeRetryDelay } from "@/lib/ai/judges";
import { resolveJudge } from "@/lib/ai/engines";
import { getEnv } from "@/lib/server/env";
import { guardFailNdjson, guardRequest, isSpentError, meterAi } from "@/lib/server/guard";
import { buildLessonPlanSystem, buildLessonPlanUser, lessonPlanJudgeAddendum } from "@/lib/lessonPlan/prompt";
import { toLessonPlanResult } from "@/lib/lessonPlan/normalize";
import {
  lessonPlanPayloadSchema,
  lessonPlanResultSchema,
  type LessonPlanEvent,
  type LessonPlanPayload,
  type LessonPlanResult,
} from "@/lib/lessonPlan/types";
import { SAMPLE_LESSON_PLAN_RESULT } from "@/lib/mock/sampleLessonPlan";

/**
 * POST /api/lesson-plan  (JSON: LessonPlanPayload)
 * 인천 교수·학습과정안 작성 연습: 쓴 글(과정안)을 연습용 점검표로 읽고 피드백합니다. 영상·업로드 없이 글만 보냅니다.
 * 채점 엔진은 Gemini 또는 고른 엔진(ChatGPT 플랜·OpenAI·Claude·Grok·OpenRouter·내 PC 모델)이며, 글만 읽으므로 2단계가 필요 없습니다.
 */
const BAD_FORMAT = "AI 응답 형식이 맞지 않습니다. 다시 시도해 주세요.";

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailNdjson(guard);
  const config = getGeminiConfig();
  let payload: LessonPlanPayload | null = null;
  try {
    payload = lessonPlanPayloadSchema.parse(await request.json());
  } catch {
    payload = null;
  }
  const model = resolveModel(config, payload?.model);
  const engine = payload?.engine ?? "gemini";
  // 글만 보내는 짧은 요청이라 '구간 다시 연습'과 같은 사용 종류·하루 한도로 셈
  const metered =
    payload && !config.mock ? await meterAi(guard.caller, { kind: "practice", engine, paidBy: engine === "chatgpt" ? "user-plan" : "server", model }) : null;
  if (metered && !metered.ok) return guardFailNdjson(metered);
  const ticket = metered?.ticket;

  return ndjsonResponse<LessonPlanEvent>(request, async (send, signal) => {
    const started = Date.now();
    try {
      if (!payload) throw new GeminiError("BAD_REQUEST", "과정안 확인 요청 형식이 올바르지 않습니다.");
      if (!payload.planText.trim()) throw new GeminiError("BAD_REQUEST", "쓴 과정안이 비어 있어요.");
      if (config.mock) {
        send({ type: "status", message: "모의 확인 중 (GEMINI_MOCK=1 — 실제 AI가 아닙니다)" });
        await sleep(600, signal);
        send({ type: "done", result: SAMPLE_LESSON_PLAN_RESULT, meta: { model: "mock", mock: true, elapsedMs: Date.now() - started, usage: null } });
        return;
      }
      const system = buildLessonPlanSystem();
      const user = buildLessonPlanUser(payload);
      const schema = toGeminiJsonSchema(lessonPlanResultSchema);

      let raw: unknown;
      let usedModel = model;
      let usage: { prompt: number | null; output: number | null; thoughts: number | null; total: number | null } | null = null;

      if (engine !== "gemini") {
        const target = await resolveJudge(engine, getEnv());
        usedModel = target.model;
        send({ type: "status", message: `${target.label}이(가) 과정안을 읽는 중… (30초~1분${target.paidBy === "user-plan" ? " · ChatGPT 플랜 사용" : ""})` });
        const res = await withRetry(
          () => target.judge({ system: `${system}\n${lessonPlanJudgeAddendum(JSON.stringify(schema))}`, text: user, attachments: [], signal }),
          {
            signal,
            retryDelay: judgeRetryDelay,
            onRetry: (attempt, delayMs) => send({ type: "status", message: `서버가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)` }),
          },
        );
        if (!res.text.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈습니다. 다시 시도해 주세요.");
        raw = parseModelJson(res.text);
        usage = res.usage;
      } else {
        if (!config.apiKey) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
        const ai = createGeminiClient({ ...config, apiKey: config.apiKey });
        const cfg: GenerateContentConfig = {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 16384,
          abortSignal: signal,
          ...(model.startsWith("gemini-2") ? { temperature: 0.4 } : {}),
          ...(config.thinkingLevel && !model.startsWith("gemini-2") ? { thinkingConfig: { thinkingLevel: config.thinkingLevel } } : {}),
        };
        send({ type: "status", message: "AI가 과정안을 읽는 중… (30초~1분)" });
        const response = await withRetry(() => ai.models.generateContent({ model, contents: [createUserContent([{ text: user }])], config: cfg }), {
          signal,
          retryDelay: transientRetryDelay,
          onRetry: (attempt, delayMs) => send({ type: "status", message: `Gemini가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)` }),
        });
        const text = response.text ?? "";
        if (!text.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈습니다. 다시 시도해 주세요.");
        const u = response.usageMetadata;
        usage = u ? { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null } : null;
        raw = parseModelJson(text);
      }

      const result: LessonPlanResult | null = toLessonPlanResult(raw);
      if (!result) throw new GeminiError("BAD_RESPONSE", BAD_FORMAT);
      ticket?.finish({ ok: true, model: usedModel, usage });
      send({ type: "done", result, meta: { model: usedModel, mock: false, elapsedMs: Date.now() - started, usage } });
    } catch (err) {
      const e = toGeminiError(err, model, "analyze");
      ticket?.finish({ ok: false, spent: signal.aborted || isSpentError(e.code), model, usage: null });
      if (signal.aborted) return;
      console.error("[api/lesson-plan]", e.code, err);
      send({ type: "error", code: e.code, message: e.message, detail: e.detail });
    }
  });
}
