// 기록 화면의 '가장 약한 영역' 추이: 회차별 가장 낮은 영역 · 연속 횟수 · 공동/없음 · 바뀜 · 먼저 볼 세부 기준
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { buildAreaTrend, describeAreaTrend, TIE_EPS } = await importApp("src/lib/history/areaTrend.ts");
const { getRubric } = await importApp("src/lib/rubrics/index.ts");

const demo = getRubric("demo"); // posture · operation · special
const ids = demo.areas.map((a) => a.id);

/** 영역마다 모든 세부 기준을 같은 점수로 채운 기록. overrides: { "operation.questioning": 1 } */
function rec(rubric, perArea, overrides = {}) {
  const scores = {};
  rubric.areas.forEach((a, i) => {
    const v = perArea[i];
    scores[a.id] = {};
    for (const c of a.criteria) {
      const key = `${a.id}.${c.id}`;
      const s = key in overrides ? overrides[key] : v;
      if (s !== null && s !== undefined) scores[a.id][c.id] = { score: s, evidence: "", at: "" };
    }
    if (v === null) scores[a.id] = {};
  });
  return { report: { scores } };
}

test("회차마다 가장 낮은 영역을 찾고, 최근 몇 회 연속인지 센다", () => {
  const t = buildAreaTrend(demo, [
    rec(demo, [2, 4, 4]), // posture
    rec(demo, [3, 4, 4]), // posture
    rec(demo, [4, 2, 4]), // operation
    rec(demo, [4, 3, 4]), // operation
    rec(demo, [4, 2, 3]), // operation
  ]);
  assert.equal(t.rounds, 5);
  assert.deepEqual(t.weakest.map((r) => r.areaId), [ids[1]]);
  const [posture, operation] = t.rows;
  assert.equal(operation.weakestStreak, 3);
  assert.equal(operation.weakestCount, 3);
  assert.equal(posture.weakestStreak, 0);
  assert.equal(posture.weakestCount, 2);
  assert.equal(operation.latest, 2);
  assert.equal(operation.previous, 3);
  assert.equal(operation.change, -2, "첫 회 4 → 최근 2");
  assert.deepEqual(t.previousWeakest.map((r) => r.areaId), [ids[1]]);
});

test("모두 같으면 가장 약한 영역을 정하지 않는다 · 0.05점 이내는 공동", () => {
  const even = buildAreaTrend(demo, [rec(demo, [3, 3, 3])]);
  assert.deepEqual(even.weakest, []);
  assert.equal(describeAreaTrend(even).headline, "영역 점수가 고르게 나왔어요");
  const eps = TIE_EPS / 2;
  assert.ok(eps > 0);
  // 두 영역이 같은 점수로 가장 낮음 → 공동
  const tie = buildAreaTrend(demo, [rec(demo, [2, 2, 4])]);
  assert.deepEqual(tie.weakest.map((r) => r.areaId), [ids[0], ids[1]]);
  const d = describeAreaTrend(tie);
  assert.ok(d.headline.includes(demo.areas[0].label) && d.headline.includes(demo.areas[1].label) && d.headline.includes("2.0점"));
});

test("가장 약한 영역이 바뀌면 지난 회차의 영역이 어떻게 달라졌는지 알려 준다", () => {
  const t = buildAreaTrend(demo, [rec(demo, [2, 4, 4]), rec(demo, [2, 4, 4]), rec(demo, [4, 4, 2])]);
  assert.deepEqual(t.weakest.map((r) => r.areaId), [ids[2]]);
  assert.equal(t.rows[2].weakestStreak, 1);
  assert.equal(t.rows[0].weakestStreak, 0, "지금은 가장 낮지 않아 연속 0");
  const d = describeAreaTrend(t);
  assert.equal(d.streak, 1);
  const shift = d.details.find((x) => x.startsWith("지난 회차 가장 약했던 영역"));
  assert.ok(shift && shift.includes(demo.areas[0].label) && shift.includes("4.0점") && shift.includes("+2.0"), shift);
});

