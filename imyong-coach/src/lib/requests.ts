import type { EvalMode } from "@/lib/schema/report";

/**
 * 선생님이 AI에게 덧붙이는 요청 사항 (모드별, 이 컴퓨터에 기억)
 * 분석할 때 지시문 끝에 [선생님 요청 사항]으로 붙습니다. 채점표·근거 원칙·응답 형식은 그대로 지킵니다.
 */

export const REQUEST_MAX = 800;
const key = (mode: EvalMode) => `imyong-coach:requests:${mode}`;

export function loadRequests(): Record<EvalMode, string> {
  const read = (mode: EvalMode) => {
    try {
      return window.localStorage.getItem(key(mode)) ?? "";
    } catch {
      return "";
    }
  };
  return { demo: read("demo"), interview: read("interview"), share: read("share") };
}

export function saveRequest(mode: EvalMode, text: string) {
  try {
    if (text.trim()) window.localStorage.setItem(key(mode), text);
    else window.localStorage.removeItem(key(mode));
  } catch {
    /* 사생활 보호 모드 등 */
  }
}

/** 눌러서 바로 넣는 예시 요청 */
export const REQUEST_CHIPS: Record<EvalMode, string[]> = {
  demo: [
    "예시 대사는 2문장 이내로 짧게 써 줘.",
    "시험장 평가위원처럼 더 엄격하게 채점해 줘.",
    "잘한 점도 충분히 짚어 줘.",
    "발문과 촉진 단계를 특히 자세히 봐 줘.",
    "행동지원 장면을 특히 자세히 봐 줘.",
  ],
  interview: [
    "예시 답변은 30초 안에 말할 수 있게 짧게 써 줘.",
    "시험장 평가위원처럼 더 엄격하게 채점해 줘.",
    "잘한 점도 충분히 짚어 줘.",
    "답변의 논리 구조(두괄식·근거)를 특히 자세히 봐 줘.",
    "말버릇과 군말을 특히 자세히 봐 줘.",
  ],
  share: [
    "예시 답변은 30초 안에 말할 수 있게 짧게 써 줘.",
    "시험장 평가위원처럼 더 엄격하게 채점해 줘.",
    "잘한 점도 충분히 짚어 줘.",
    "학생 특성에 맞춘 개별 지원을 특히 자세히 봐 줘.",
    "두괄식 구조와 시간 배분을 특히 자세히 봐 줘.",
  ],
};
