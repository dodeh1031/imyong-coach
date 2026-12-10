import { LESSON_PLAN_FACTS } from "@/lib/lessonPlan/rubric";

/**
 * 쓰는 동안 컴퓨터가 바로 알려 주는 간단한 점검 (AI 호출 없음, 비용 없음).
 * 공고에서 '채점하지 않는다'고 한 개인정보 노출을 미리 알려 주는 정도만 합니다. 판단은 참고용입니다.
 */
export interface LocalNote {
  id: "school" | "phone" | "email" | "id" | "emphasis";
  text: string;
}

const PATTERNS: { id: LocalNote["id"]; re: RegExp; text: string }[] = [
  { id: "school", re: /[가-힣A-Za-z0-9]{2,}(?:초등학교|중학교|고등학교|특수학교|유치원|교육청)/, text: "학교·기관 이름처럼 보이는 말이 있어요. 문제에 나온 이름이 아니라면 본인을 드러낼 수 있으니 'A 학교'처럼 바꾸세요." },
  { id: "phone", re: /0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/, text: "전화번호처럼 보이는 숫자가 있어요." },
  { id: "email", re: /[\w.+-]+@[\w-]+\.[\w.-]+/, text: "이메일 주소가 있어요." },
  { id: "id", re: /수험\s*번호|성명|이름\s*[:：]/, text: "수험번호·성명을 답안 안에 쓰지 마세요 (정해진 칸에만 씁니다)." },
  { id: "emphasis", re: /[★☆※▶▷◆◇♥♡]|(?:^|\n)\s*\*\*[^*\n]+\*\*/, text: "강조용 별표·기호가 있어요. 공고는 답안 내용 이외의 표시(강조 밑줄·기호)를 금지해요." },
];

export function localNotes(planText: string, promptText = ""): LocalNote[] {
  const out: LocalNote[] = [];
  for (const p of PATTERNS) {
    const m = planText.match(p.re);
    if (!m) continue;
    // 문제에 이미 나온 말(가상 학교 이름 등)은 지적하지 않음
    if (p.id === "school" && promptText.includes(m[0])) continue;
    out.push({ id: p.id, text: p.text });
  }
  return out;
}

/** 쓴 시간이 제한을 넘었는지 */
export const overLimit = (spentSec: number) => spentSec > LESSON_PLAN_FACTS.minutes * 60;
