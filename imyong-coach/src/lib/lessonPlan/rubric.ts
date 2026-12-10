import type { RubricArea } from "@/lib/rubrics/types";

/**
 * 인천 교수·학습과정안 작성 연습용 점검표.
 *
 * 공식 근거 (인천광역시교육청 2027학년도 임용후보자 선정경쟁시험 제1차 시험 합격자 및 2차 시험 시행계획 공고, 2026. 12. 9.에서 직접 확인한 것):
 *  - 교수·학습과정안 작성: 1.7.(목) 09:00~10:00, 1문항, 60분, 배점 10점(초등·특수(유·초) 공통). 제2차 시험 문제는 비공개.
 *  - 답안지 2매(단면) · 초안 작성 용지 1매(양면). 지워지거나 번지지 않는 같은 종류의 검은색 필기구(연필·사인펜·다른 색 불가).
 *  - 수정은 두 줄(═)을 긋고, 수정테이프·수정액 불가. 가로선을 그어 답안란의 줄을 늘릴 수 있음(응시자 작성 부분 안에서만).
 *  - 강조용 밑줄·기호 등 답안 내용 이외의 표시는 불가(일반적인 글쓰기 교정 부호는 가능).
 *  - 요구한 가짓수가 정해진 문항은 첫 번째로 쓴 것부터 요구한 가짓수까지만 채점.
 *  - 채점하지 않는 답안: 답안란 밖에 쓴 부분 · 식별이 불가능한 부분 · 연필·수정액으로 쓴 부분 · 개인 정보를 드러내거나 암시하는 표시가 있는 답안지 전체(수험번호·성명란 제외).
 *  - 수업실연 문제는 교수·학습과정안 작성 문제와 서로 다름.
 *
 * 공식 평가 요소·배점별 채점기준은 공고 어디에도 공개되어 있지 않으므로, 아래 영역·기준은 교수·학습과정안이 일반적으로 갖추는 요소와
 * 위 작성 규정을 바탕으로 연습용으로 구성한 것입니다. 실제 채점기준이 아닙니다.
 */

export const LESSON_PLAN_FACTS = {
  exam: "인천광역시교육청 2027학년도 임용후보자 선정경쟁시험",
  noticeDate: "2026. 12. 9.",
  examDate: "2027. 1. 7.(목) 09:00~10:00",
  minutes: 60,
  points: 10,
  sheets: "답안지 2매(단면) · 초안 작성 용지 1매(양면)",
} as const;

export const LESSON_PLAN_SOURCE =
  "인천광역시교육청 2027학년도 2차 시험 시행계획 공고(2026. 12. 9.)의 교수·학습과정안 작성(1문항·60분·10점, 답안지 2매 단면) 규정에 맞춘 연습용 점검표입니다. 시험 문제와 평가 요소·채점기준은 공개되지 않아, 교수·학습과정안이 일반적으로 갖추는 요소로 구성한 것이며 실제 채점기준이 아닙니다.";

export const LESSON_PLAN_AREAS: RubricArea[] = [
  {
    id: "goal",
    label: "학습목표·성취기준",
    description: "무엇을 할 수 있게 하는 수업인지가 분명하고 교육과정과 이어지는가",
    criteria: [
      {
        id: "clarity",
        label: "학습목표의 명확성",
        description: "학습목표를 '~할 수 있다'처럼 관찰·평가할 수 있는 행동으로 쓰고, 한 차시에 해낼 수 있는 크기인가",
      },
      {
        id: "standard",
        label: "성취기준·교육과정 연계",
        description: "문제에서 준 성취기준·단원·학년군(또는 기본 교육과정)과 학습목표·활동이 이어지는가",
      },
    ],
  },
  {
    id: "learner",
    label: "학습자 이해·지원",
    description: "문제에 나온 학생의 특성이 목표·활동·지원에 실제로 반영되는가",
    criteria: [
      {
        id: "profile",
        label: "학생 실태 반영",
        description: "문제에 제시된 학생의 현재 수준·특성·강점을 활동 난이도, 자료, 상호작용 방식에 반영했는가",
      },
      {
        id: "support",
        label: "개별화 지원 방안",
        description: "촉진 위계·과제 분석·보조공학·AAC·시각적 지원 등 학생별 지원을 구체적인 방법으로 적었는가",
      },
    ],
  },
  {
    id: "activity",
    label: "교수·학습 활동",
    description: "도입–전개–정리가 목표를 향해 짜였고, 교사와 학생이 무엇을 하는지 구체적인가",
    criteria: [
      {
        id: "flow",
        label: "단계별 흐름과 시간 배분",
        description: "도입·전개·정리(또는 문제가 요구한 단계)가 빠짐없이 있고 시간 배분이 한 차시 안에 들어가는가",
      },
      {
        id: "align",
        label: "목표–활동–평가의 일관성",
        description: "활동이 학습목표를 이루게 하고, 평가가 그 활동에서 나온 결과를 보는 구조인가",
      },
      {
        id: "detail",
        label: "교사 발문·학생 반응의 구체성",
        description: "교사의 발문·시범·피드백과 예상되는 학생 반응(구어·AAC·몸짓 등)을 실제 수업처럼 구체적으로 썼는가",
      },
    ],
  },
  {
    id: "assess",
    label: "평가",
    description: "무엇을 어떤 방법·기준으로 확인하고 다음 수업에 어떻게 잇는가",
    criteria: [
      {
        id: "method",
        label: "평가 방법·기준의 구체성",
        description: "평가 내용, 방법(관찰·수행 등), 성공 기준(예: 몇 단계 중 몇 단계를 촉진 없이)이 학생 수준에 맞게 구체적인가",
      },
      {
        id: "feedback",
        label: "피드백·환류",
        description: "평가 결과를 학생에게 주는 피드백과 다음 차시·개별화교육계획(IEP)에 반영하는 방법이 있는가",
      },
    ],
  },
  {
    id: "writing",
    label: "작성 규정·표현",
    description: "공고의 답안 작성 규정을 지키고 60분 안에 읽기 쉽게 썼는가",
    criteria: [
      {
        id: "rules",
        label: "문제 요구·작성 규정 준수",
        description: "문제가 요구한 항목·가짓수·형식을 지키고, 개인정보(이름·학교명 등)나 강조 기호 없이 답안란 안에 썼는가",
      },
      {
        id: "expression",
        label: "간결·명료한 표현과 분량",
        description: "항목별로 정리하고 문장이 짧고 정확하며, 손글씨 2매에 담을 만한 분량인가",
      },
    ],
  },
];

export const LESSON_PLAN_CRITERIA = LESSON_PLAN_AREAS.flatMap((a) => a.criteria.map((c) => ({ id: `${a.id}.${c.id}`, label: c.label, area: a.label, description: c.description })));

export function lessonPlanCriterionLabel(id: string): string {
  return LESSON_PLAN_CRITERIA.find((c) => c.id === id)?.label ?? id;
}