test("계속 같은 영역이면 '바뀜' 안내 없이 연속 횟수와 첫 회 대비를 보여 준다", () => {
  const t = buildAreaTrend(demo, [rec(demo, [4, 3, 4]), rec(demo, [4, 2, 4]), rec(demo, [4, 2, 4])]);
  const d = describeAreaTrend(t);
  assert.equal(d.streak, 3);
  assert.ok(!d.details.some((x) => x.startsWith("지난 회차 가장 약했던 영역")));
  assert.ok(d.details.some((x) => x.includes("첫 회 대비 −1.0점") && x.includes("3회 중 3회 가장 낮음")), d.details.join("|"));
});

test("기록이 하나뿐이면 가장 약한 영역만 (추이·연속 없음)", () => {
  const t = buildAreaTrend(demo, [rec(demo, [4, 1, 3])]);
  const d = describeAreaTrend(t);
  assert.ok(d.headline.startsWith("가장 약한 영역 — ") && d.headline.includes("1.0점"));
  assert.equal(d.streak, 1);
  assert.ok(!d.details.some((x) => x.includes("첫 회 대비")));
});

test("먼저 볼 세부 기준: 가장 약한 영역에서 최근 점수가 낮은 순 2개(같으면 채점표 순서)", () => {
  const opCrit = demo.areas[1].criteria;
  const overrides = { [`operation.${opCrit[2].id}`]: 1, [`operation.${opCrit[1].id}`]: 2 };
  const t = buildAreaTrend(demo, [rec(demo, [4, 3, 4], overrides)]);
  assert.deepEqual(t.weakCriteria.map((c) => [c.key, c.score]), [
    [`operation.${opCrit[2].id}`, 1],
    [`operation.${opCrit[1].id}`, 2],
  ]);
  const d = describeAreaTrend(t);
  assert.ok(d.details.some((x) => x.startsWith("먼저 볼 세부 기준: ") && x.includes(opCrit[2].label) && x.includes("1점")));
  // 같은 점수면 채점표 순서
  const flat = buildAreaTrend(demo, [rec(demo, [4, 2, 4])]);
  assert.deepEqual(flat.weakCriteria.map((c) => c.key), [`operation.${opCrit[0].id}`, `operation.${opCrit[1].id}`]);
});

test("점수가 없는 영역(채점표 개편 전 기록)은 건너뛰고, 비교할 영역이 둘 미만이면 정하지 않는다", () => {
  const t = buildAreaTrend(demo, [rec(demo, [null, 3, 4]), rec(demo, [2, 3, 4])]);
  assert.deepEqual(t.rows[0].values, [null, 2]);
  assert.deepEqual(t.weakest.map((r) => r.areaId), [ids[0]]);
  assert.equal(t.rows[0].change, null, "점수가 한 번뿐이면 첫 회 대비 없음");
  const lone = buildAreaTrend(demo, [rec(demo, [null, null, 4])]);
  assert.deepEqual(lone.weakest, []);
  assert.equal(describeAreaTrend(lone).headline, "비교할 영역 점수가 부족해요");
  assert.equal(describeAreaTrend(buildAreaTrend(demo, [])), null);
});

test("모든 모드의 채점표에서 동작한다 (수업나눔 4영역 포함)", () => {
  for (const mode of ["interview", "demo", "share"]) {
    const rubric = getRubric(mode);
    const perArea = rubric.areas.map((_, i) => (i === 1 ? 2 : 4));
    const t = buildAreaTrend(rubric, [rec(rubric, perArea), rec(rubric, perArea)]);
    assert.deepEqual(t.weakest.map((r) => r.areaId), [rubric.areas[1].id], mode);
    assert.equal(t.weakest[0].weakestStreak, 2, mode);
  }
});
