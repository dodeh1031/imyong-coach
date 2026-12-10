// 기록 화면의 '가장 약한 영역' 추이: 가장 약한 영역·연속 횟수·첫 회 대비·먼저 볼 세부 기준 · 바뀐 경우 · 고른 경우 · 휴대폰 너비
import fs from "node:fs";
import { historyFile, importHistory } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "기록 화면 가장 약한 영역 추이";

/** 영역마다 세부 기준을 같은 점수로 채운 리포트 (overrides: { "operation.questioning": 1 }) */
function withScores(report, rubric, perArea, overrides = {}) {
  const out = structuredClone(report);
  rubric.areas.forEach((a, i) => {
    out.scores[a.id] ??= {};
    for (const c of a.criteria) {
      const key = `${a.id}.${c.id}`;
      out.scores[a.id][c.id] = { ...(out.scores[a.id][c.id] ?? { evidence: "근거", at: "00:10" }), score: key in overrides ? overrides[key] : perArea[i] };
    }
  });
  return out;
}

async function makeHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { getRubric } = await importApp("src/lib/rubrics/index.ts");
  const mk = (mode, k, report, title) => {
    const createdAt = new Date(Date.UTC(2026, 10, 10 + k * 3, 5, 0)).toISOString();
    return { id: `area-${mode}-${k}`, version: 1, createdAt, updatedAt: createdAt, mode, title, promptText: "테스트", durationSec: 600, report, meta: null, hasVideo: false };
  };
  const demo = getRubric("demo"); // 기본 자세 · 수업 운영 능력 · 특수교과의 수업
  const op = demo.areas[1].criteria;
  const records = [];
  // 수업실연 5회: 기본 자세(1~2회) → 수업 운영 능력(3~5회, 3회 연속)
  [[2, 4, 4], [3, 4, 4], [4, 2, 4], [4, 3, 4], [4, 2, 3]].forEach((v, k) => {
    const overrides = k === 4 ? { [`operation.${op[2].id}`]: 1 } : {};
    records.push(mk("demo", k, withScores(SAMPLE_REPORTS.demo, demo, v, overrides), `수업실연 연습 ${k + 1}`));
  });
  // 심층면접 2회: 가장 약한 영역이 바뀜 (영역 0 → 영역 1)
  const iv = getRubric("interview");
  [[2, 4, 4, 4, 4, 4], [4, 2, 4, 4, 4, 4]].forEach((v, k) => records.push(mk("interview", k, withScores(SAMPLE_REPORTS.interview, iv, v.slice(0, iv.areas.length)), `면접 연습 ${k + 1}`)));
  // 수업나눔 1회: 모든 영역이 같은 점수
  const share = getRubric("share");
  records.push(mk("share", 0, withScores(SAMPLE_REPORTS.share, share, share.areas.map(() => 3)), "수업나눔 연습 1"));
  return { file: historyFile(records), demo, op, iv };
}

export default async function run(t) {
  const { file, demo, op, iv } = await makeHistory();
  const path = t.tmp("area-history.json");
  fs.writeFileSync(path, JSON.stringify(file));
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const note = () => page.locator('[role=note][aria-label="가장 약한 영역"] >> visible=true');
  const areaCard = () => page.locator('section:has(h2:text("영역별 변화")) >> visible=true');

  t.step("1. 수업실연: 가장 약한 영역 · 3회 연속 · 첫 회 대비 · 먼저 볼 세부 기준");
  await page.goto(`${t.base}/history`);
  await importHistory(page, path);
  await visible("text=새 기록 8개").waitFor();
  await visible('[role=tab]:has-text("수업실연")').click();
  await note().waitFor();
  const text = await note().innerText();
  t.ok(text.includes(`가장 약한 영역 — ${demo.areas[1].label} 1.9점`), `headline: ${text.split("\n")[0]}`);
  t.ok(text.includes("3회 연속 가장 낮음"), "streak badge");
  t.ok(text.includes(`${demo.areas[1].label}: 첫 회 대비 −2.1점, 보이는 5회 중 3회 가장 낮음`), "change since first round");
  t.ok(text.includes(`먼저 볼 세부 기준: ${op[2].label} 1점`), `weakest criteria: ${text.split("\n").at(-1)}`);
  t.ok(!text.includes("지난 회차 가장 약했던 영역"), "same weakest area as last time → no 'changed' line");

  t.step("2. 영역별 변화 표: 가장 약한 영역 줄에만 '가장 약함' 표시");
  const rows = areaCard().locator("tbody tr");
  t.ok((await rows.count()) === 3, "3 area rows");
  const badges = await areaCard().locator("tbody th", { hasText: "가장 약함" }).allInnerTexts();
  t.ok(badges.length === 1 && badges[0].includes(demo.areas[1].label), `badge only on weakest: ${badges.join("|")}`);
  await areaCard().screenshot({ path: t.shot("area-trend.png") });

  t.step("3. 심층면접: 가장 약한 영역이 바뀌면 지난 회차의 그 영역이 어떻게 달라졌는지");
  await visible('[role=tab]:has-text("심층면접")').click();
  await note().waitFor();
  const iText = await note().innerText();
  t.ok(iText.includes(`가장 약한 영역 — ${iv.areas[1].label} 2.0점`), `headline: ${iText.split("\n")[0]}`);
  t.ok(!iText.includes("연속 가장 낮음"), "streak of 1 is not shown as a badge");
  t.ok(iText.includes(`지난 회차 가장 약했던 영역: ${iv.areas[0].label} → 이번 4.0점 (+2.0)`), "previous weakest area improved");

  t.step("4. 수업나눔: 영역 점수가 같으면 '고르게' (가장 약한 영역을 억지로 정하지 않음)");
  await visible('[role=tab]:has-text("수업나눔")').click();
  await note().waitFor();
  t.ok((await note().innerText()).includes("영역 점수가 고르게 나왔어요"), "even scores");
  t.ok((await areaCard().locator("tbody th", { hasText: "가장 약함" }).count()) === 0, "no 가장 약함 badge");

  t.step("5. 휴대폰 너비에서 넘치지 않음");
  await visible('[role=tab]:has-text("수업실연")').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await note().waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no horizontal scroll (overflow ${overflow}px)`);
  await note().screenshot({ path: t.shot("area-trend-mobile.png") });

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
