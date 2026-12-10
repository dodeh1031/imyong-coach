// 발화 기록 근거 연결: 채점 근거 시각·구간 인용문·만능틀 표현·면접 첫 문장이 발화 조각에 정확히 이어지는지
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const ev = await importApp("src/lib/transcriptEvidence.ts");
const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");

const chunks = [
  { start: "00:00", end: "00:08", text: "안녕하세요, 오늘 수업의 주제는 분수의 덧셈입니다." },
  { start: "00:10", end: "00:20", text: "먼저 지난 시간에 배운 내용을 떠올려 볼까요? 알겠죠?" },
  { start: "00:30", end: "00:42", text: "모둠별로 분수 막대를 가지고 두 수를 합쳐 보세요." },
  { start: "01:05", end: "01:15", text: "잘했어요. 정리하겠습니다." },
];

test("chunkAt: 시각이 속한 조각, 틈은 3초까지, 그 밖은 -1", () => {
  assert.equal(ev.chunkAt(chunks, 0), 0);
  assert.equal(ev.chunkAt(chunks, 15), 1);
  assert.equal(ev.chunkAt(chunks, 44), 2, "조각이 끝난 직후(틈 3초 이내)는 앞 조각");
  assert.equal(ev.chunkAt(chunks, 50), -1, "너무 먼 틈은 연결하지 않음");
  assert.equal(ev.chunkAt(chunks, 9.5), 1, "시작 1초 전은 다음 조각");
  assert.equal(ev.chunkAt([], 5), -1);
});

test("chunksQuoting: 띄어쓰기·문장부호가 달라도 찾고, 짧은 인용문은 무시", () => {
  assert.deepEqual(ev.chunksQuoting(chunks, "분수 막대를 가지고 두 수를 합쳐 보세요"), [2]);
  assert.deepEqual(ev.chunksQuoting(chunks, "지난시간에 배운 내용을 떠올려 볼까요"), [1]);
  assert.deepEqual(ev.chunksQuoting(chunks, "네"), [], "너무 짧으면 흔한 말이라 연결하지 않음");
  assert.deepEqual(ev.chunksQuoting(chunks, "전혀 없는 말을 길게 적었습니다"), []);
});

test("chunksQuoting: 같은 말이 여러 번 나오면 시각 힌트에 가까운 것을 먼저", () => {
  const rep = [
    { start: "00:00", end: "00:05", text: "자 그럼 시작해 볼까요" },
    { start: "01:00", end: "01:05", text: "자 그럼 시작해 볼까요" },
  ];
  assert.deepEqual(ev.chunksQuoting(rep, "자 그럼 시작해 볼까요", 61), [0, 1], "최대 2곳, 시간순");
});

test("citationsByChunk: 채점 근거 시각·구간 인용문·만능틀 표현이 해당 조각에 붙는다", () => {
  const base = SAMPLE_REPORTS.demo;
  const report = {
    ...base,
    transcript: chunks,
    segments: [
      { ...base.segments[0], title: "분수 막대 활동", start: "00:30", end: "00:42", quote: "분수 막대를 가지고 두 수를 합쳐 보세요", observation: "구체물 활동" },
    ],
    alternatives: [{ ...base.alternatives[0], original: "알겠죠", at: "00:12", problem: "확인 질문이 아닌 군말" }],
  };
  const map = ev.citationsByChunk(report);
  const kinds = (i) => (map.get(i) ?? []).map((c) => c.kind);
  assert.ok(kinds(2).includes("segment"), "인용문이 있는 조각에 구간 피드백");
  assert.ok(!kinds(0).includes("segment"));
  // '알겠죠'는 6자 미만이라 글자로는 못 찾고 시각(00:12)으로 조각 1에 붙는다
  assert.ok(kinds(1).includes("alternative"), "짧은 표현은 시각으로 연결");
  for (const list of map.values()) assert.ok(list.length <= 4, "한 조각에 최대 4개");
});

test("citationsByChunk: 발화 기록이 없으면 빈 지도, 시각이 형식에 안 맞으면 건너뜀", () => {
  const base = SAMPLE_REPORTS.demo;
  assert.equal(ev.citationsByChunk({ ...base, transcript: undefined }).size, 0);
  const map = ev.citationsByChunk({ ...base, transcript: chunks, segments: [{ ...base.segments[0], start: "??", quote: "", observation: "x" }], alternatives: [] });
  assert.ok(map instanceof Map);
});

test("샘플 리포트: 근거 시각이 실제 발화 기록과 이어진다(수업실연·심층면접)", () => {
  for (const mode of ["demo", "interview"]) {
    const report = SAMPLE_REPORTS[mode];
    assert.ok((report.transcript?.length ?? 0) > 0, `${mode} 샘플에 발화 기록이 있어야 근거 표시를 볼 수 있음`);
    const map = ev.citationsByChunk(report);
    assert.ok(map.size >= 3, `${mode}: 근거로 표시되는 발화가 3개 이상 (실제 ${map.size})`);
    for (const i of map.keys()) assert.ok(i >= 0 && i < report.transcript.length);
  }
});
