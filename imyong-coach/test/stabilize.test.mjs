// 점수 안정화(두 번 채점해 평균): 2단계 채점에서는 영상 인식 없이 채점만 두 번
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { sumUsage } = await importApp("src/lib/gemini/usage.ts");
const { judgeRepeated } = await importApp("src/lib/ai/twoStage.ts");
const { GeminiError } = await importApp("src/lib/gemini/server/errors.ts");
const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");

test("sumUsage: 칸마다 합치고, 한쪽에만 값이 있으면 그 값, 모두 없으면 null", () => {
  assert.equal(sumUsage([]), null);
  assert.equal(sumUsage([null, null]), null);
  assert.deepEqual(sumUsage([{ prompt: 100, output: 10, thoughts: 5, total: 115 }, null]), { prompt: 100, output: 10, thoughts: 5, total: 115 });
  assert.deepEqual(
    sumUsage([
      { prompt: 100, output: 10, thoughts: null, total: null },
      { prompt: 50, output: 20, thoughts: 7, total: null },
    ]),
    { prompt: 150, output: 30, thoughts: 7, total: null },
  );
});

/** 채점 엔진 흉내: 호출 순서대로 점수를 바꿔 돌려줌 (발화 기록은 인식 단계 것을 붙이므로 응답에는 없음) */
function fakeJudge(scoresByCall, { failCalls = [], hold = 0 } = {}) {
  const state = { calls: 0, active: 0, maxActive: 0 };
  const judge = async ({ onChars }) => {
    const i = state.calls++;
    state.active++;
    state.maxActive = Math.max(state.maxActive, state.active);
    await new Promise((r) => setTimeout(r, hold));
    state.active--;
    if (failCalls.includes(i)) throw new GeminiError("BAD_RESPONSE", `채점 ${i + 1} 실패`);
    const raw = structuredClone(SAMPLE_REPORTS.demo);
    delete raw.mode;
    delete raw.followUp;
    delete raw.transcript;
    raw.scores.operation.questioning.score = scoresByCall[i];
    onChars?.(1000 * (i + 1));
    return { text: JSON.stringify(raw), usage: { prompt: 1000, output: 100 * (i + 1), thoughts: null, total: null } };
  };
  return { judge, state };
}

const base = (judge, extra = {}) => ({
  judge,
  system: "s",
  userText: "u",
  attachments: [],
  perception: { transcript: SAMPLE_REPORTS.demo.transcript, observations: [], setting: "" },
  mode: "demo",
  durationSec: 900,
  previous: null,
  signal: new AbortController().signal,
  ...extra,
});

test("judgeRepeated: 안정화를 끄면 채점 한 번, 평균·갈린 기준 표시 없음", async () => {
  const { judge, state } = fakeJudge([4]);
  const out = await judgeRepeated({ ...base(judge), repeat: 1 });
  assert.equal(state.calls, 1);
  assert.equal(out.runs, 1);
  assert.equal(out.report.scores.operation.questioning.score, 4);
  assert.equal(out.report.consistency, undefined);
  assert.equal(out.report.transcript.length, SAMPLE_REPORTS.demo.transcript.length, "발화 기록은 인식 단계 것");
});

test("judgeRepeated: 안정화를 켜면 채점만 두 번(동시에) 하고 평균·각 점수·합친 사용량을 돌려줌", async () => {
  const { judge, state } = fakeJudge([2, 5], { hold: 20 });
  const seen = [];
  const out = await judgeRepeated({ ...base(judge, { onChars: (n) => seen.push(n) }), repeat: 2 });
  assert.equal(state.calls, 2);
  assert.equal(state.maxActive, 2, "두 채점을 동시에 보냄");
  assert.equal(out.runs, 2);
  const cell = out.report.scores.operation.questioning;
  assert.equal(cell.score, 3.5);
  assert.deepEqual(cell.runs, [2, 5]);
  assert.equal(out.report.consistency.runs, 2);
  assert.ok(out.report.consistency.spread.some((s) => s.key === "operation.questioning" && s.scores.join() === "2,5"), "3점 갈린 기준을 알림");
  assert.deepEqual(out.usage, { prompt: 2000, output: 300, thoughts: null, total: null });
  assert.ok(seen.length === 2 && seen.at(-1) === 1500, `진행률은 두 채점의 평균 글자 수 (${seen})`);
});

test("judgeRepeated: 한쪽이 실패하면 성공한 한 번만 쓰고(runs 1), 둘 다 실패하면 첫 오류를 던짐", async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const one = fakeJudge([3, 4], { failCalls: [0] });
    const out = await judgeRepeated({ ...base(one.judge), repeat: 2 });
    assert.equal(out.runs, 1);
    assert.equal(out.report.scores.operation.questioning.score, 4, "성공한 두 번째 결과");
    assert.equal(out.report.consistency, undefined);
    assert.equal(out.usage.output, 200);

    const none = fakeJudge([3, 4], { failCalls: [0, 1] });
    await assert.rejects(judgeRepeated({ ...base(none.judge), repeat: 2 }), /채점 1 실패/);
  } finally {
    console.warn = warn;
  }
});

test("judgeRepeated: 취소하면 결과를 쓰지 않고 취소 오류로 끝남", async () => {
  const ac = new AbortController();
  const { judge } = fakeJudge([3, 4], { hold: 20 });
  const run = judgeRepeated({ ...base(judge, { signal: ac.signal }), repeat: 2 });
  ac.abort();
  await assert.rejects(run, (err) => err.name === "AbortError");
});

test("runRepeated: Gemini 직접 분석처럼 리포트를 바로 돌려주는 실행도 같은 규칙(평균·한쪽 실패·취소·한 번)", async () => {
  const { runRepeated } = await importApp("src/lib/consistency.ts");
  const report = (score) => {
    const r = structuredClone(SAMPLE_REPORTS.demo);
    r.scores.operation.questioning.score = score;
    return r;
  };
  const usage = (n) => ({ prompt: n, output: 1, thoughts: null, total: null });
  const signal = new AbortController().signal;

  const both = await runRepeated({ repeat: 2, mode: "demo", signal, run: async (i) => ({ report: report([2, 4][i]), usage: usage(10 * (i + 1)) }) });
  assert.equal(both.runs, 2);
  assert.equal(both.report.scores.operation.questioning.score, 3);
  assert.equal(both.usage.prompt, 30);

  const warn = console.warn;
  console.warn = () => {};
  try {
    const half = await runRepeated({
      repeat: 2,
      mode: "demo",
      signal,
      run: async (i) => {
        if (i === 0) throw new Error("첫 번째 실패");
        return { report: report(5), usage: usage(7) };
      },
    });
    assert.equal(half.runs, 1);
    assert.equal(half.report.scores.operation.questioning.score, 5);
    assert.equal(half.report.consistency, undefined);
    await assert.rejects(runRepeated({ repeat: 2, mode: "demo", signal, run: async (i) => { throw new Error(`실패 ${i}`); } }), /실패 0/);
  } finally {
    console.warn = warn;
  }

  const calls = [];
  const single = await runRepeated({ repeat: 1, mode: "demo", signal, run: async (i) => (calls.push(i), { report: report(3), usage: null }) });
  assert.deepEqual(calls, [0]);
  assert.equal(single.runs, 1);
  assert.equal(single.usage, null);

  const ac = new AbortController();
  const aborted = runRepeated({ repeat: 2, mode: "demo", signal: ac.signal, run: async () => (await new Promise((r) => setTimeout(r, 10)), { report: report(3), usage: null }) });
  ac.abort();
  await assert.rejects(aborted, (err) => err.name === "AbortError");
});
