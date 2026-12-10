// 경기도 수업나눔·수업설계역량 모드: 채점표 · 응답 형식 · 지시문 · 시간 조건 · 샘플
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { EVAL_MODES, buildResponseSchema } = await importApp("src/lib/schema/report.ts");
const { getRubric, overallScore } = await importApp("src/lib/rubrics/index.ts");
const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
const { toReport } = await importApp("src/lib/gemini/server/normalize.ts");
const { buildSystemInstruction, buildUserPrompt, buildPerceptionInstruction } = await importApp("src/lib/gemini/server/prompt.ts");
const { lintReport } = await importApp("src/lib/quality/reportLint.ts");
const { limitsForMode, EMPTY_TIME_LIMITS } = await importApp("src/lib/timeLimits.ts");
const { initialTimes, recordLimitSec, examTimeLimits } = await importApp("src/lib/exam.ts");
const { pickPriorities } = await importApp("src/lib/followUp.ts");
const { MODE_META } = await importApp("src/lib/constants.ts");
const { newRecord, buildHistoryFile, parseHistoryFile } = await importApp("src/lib/history/files.ts");

test("share 모드가 등록되어 있고 채점표는 4영역 × 3기준(id 중복 없음)", () => {
  assert.ok(EVAL_MODES.includes("share"));
  const rubric = getRubric("share");
  assert.equal(rubric.mode, "share");
  assert.equal(rubric.areas.length, 4);
  const ids = rubric.areas.flatMap((a) => a.criteria.map((c) => `${a.id}.${c.id}`));
  assert.equal(ids.length, 12);
  assert.equal(new Set(ids).size, 12);
  assert.ok(MODE_META.share.label && MODE_META.share.alternativeLabel);
});

test("채점표 출처: 공식 채점기준이 아닌 연습용 점검표라고 밝히고 공고 근거를 적음", () => {
  const { source } = getRubric("share");
  assert.ok(source.includes("공개되지 않아"), "공식 평가 요소 비공개를 밝힘");
  assert.ok(source.includes("실제 채점기준이 아닙니다"));
  assert.ok(source.includes("제2023-517호") && source.includes("수업나눔"), "2024학년도 수업나눔 공고 근거");
  assert.ok(source.includes("수업설계역량"), "2026학년도~ 수업설계역량");
  assert.ok(MODE_META.share.description.includes("연습용"));
});

test("응답 형식: 문항별 점수·자기점검표·수업 흐름 없이 구간 피드백·문항 요구·채점·대체 답변", () => {
  const schema = buildResponseSchema(getRubric("share"));
  const keys = Object.keys(schema.shape);
  assert.deepEqual(keys, ["transcript", "segments", "conditionChecks", "scores", "alternatives", "summary"]);
  const scoreKeys = Object.keys(schema.shape.scores.shape);
  assert.deepEqual(scoreKeys, ["design", "learner", "connect", "delivery"]);
});

test("샘플 리포트가 응답 형식을 통과하고 100점 환산·품질 점검이 정상", () => {
  const raw = structuredClone(SAMPLE_REPORTS.share);
  delete raw.mode;
  const report = toReport(raw, "share", 600);
  assert.equal(report.mode, "share");
  assert.equal(report.conditionChecks.length, 3);
  const score = overallScore(getRubric("share"), report.scores);
  assert.ok(score >= 40 && score <= 100, `점수 ${score}`);
  assert.deepEqual(lintReport(SAMPLE_REPORTS.share, { durationSec: 600 }), []);
});

test("모델이 항목을 빼먹어도 채점표 형식과 안 맞으면 거부(지어내지 않음)", () => {
  const raw = structuredClone(SAMPLE_REPORTS.share);
  delete raw.mode;
  delete raw.scores.delivery.timing;
  assert.throws(() => toReport(raw, "share", 600), /채점표 형식/);
});

