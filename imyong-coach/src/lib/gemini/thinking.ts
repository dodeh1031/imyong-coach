import type { ThinkingConfig, ThinkingLevel } from "@google/genai";

/**
 * 요청 config에 펼쳐 넣을 생각(추론) 수준 설정 (서버·브라우저 공용)
 * - 2.5 이하(gemini-2…)는 지원하지 않으므로 항상 비움
 * - override(.env.local의 GEMINI_THINKING_LEVEL)가 있으면 그 값을 보내고, 없으면 비워서 모델 기본값을 씀
 */
export function thinkingConfigFor(model: string, override: ThinkingLevel | null = null): { thinkingConfig?: ThinkingConfig } {
  if (model.startsWith("gemini-2")) return {};
  return override ? { thinkingConfig: { thinkingLevel: override } } : {};
}
