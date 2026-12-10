import type { LessonPlanResult } from "@/lib/lessonPlan/types";

/**
 * 인천 교수·학습과정안 연습용 예시: 직접 만든 연습 문제와, 일부러 빈틈을 둔 과정안, 거기에 맞춘 샘플 피드백.
 * (모의 모드·자동 점검·'예시 넣기' 버튼용. 실제 시험 문제가 아니며 실제 AI 판단도 아닙니다.)
 */
export const SAMPLE_LESSON_PROMPT = [
  "[연습 문제 — 직접 만든 예시이며 실제 시험 문제가 아닙니다]",
  "특수학급 3~4학년군 국어 '상황에 맞는 인사말 하기' 1차시 수업입니다.",
  "학생 A는 두 낱말 수준의 구어를 사용하며 그림 카드(AAC)로 의사를 표현하고, 친숙한 교사의 시범이 있을 때 따라 말하기를 합니다.",
  "다음 조건을 모두 반영하여 교수·학습과정안을 작성하시오.",
  "① 학습목표를 1개 쓸 것",
  "② 도입·전개·정리 단계별 교수·학습 활동을 쓸 것",
  "③ 학생 A를 위한 지원 방안을 2가지 쓸 것",
  "④ 평가 방법과 평가 기준을 쓸 것",
].join("\n");

export const SAMPLE_LESSON_PLAN = [
  "1. 학습목표: 아침에 친구와 만났을 때 그림 카드나 말로 인사할 수 있다.",
  "2. 교수·학습 활동",
  "· 도입(5분): 인사 노래를 들려주고 오늘 배울 내용을 안내한다.",
  "· 전개(25분): 교사가 인사하는 모습을 시범 보이고 학생이 따라 해 보게 한다. 짝과 역할놀이를 한다. 잘하면 칭찬한다.",
  "· 정리(10분): 오늘 배운 것을 이야기해 보고 다음 시간을 예고한다.",
  "3. 학생 A 지원 방안",
  "① 그림 카드(AAC)에 '안녕'을 넣어 언제든 눌러서 인사하게 한다.",
  "② 교사가 먼저 말하는 시범을 보인 뒤 따라 말하도록 촉진한다.",
  "③ 친구가 인사하면 웃으며 대답하게 지도한다.",
  "4. 평가: 수업 중 관찰하여 평가한다.",
].join("\n");

