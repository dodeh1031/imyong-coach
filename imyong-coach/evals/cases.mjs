// 피드백 평가셋: 샘플 리포트(좋은 예)와 일부러 망친 리포트 → 품질 점검이 내야 할 결과
// 새 실패 유형을 발견하면 여기에 사례를 하나 추가하세요. (npm run eval · npm test에서 함께 실행)

/** 수업실연 샘플에 반말 질문 다섯 줄을 더하고 '경어 · 존중'을 4점·주어진 근거로 바꿈 */
const banmalTranscript = (evidence) => (r) => {
  r.transcript.push(
    { start: "02:00", end: "02:05", text: "자, 지금 무엇이 보여?" },
    { start: "02:10", end: "02:15", text: "그러면 어떻게 해야 돼?" },
    { start: "02:20", end: "02:25", text: "어떤 게 큰 거 같아?" },
    { start: "02:30", end: "02:35", text: "이건 어떻게 하는 건지 알겠어?" },
    { start: "02:40", end: "02:45", text: "다 같이 해 볼까?" },
  );
  r.scores.posture.respect = { score: 4, at: "02:00", evidence };
};

/** 수업실연 샘플에 한마디 칭찬 일곱 줄을 더하고 '긍정적 칭찬'을 4점·주어진 근거로 바꿈 */
const barePraiseTranscript = (evidence) => (r) => {
  const lines = ["잘했어요.", "최고!", "어, 잘해 주었습니다.", "잘했습니다.", "아, 잘해 주었습니다.", "훌륭해요!", "잘했어요."];
  lines.forEach((text, i) => r.transcript.push({ start: `03:${String(i * 5).padStart(2, "0")}`, end: `03:${String(i * 5 + 3).padStart(2, "0")}`, text }));
  r.scores.posture.praise = { score: 4, at: "03:00", evidence };
};

