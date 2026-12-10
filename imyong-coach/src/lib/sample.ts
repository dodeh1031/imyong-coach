import { useSessionStore } from "@/lib/store";

/**
 * 처음 쓰는 사람이 바로 연습할 수 있는 샘플 문항 (이 앱에서 만든 연습용 — 기출 아님).
 * 추천: 심층면접 · 평가원 10분형 시간(구상형 4분 · 즉답형 2문항 합계 5분).
 */
export const SAMPLE_INTERVIEW = `구상형 1. 통합학급 담임교사가 학생 A의 반복되는 문제행동을 이유로 통합 수업 참여를 꺼리고 있다. 특수교사로서 담임교사와 협력하여 학생 A의 통합교육을 지원할 방안 2가지를 말하시오.

즉답형 1. 학생 A의 보호자가 "특수학급에 가면 친구들과 멀어질 것 같다"며 특수학급 입급을 거부한다. 보호자와 어떻게 상담하겠는가?

즉답형 2. 교사로서 가장 중요하다고 생각하는 역량 한 가지와, 그 역량을 기르기 위한 첫해 계획을 말하시오.`;

/** 샘플 문항을 입력 화면에 채움 (모드·문항·시간 조건) */
export function loadSampleQuestion() {
  const s = useSessionStore.getState();
  s.setMode("interview");
  s.setPromptText(SAMPLE_INTERVIEW);
  s.setTimeLimits({ preparedMin: 4, instantMin: 5, note: "샘플: 평가원 10분형" });
}

/** 꼬리 질문 하나당 답변 시간(분) · 한 번에 이어서 연습할 수 있는 최대 개수 */
export const TAIL_MIN_PER_QUESTION = 2;
export const TAIL_MAX_COUNT = 3;

let tailSeq = 0;

/** 앞 문항 요약을 한 줄로 — '구상형·즉답형' 글자가 있으면 실전 모드가 문항을 잘못 나누므로 바꿈 */
function contextLine(base: string): string {
  return base.replace(/\s+/g, " ").replace(/즉답형/g, "즉답").replace(/구상형/g, "구상").trim();
}

/**
 * 꼬리 질문으로 즉답 연습 문항 만들기 (실전 모드에서 구상 없이 바로 시작 · 질문을 소리로 읽어 줌).
 * 질문이 여러 개면 한꺼번에 나오고 순서대로 답합니다(질문당 2분).
 */
export function loadTailQuestions(questions: string[], base?: string) {
  const list = questions.map((q) => q.trim()).filter(Boolean).slice(0, TAIL_MAX_COUNT);
  if (list.length === 0) return;
  const s = useSessionStore.getState();
  s.setMode("interview");
  const context = base?.trim() ? `(앞 문항: ${contextLine(base)})\n\n` : "";
  s.setPromptText(`${context}${list.map((q, i) => `즉답형 ${i + 1}. ${q}`).join("\n")}`);
  s.setTailDrill({ id: ++tailSeq, count: list.length });
  s.setTimeLimits({
    preparedMin: null,
    instantMin: list.length * TAIL_MIN_PER_QUESTION,
    note: `꼬리 질문 즉답 연습: 구상 없이 바로, 질문 ${list.length}개 · 질문당 ${TAIL_MIN_PER_QUESTION}분`,
  });
}
