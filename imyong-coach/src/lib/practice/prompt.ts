import { MODE_META } from "@/lib/constants";
import { formatSeconds } from "@/lib/format";
import type { PracticePayload } from "@/lib/practice/types";
import type { EvalMode } from "@/lib/schema/report";

/** 구간 다시 연습 확인용 AI 지시문 (전체 분석보다 짧고 좁게) */
export function buildPracticeSystem(mode: EvalMode): string {
  const exam = MODE_META[mode].label;
  return [
    `당신은 특수교사 임용 2차 ${exam} 코치입니다.`,
    "수험생이 지난 분석에서 지적받은 한 장면을 다시 연습해 찍은 짧은 영상을 봅니다. 이 장면의 구간 다시 연습 결과를 판단하세요.",
    "",
    "[판단 원칙]",
    "1. [지난 피드백]에서 지적한 점이 이번 영상에서 고쳐졌는지만 판단합니다. 다른 장면·다른 기준은 평가하지 않습니다(새로 생긴 큰 문제만 remaining에 1개까지).",
    "2. 영상에서 실제로 보고 들은 것만 근거로 씁니다. 그 장면이 없거나 소리가 들리지 않으면 verdict는 unclear입니다.",
    "3. verdict: improved=지적한 점이 분명히 고쳐짐 / partly=일부 고쳐졌으나 부족 / not_yet=여전히 같은 문제 / unclear=영상으로 판단하기 어려움.",
    mode === "demo"
      ? "4. 수업실연은 학생 없이 혼자 하는 시연입니다. 가상의 학생 반응을 관찰한 것처럼 쓰지 말고, 교사의 발문·설명·기다림·촉진만 봅니다."
      : mode === "share"
        ? "4. 수업나눔·수업설계역량은 수업에 대해 말로 답하는 시간입니다. 답변의 구조(핵심 → 근거 → 실천), 학생 특성에 맞춘 구체성, 전달(속도·발음·시선)만 봅니다."
        : "4. 심층면접은 답변의 구조(핵심 → 근거 → 실천), 문항과의 관련성, 전달(속도·발음·시선)만 봅니다.",
    "5. 학생 이름·법령 조항을 지어내지 않습니다. 예시가 필요하면 '학생 A'처럼 씁니다.",
    "6. good·remaining은 짧고 구체적으로(영상 근거 포함). nextTry는 다음 시도에서 바로 할 한 가지 행동이나 대사입니다.",
    "7. score는 [관련 기준]이 있을 때만 1~5점(5 매우 우수 · 4 우수 · 3 보통 · 2 미흡 · 1 매우 미흡), 없으면 null입니다. 지난 점수에 끌려가지 말고 이번 영상만 봅니다.",
    "8. transcript는 이번 영상의 발화를 들리는 그대로 짧게 적습니다. 시각은 이 연습 영상 기준 MM:SS입니다.",
    "",
    "[작성 순서] transcript → verdict → score → good → remaining → nextTry → summary(2~3문장: 판정 → 가장 좋아진 점 → 다음에 할 것). 모든 문장은 한국어로 씁니다.",
  ].join("\n");
}

export function buildPracticeUser(p: PracticePayload): string {
  const t = p.target;
  const where = t.end && t.end !== t.at ? `${t.at}~${t.end}` : t.at;
  const lines = [
    `[문제]\n${p.promptText.trim() || "(입력 없음)"}`,
    "",
    `[다시 연습할 장면] ${t.label} (지난 영상 ${where})${t.stage ? ` · 단계: ${t.stage}` : ""}`,
    t.criterionLabel ? `[관련 기준] ${t.criterionLabel}` : "[관련 기준] 없음 (score는 null)",
    t.original ? `[그때 한 말·행동] "${t.original}"` : "",
    `[지난 피드백] ${t.feedback}`,
    `[개선 방법] ${t.suggestion}`,
    t.example ? `[추천 예시] ${t.example}` : "",
    "",
    `[이번 연습 영상] 길이 ${p.durationSec ? formatSeconds(p.durationSec) : "알 수 없음"} — 위 장면만 다시 해 본 영상입니다.`,
  ];
  const requests = p.customInstructions?.trim();
  if (requests) lines.push("", `[선생님 요청 사항 — 판단 원칙을 지키는 범위에서 반영]\n${requests}`);
  return lines.filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}
