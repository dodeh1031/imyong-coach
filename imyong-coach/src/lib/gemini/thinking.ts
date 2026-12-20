import { ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { MODEL_OPTIONS } from "@/lib/models";

const LEVELS: Record<"low" | "medium" | "high", ThinkingLevel> = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

/**
 * 요청 config에 펼쳐 넣을 생각(추론) 수준 설정 (서버·브라우저 공용)
 * - 2.5 이하(gemini-2…)는 지원하지 않으므로 항상 비움
 * - override(.env.local의 GEMINI_THINKING_LEVEL)가 있으면 그 값이 우선
 * - 없으면 src/lib/models.ts에서 그 모델에 고정해 둔 값, 그것도 없으면 비워서 모델 기본값을 씀
 */
export function thinkingConfigFor(model: string, override: ThinkingLevel | null = null): { thinkingConfig?: ThinkingConfig } {
  if (model.startsWith("gemini-2")) return {};
  if (override) return { thinkingConfig: { thinkingLevel: override } };
  const fixed = MODEL_OPTIONS.find((m) => m.id === model)?.thinkingLevel;
  return fixed ? { thinkingConfig: { thinkingLevel: LEVELS[fixed] } } : {};
}