/** report를 바꾸는 함수와 기대 결과 { codes: 반드시 나와야 할 코드, clean: 문제가 하나도 없어야 함 } */
export const CASES = [
  { name: "수업실연 샘플은 깨끗함", mode: "demo", mutate: () => {}, expect: { clean: true } },
  { name: "심층면접 샘플은 깨끗함", mode: "interview", mutate: () => {}, expect: { clean: true } },
  { name: "수업나눔(경기) 샘플은 깨끗함", mode: "share", mutate: () => {}, expect: { clean: true } },
  {
    name: "발화 기록에 없는 인용(지어낸 말)",
    mode: "demo",
    mutate: (r) => {
      r.segments[0].quote = "여러분 오늘은 우주 탐험을 떠나 볼 거예요";
    },
    expect: { codes: ["quote_not_in_transcript"] },
  },
  {
    name: "반드시 보완(critical) 장면인데 관련 기준 점수가 높음",
    mode: "demo",
    mutate: (r) => {
      const s = r.segments.find((x) => x.criterion);
      s.sentiment = "critical";
      const [a, c] = s.criterion.split(".");
      r.scores[a][c].score = 4;
    },
    expect: { codes: ["critical_but_high_score"] },
  },
  {
    name: "잘한 점(strength) 장면인데 관련 기준 점수가 낮음",
    mode: "interview",
    mutate: (r) => {
      const s = r.segments.find((x) => x.criterion && x.sentiment === "strength");
      const [a, c] = s.criterion.split(".");
      r.scores[a][c].score = 2;
    },
    expect: { codes: ["strength_but_low_score"] },
  },
  {
    name: "막연한 채점 근거",
    mode: "interview",
    mutate: (r) => {
      r.scores.delivery.voice = { score: 4, at: "", evidence: "전반적으로 좋습니다." };
    },
    expect: { codes: ["vague_evidence"] },
  },
  {
    name: "근거가 '확인되지 않음'이면 막연한 근거가 아님",
    mode: "interview",
    mutate: (r) => {
      r.scores.delivery.voice = { score: 1, at: "", evidence: "영상에서 확인되지 않음 — 목소리가 들리지 않습니다." };
    },
    expect: { clean: true },
  },
  {
    name: "영상 길이를 넘는 타임스탬프",
    mode: "demo",
    durationSec: 300,
    mutate: () => {},
    expect: { codes: ["timestamp_out_of_range"] },
  },
  {
    name: "잘한 점만 있는 구간 피드백",
    mode: "demo",
    mutate: (r) => {
      for (const s of r.segments) s.sentiment = "strength";
      // 일관성 규칙(점수 ≥3)과 섞이지 않게 관련 기준을 비움
      for (const s of r.segments) s.criterion = "";
    },
    expect: { codes: ["unbalanced_segments"] },
  },
  {
    name: "꼬리 질문이 빠진 문항",
    mode: "interview",
    mutate: (r) => {
      r.questions[1].tailQuestions = [];
    },
    expect: { codes: ["missing_tail_questions"] },
  },
  {
    name: "두괄식 판정 첫 문장이 비었거나 발화 기록에 없음",
    mode: "interview",
    mutate: (r) => {
      r.questions[0].opening.quote = "";
      r.questions[2].opening.quote = "저는 행동지원 전문가가 되고 싶습니다";
    },
    expect: { codes: ["missing_opening", "opening_not_in_transcript"] },
  },
  {
    name: "경어 4점·'전 과정 경어'인데 발화 기록에 반말 질문이 여러 번 (근거가 언급하지 않음)",
    mode: "demo",
    mutate: banmalTranscript('전 과정에서 경어를 유지하며 "지윤아"처럼 이름을 부르고 학생 의사를 존중합니다.'),
    expect: { codes: ["honorific_claim_vs_transcript"] },
  },
  {
    name: "근거가 반말이 섞였음을 말하면 모순이 아님",
    mode: "demo",
    mutate: banmalTranscript('경어를 기본으로 쓰나 "지금 무엇이 보여?"처럼 반말 질문이 섞여 있습니다.'),
    expect: { clean: true },
  },
  {
    name: "반말이 여러 번이어도 이미 3점 이하로 깎았으면 모순이 아님",
    mode: "demo",
    mutate: (r) => {
      banmalTranscript("경어를 기본으로 쓰나 흔들립니다.")(r);
      r.scores.posture.respect.score = 3;
    },
    expect: { clean: true },
  },
  {
    name: "존댓말 질문('보여요?'·'볼까요?')과 '…볼까?' 한두 번은 반말로 세지 않음",
    mode: "demo",
    mutate: (r) => {
      r.transcript.push(
        { start: "02:00", end: "02:05", text: "지금 무엇이 보여요? 어떻게 해야 돼요? 어떤 게 큰가요? 이건 어떨까요? 같이 해 볼까?" },
        { start: "02:10", end: "02:15", text: "그다음엔 무엇을 할까?" },
      );
      r.scores.posture.respect = { score: 4, at: "02:00", evidence: '전 과정에서 경어를 유지하며 "지윤아"처럼 이름을 부릅니다.' };
    },
    expect: { clean: true },
  },
  {
    name: "칭찬 4점·'구체적 칭찬을 일관되게'인데 한마디 칭찬만 여러 번 (근거가 언급하지 않음)",
    mode: "demo",
    mutate: barePraiseTranscript('행동을 짚는 구체적인 칭찬과 격려를 일관되게 제공합니다.'),
    expect: { codes: ["praise_claim_vs_transcript"] },
  },
  {
    name: "근거가 한마디 칭찬이 잦음을 말하면 모순이 아님",
    mode: "demo",
    mutate: barePraiseTranscript('구체적인 칭찬도 있으나 "잘했어요" 같은 상투적 칭찬이 잦습니다.'),
    expect: { clean: true },
  },
  {
    name: "예전 기록(두괄식·꼬리 질문 필드 없음)은 탓하지 않음",
    mode: "interview",
    mutate: (r) => {
      for (const q of r.questions) {
        delete q.opening;
        delete q.tailQuestions;
      }
    },
    expect: { clean: true },
  },
];