export const SAMPLE_LESSON_PLAN_RESULT: LessonPlanResult = {
  requirements: [
    { requirement: "학습목표를 1개 쓸 것", status: "met", evidence: "아침에 친구와 만났을 때 그림 카드나 말로 인사할 수 있다.", advice: "" },
    {
      requirement: "도입·전개·정리 단계별 교수·학습 활동을 쓸 것",
      status: "partial",
      evidence: "교사가 인사하는 모습을 시범 보이고 학생이 따라 해 보게 한다.",
      advice: "각 단계에서 교사 발문과 학생 A의 예상 반응(AAC·두 낱말 구어)을 한 줄씩 더 쓰세요.",
    },
    {
      requirement: "학생 A를 위한 지원 방안을 2가지 쓸 것",
      status: "partial",
      evidence: "그림 카드(AAC)에 '안녕'을 넣어 언제든 눌러서 인사하게 한다.",
      advice: "지원이 3가지 적혀 있어요. 요구한 2가지만 남기세요(공고: 초과분은 채점하지 않고, 처음 쓴 것부터 요구한 가짓수까지만 채점).",
    },
    { requirement: "평가 방법과 평가 기준을 쓸 것", status: "partial", evidence: "수업 중 관찰하여 평가한다.", advice: "'어떤 행동을 어느 정도 하면 성공인지' 기준(예: 촉진 없이 2회 중 1회)을 쓰세요." },
  ],
  // 25개 기준(표의 평가기준)을 모두 한 번씩. 점수·사유는 아래 SAMPLE_LESSON_PLAN에 맞춘 예시
  scores: [
    { id: "goal.disability", score: 4, reason: "학생 A의 AAC·두 낱말 구어 수준에 맞게 '그림 카드나 말로' 인사하도록 정했어요." },
    { id: "goal.individual", score: 3, reason: "학생 A 수준은 반영했지만 목표가 하나뿐이고 카드 누르기·따라 말하기 같은 행동을 세분해 쓰지 않았어요." },
    { id: "goal.topic", score: 4, reason: "문제의 '상황에 맞는 인사말 하기'에 기초한 목표예요. '상황'이 아침 만남 하나로 좁아요." },
    { id: "goal.functional", score: 5, reason: "친구와 만났을 때 인사하기는 일상생활에서 바로 쓰는 기능적 목표예요." },
    { id: "goal.statement", score: 3, reason: "조건('아침에 친구와 만났을 때')과 행동('인사할 수 있다')은 있으나 수락기준(몇 회·어느 정도 촉진)이 없어요." },
    { id: "activity.introGoal", score: 2, reason: "도입에 '오늘 배울 내용을 안내한다'만 있고 학습목표·학습문제를 학생 수준에 맞게 제시하는 방법이 없어요." },
    { id: "activity.introPrior", score: 1, reason: "선행지식이나 지난 학습을 점검하는 내용이 없어요." },
    { id: "activity.introMotivation", score: 4, reason: "인사 노래로 흥미를 끌고 주제와도 맞아요. 학생 A가 노래에서 할 역할은 없어요." },
    { id: "activity.bodyActivity", score: 3, reason: "시범 → 따라 하기 → 짝 역할놀이로 목표 활동은 있으나 한 문장에 뭉쳐 단계가 보이지 않아요." },
    { id: "activity.bodyMethod", score: 3, reason: "말하기·듣기에 시범과 역할놀이를 쓴 점은 적절하지만 어떤 상황에서 하는지 구체적이지 않아요." },
    { id: "activity.bodyIndividualize", score: 3, reason: "AAC와 시범·촉진 지원은 있으나 활동 자체를 수준별로 달리 제시한 내용이 없고, 지원이 3가지로 요구(2가지)를 넘었어요." },
    { id: "activity.bodyInteraction", score: 3, reason: "짝과 역할놀이로 학생 간 상호작용은 있으나 학생 A의 짝 구성·역할과 자기주도 활동은 보이지 않아요." },
    { id: "activity.bodyQuestioning", score: 1, reason: "사고를 촉진하는 발문과 지명 계획이 쓰여 있지 않아요." },
    { id: "activity.wrapUp", score: 3, reason: "'오늘 배운 것 이야기하기·다음 시간 예고'는 있으나 과제·정리정돈·인사가 없고, 두 낱말 구어 학생에게 '이야기해 보기'는 어려워요." },
    { id: "activity.wrapReward", score: 2, reason: "'잘하면 칭찬한다'뿐이라 무엇을 어떻게 보상하는지 계획이 없어요." },
    { id: "assess.link", score: 2, reason: "평가가 '관찰'뿐이라 목표(조건·행동)를 이루었는지 확인하는 구조로 이어지지 않아요." },
    { id: "assess.plan", score: 2, reason: "'수업 중 관찰'만 있고 평가 시기·도구(체크리스트 등)·기준·유의점이 없어요." },
    { id: "material.leveled", score: 3, reason: "AAC 그림 카드를 쓰지만 학생 수준별로 자료를 달리 준비한다는 내용은 없어요." },
    { id: "material.media", score: 3, reason: "인사 노래·그림 카드를 쓰지만 언제 어떻게 쓰는지 사용 시점이 구체적이지 않아요." },
    { id: "material.contingency", score: 1, reason: "학생 A가 카드를 누르지 않을 때 등 예기치 못한 상황의 대책이 없어요." },
    { id: "overall.time", score: 4, reason: "도입 5·전개 25·정리 10분으로 배분했어요. 전개에 활동이 몰려 있어 25분이 빠듯해 보여요." },
    { id: "overall.creativity", score: 3, reason: "인사 노래·역할놀이는 무난하지만 학생 A만을 위한 새로운 장치는 보이지 않아요." },
    { id: "overall.coherence", score: 3, reason: "노래 → 시범·역할놀이 → 정리 흐름은 자연스러우나 평가가 활동과 이어지지 않아요." },
    { id: "overall.board", score: 1, reason: "판서 계획이 없어요. (문제에 요구 없음 — 쓰면 좋은 항목)" },
    { id: "overall.language", score: 4, reason: "개조식으로 간결하게 써서 읽기 쉬워요." },
  ],
  rules: [
    { rule: "개인정보 없음", status: "ok", note: "이름·학교명 등 본인을 드러내는 표현이 없어요." },
    { rule: "요구 가짓수(지원 방안 2가지)", status: "bad", note: "지원 방안이 ①②③ 3가지예요. 3번째는 채점되지 않을 수 있어요." },
    { rule: "강조 표시 없음", status: "ok", note: "별표·밑줄 같은 강조 기호가 없어요." },
    { rule: "분량", status: "warn", note: "글자 수는 짧은 편이에요. 손글씨로 답안지 2매에 옮겨 써 보며 남는 줄에 평가 기준을 보강하세요." },
  ],
  fixes: [
    {
      quote: "수업 중 관찰하여 평가한다.",
      problem: "평가 대상·방법·성공 기준이 없어 목표 달성을 판단할 수 없어요.",
      rewrite: "평가: 만났을 때 그림 카드나 말로 인사하는지 수행 관찰(체크리스트). 기준 — 촉진 없이 2회 중 1회 성공(상), 시범 후 성공(중), 신체 촉진 필요(하). 결과는 다음 차시 촉진 수준 결정에 반영.",
      criterion: "assess.plan",
    },
    {
      quote: "③ 친구가 인사하면 웃으며 대답하게 지도한다.",
      problem: "문제가 지원 방안을 2가지로 정했는데 3가지를 썼어요.",
      rewrite: "(③ 삭제) ①②에 촉진 위계(시범 → 부분 촉진 → 독립)를 한 줄 덧붙여 2가지를 더 구체적으로 쓰기",
      criterion: "activity.bodyIndividualize",
    },
    {
      quote: "교사가 인사하는 모습을 시범 보이고 학생이 따라 해 보게 한다.",
      problem: "교사 발문과 학생 A의 예상 반응이 없어 실제 수업 장면이 그려지지 않아요.",
      rewrite: "교사: \"안녕, 학생 A\"(손 흔들며 시범) → 학생 A: '안녕' 카드 누르거나 \"안녕\" 따라 말하기 → 교사: 즉시 \"목소리로 인사했네\"라고 구체적으로 칭찬",
      criterion: "activity.bodyQuestioning",
    },
    {
      quote: "1. 학습목표: 아침에 친구와 만났을 때 그림 카드나 말로 인사할 수 있다.",
      problem: "조건과 행동은 있으나 어느 정도 해내면 목표를 이룬 것인지(수락기준)가 없어요.",
      rewrite: "1. 학습목표: 아침에 친구와 만났을 때 학생 A는 시범을 본 뒤 그림 카드나 말로 2회 중 1회 인사할 수 있다.",
      criterion: "goal.statement",
    },
  ],
  strengths: [
    "학습목표가 '인사할 수 있다'처럼 관찰 가능한 행동이에요: \"그림 카드나 말로 인사할 수 있다\".",
    "학생 A의 AAC를 활동과 지원에 실제로 연결했어요: \"그림 카드(AAC)에 '안녕'을 넣어\".",
    "개조식으로 단계별 시간(5·25·10분)을 적어 한눈에 읽혀요.",
  ],
  summary:
    "목표와 단계 구성은 갖췄고 학생 A의 AAC를 활용한 점이 좋아요. 가장 급한 보완은 ① 평가 방법에 시기·도구와 성공 기준을 쓰는 것, ② 지원 방안을 문제가 정한 2가지로 줄이고 촉진 위계를 구체화하는 것입니다. 다음 연습은 60분 안에 이 두 가지를 먼저 쓰고 남는 시간에 교사 발문·학생 반응을 채워 보세요. (연습용 점검표 기준이며 실제 채점이 아닙니다.)",
};

/**
 * 손글씨 사진을 글로 옮겨 적은 결과 예시(모의 모드·자동 점검용). 위 예시 과정안을 두 쪽으로 나누고,
 * AI가 읽기 어려웠던 두 곳을 [낱말?]·[판독불가]로 표시한 모양입니다. 실제 AI가 읽은 결과가 아닙니다.
 */
const SAMPLE_LINES = SAMPLE_LESSON_PLAN.split("\n");
export const SAMPLE_LESSON_PLAN_HANDWRITING = {
  pages: [
    { page: 1, text: SAMPLE_LINES.slice(0, 5).join("\n").replace("역할놀이를", "[역할놀이?]를") },
    { page: 2, text: SAMPLE_LINES.slice(5).join("\n").replace("웃으며", "[판독불가]") },
  ],
  warnings: ["2번째 쪽 아래쪽이 조금 흐려요."],
};