test("지시문: 연습용 점검표 · 두괄식·시간 배분 · 문항 요구 · 경기 공고 구성", () => {
  const sys = buildSystemInstruction("share");
  for (const k of [
    "수업나눔·수업설계역량 점검표",
    "[수업나눔·수업설계역량 작성 순서]",
    "공식 평가 요소·채점기준은 공개되어 있지 않으므로",
    "design.reflection",
    "delivery.structure",
    "delivery.timing",
    "conditionChecks",
    "수업나눔 즉답형 여러 문항, 또는 수업설계역량 구상형 1문항",
  ])
    assert.ok(sys.includes(k), `지시문에 '${k}'`);
  assert.ok(!sys.includes("flowChecklist"), "수업 흐름 점검은 수업실연 전용");
  assert.ok(!sys.includes("conclusionFirst"), "면접 문항별 두괄식 JSON 필드는 면접 전용");
  assert.ok(buildPerceptionInstruction("share").includes("수업나눔"));
});

test("사용자 프롬프트: 평가 모드 이름 · 문제지 이름 · 구상형/즉답형 시간 조건", () => {
  const text = buildUserPrompt({
    mode: "share",
    promptText: "[수업나눔 1] 학생 A의 참여 지원 방안을 말하시오.",
    durationSec: 540,
    timeLimits: { ...EMPTY_TIME_LIMITS, instantMin: 10, note: "경기 2024학년도 수업나눔" },
  });
  assert.ok(text.includes("평가 모드: 수업나눔·수업설계역량"));
  assert.ok(text.includes("[문제지: 수업나눔·수업설계역량 문항]"));
  assert.ok(text.includes("즉답형 답변 시간: 10분"));
  assert.ok(text.includes("시도교육청 조건 메모: 경기 2024학년도 수업나눔"));
});

test("시간 조건: share는 구상형·즉답형 시간만 남김 (수업실연 시간은 섞이지 않음)", () => {
  const l = limitsForMode({ ...EMPTY_TIME_LIMITS, lessonMin: 15, preparedMin: 5, instantMin: null, note: "" }, "share");
  assert.equal(l.lessonMin, null);
  assert.equal(l.preparedMin, 5);
});

test("실전 모드 기본값: 수업설계역량 = 구상 10분 + 구상형 답변 5분, 녹화 제한 5분", () => {
  const t = initialTimes("share", null, null);
  assert.deepEqual([t.planMin, t.preparedMin, t.instantMin, t.lessonMin], [10, 5, null, null]);
  assert.equal(recordLimitSec("share", t).sec, 300);
  assert.deepEqual(examTimeLimits("share", t), { preparedMin: 5, instantMin: null });
  // 수업나눔(즉답형 10분): 구상 없음
  const talk = { planMin: 0, lessonMin: null, preparedMin: null, instantMin: 10 };
  assert.equal(recordLimitSec("share", talk).sec, 600);
});

test("다음 연습에서 집중할 점: 문항 요구 미충족과 critical 장면이 먼저", () => {
  const points = pickPriorities(SAMPLE_REPORTS.share);
  assert.ok(points.length >= 3);
  assert.ok(points.some((p) => p.label === "반드시 보완"), "critical 장면");
  assert.ok(points.some((p) => p.label.startsWith("문항 요구")), "문항 요구 부분 충족/미충족");
  assert.ok(!points.some((p) => p.label.includes("수업 조건")), "수업 조건이라는 말은 수업실연 전용");
});

test("수업나눔 기록도 백업 파일로 내보냈다가 다시 불러올 수 있다 (세 모드 모두)", () => {
  const records = EVAL_MODES.map((mode) =>
    newRecord({ mode, title: `${mode} 연습`, promptText: "문항", durationSec: 120, report: SAMPLE_REPORTS[mode], meta: null }),
  );
  const back = parseHistoryFile(buildHistoryFile(records));
  assert.equal(back.length, EVAL_MODES.length, "형식 오류로 빠진 기록이 없어야 함");
  assert.deepEqual(back.map((r) => r.mode).sort(), [...EVAL_MODES].sort());
  const share = back.find((r) => r.mode === "share");
  assert.equal(share.report.mode, "share");
  assert.equal(share.source, "imported");
});
