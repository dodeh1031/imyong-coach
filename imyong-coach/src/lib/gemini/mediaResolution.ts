import type { GenerateContentConfig } from "@google/genai";
import { isMediaResolutionRejection } from "@/lib/gemini/server/errors";

/**
 * 영상 해상도 낮추기(mediaResolution) 설정을 모델이 거부(400)하면 그 설정만 빼고 한 번 더 요청 (서버·브라우저 공용)
 * dropped가 true면 이번 분석은 기본 해상도로 읽은 것이라 영상 토큰·비용이 예상보다 클 수 있습니다.
 */
export async function callWithMediaResolutionFallback<T>(
  cfg: GenerateContentConfig,
  call: (c: GenerateContentConfig) => Promise<T>,
  onDrop?: (err: unknown) => void,
): Promise<{ value: T; dropped: boolean }> {
  try {
    return { value: await call(cfg), dropped: false };
  } catch (err) {
    if (!cfg.mediaResolution || !isMediaResolutionRejection(err)) throw err;
    onDrop?.(err);
    const { mediaResolution: _drop, ...rest } = cfg;
    void _drop;
    return { value: await call(rest), dropped: true };
  }
}
