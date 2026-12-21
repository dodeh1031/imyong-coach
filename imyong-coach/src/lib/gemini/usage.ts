import type { TokenUsage } from "@/lib/gemini/events";

/** Gemini 응답의 usageMetadata 중 이 앱이 쓰는 칸 (SDK 타입의 일부) */
interface UsageMetadataLike {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

/**
 * Gemini 응답의 토큰 사용량을 이 앱의 TokenUsage로 바꿈 (서버·브라우저 공용)
 *
 * 보통 합계(total)는 입력+출력+추론과 같습니다. 그런데 어떤 응답은 합계가 그보다 훨씬 커서
 * (2026-12-20 Helium으로 13분 영상 1회: 합계 256,722 · 입력+출력+추론 39,285) 입력 토큰 칸만 믿으면 예상 비용이 크게 낮게 나옵니다.
 * 합계가 더 크면 그 차이를 입력으로 넣어 계산합니다 — 영상이 차지하는 토큰이 입력 칸에 안 잡힌 것으로 보고 있지만
 * 확정은 아니므로, 실제 청구액은 Google AI Studio에서 확인해야 합니다. 차이가 없으면(지금의 Hydrogen·Neon) 값이 그대로입니다.
 */
export function toTokenUsage(u: UsageMetadataLike | null | undefined): TokenUsage | null {
  if (!u) return null;
  const output = u.candidatesTokenCount ?? null;
  const thoughts = u.thoughtsTokenCount ?? null;
  const total = u.totalTokenCount ?? null;
  let prompt = u.promptTokenCount ?? null;
  if (prompt !== null && total !== null) {
    const implied = total - (output ?? 0) - (thoughts ?? 0);
    if (implied > prompt) prompt = implied;
  }
  return { prompt, output, thoughts, total };
}

/** 여러 번 채점한 토큰 사용량 합계 (비용 계산용, 서버·브라우저 공용) */
export function sumUsage(list: (TokenUsage | null)[]): TokenUsage | null {
  const present = list.filter((u): u is TokenUsage => u !== null);
  if (present.length === 0) return null;
  const add = (k: keyof TokenUsage) => (present.some((u) => u[k] !== null) ? present.reduce((sum, u) => sum + (u[k] ?? 0), 0) : null);
  return { prompt: add("prompt"), output: add("output"), thoughts: add("thoughts"), total: add("total") };
}
