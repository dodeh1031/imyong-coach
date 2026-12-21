// 기록 화면: 세부 기준별 변화표 (요약·툴팁·정렬·휴대폰 너비·기록 열기)
import fs from "node:fs";
import { historyFile, importHistory, pickOption } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "세부 기준별 변화표";

/** 수업실연 5회(점수 흐름을 일부러 만듦) + 심층면접 2회 */
async function makeHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const fixed = {
    "operation.questioning": [2, 2, 3, 2, 2], // 계속 낮음
    "operation.feedback": [2, 3, 3, 4, 5], // 많이 오름
    "posture.pacing": [4, 4, 5, 4, 2], // 최근 떨어짐
  };
  const records = [];
  for (let k = 0; k < 5; k++) {
    const report = structuredClone(SAMPLE_REPORTS.demo);
    let j = 0;
    for (const [areaId, crits] of Object.entries(report.scores)) {
      for (const [critId, cs] of Object.entries(crits)) {
        const key = `${areaId}.${critId}`;
        cs.score = fixed[key] ? fixed[key][k] : Math.max(1, Math.min(5, 3 + ((j + k) % 3) - (j % 2 === 0 ? 0 : 1) + (k >= 3 ? 1 : 0)));
        cs.evidence = `${k + 1}회 ${key} 근거: 학생 A에게 관련 발화를 했습니다.`;
        cs.at = `0${k}:1${j % 10}`;
        j++;
      }
    }
    if (k === 0) {
      // 채점표 개편 전 기록처럼 일부 기준 없음
      delete report.scores.special.supportStaff;
      delete report.scores.operation.engagement;
    }
    const createdAt = new Date(Date.UTC(2026, 10, 10 + k * 3, 5, 0)).toISOString();
    records.push({ id: `trend-demo-${k}`, version: 1, createdAt, updatedAt: createdAt, mode: "demo", title: `수업실연 연습 ${k + 1}`, promptText: "테스트", durationSec: 600, report, meta: null, hasVideo: false });
  }
  for (let k = 0; k < 2; k++) {
    const report = structuredClone(SAMPLE_REPORTS.interview);
    const createdAt = new Date(Date.UTC(2026, 10, 1 + k, 5, 0)).toISOString();
    records.push({ id: `trend-int-${k}`, version: 1, createdAt, updatedAt: createdAt, mode: "interview", title: `면접 연습 ${k + 1}`, promptText: "테스트", durationSec: 300, report, meta: null, hasVideo: false });
  }
  return historyFile(records);
}

export default async function run(t) {
  const file = t.tmp("trend-history.json");
  fs.writeFileSync(file, JSON.stringify(await makeHistory()));
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const card = () => page.locator('section:has(h2:text("세부 기준별 변화")) >> visible=true');

  t.step("1. 기록 불러오기 → 수업실연 탭의 세부 기준별 변화");
  await page.goto(`${t.base}/history`);
  await importHistory(page, file);
  await visible("text=새 기록 7개").waitFor();
  await visible('[role=tab]:has-text("수업실연")').click();
  await card().waitFor();
  const heads = await card().locator("thead th button").allInnerTexts();
  t.ok(heads.length === 5 && heads[0].startsWith("1회") && heads[4].startsWith("5회"), "5 round columns");

  t.step("2. 요약: 계속 낮은 · 오른 · 떨어진 기준");
  const hl = await card().locator("div.grid > div").allInnerTexts();
  t.ok(hl[0].includes("발문") && hl[0].includes("2→2"), "persistent weak: 발문 2→2");
  t.ok(hl[1].includes("피드백 · 오류 지도") && hl[1].includes("2→5") && hl[1].includes("+3"), "most improved: 피드백 2→5 +3");
  t.ok(hl[2].includes("진행 속도") && hl[2].includes("4→2"), "recent drop: 진행 속도 4→2");
  const weakRow = card().locator('tbody tr:has(th:has-text("발문"))').first();
  t.ok((await weakRow.innerText()).includes("계속 낮음"), "row badge 계속 낮음 on 발문");

  t.step("3. 예전 기록에 없는 기준은 –");
  const staffRow = card().locator('tbody tr:has(th:has-text("특수교육 지원인력 협력"))');
  t.ok((await staffRow.locator("td").first().innerText()).trim() === "–", "missing criterion in round 1 shows –");
  t.ok((await staffRow.locator("td button").count()) === 4, "other 4 rounds have score cells");

  t.step("4. 칸에 마우스 → AI 근거 툴팁");
  await page.setViewportSize({ width: 1440, height: 2600 });
  await weakRow.locator("td button").nth(2).hover();
  const tip = page.locator("[role=tooltip]");
  await tip.waitFor();
  const tipText = await tip.innerText();
  t.ok(tipText.includes("3점") && tipText.includes("3회") && tipText.includes("operation.questioning 근거"), "tooltip shows score, round and evidence");
  await card().screenshot({ path: t.shot("criterion-trend.png") });
  await page.setViewportSize({ width: 1440, height: 900 });

  t.step("5. 정렬: 최근 점수 낮은 순");
  await pickOption(page, "정렬", "최근 점수 낮은 순");
  const firstRows = await card()
    .locator("tbody tr th[scope=row]")
    .evaluateAll((els) => els.slice(0, 3).map((e) => e.innerText.split("\n")[0]));
  t.ok(firstRows.includes("발문") && firstRows.includes("진행 속도 · 기다림 · 시간 운영"), `weak first: ${firstRows.join(" / ")}`);
  t.ok((await card().locator("th[scope=colgroup]").count()) === 0, "no area group rows when sorted");

  t.step("6. 휴대폰 너비: 표만 가로 스크롤 (넓은 화면에서 좁힐 때도)");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);
  await page.setViewportSize({ width: 1440, height: 900 });

  t.step("7. 칸을 누르면 그 기록 열기");
  await pickOption(page, "정렬", "채점표 순서");
  await weakRow.locator("td button").nth(1).click();
  await page.waitForURL("**/report");
  await visible("text=수업실연 연습 2").first().waitFor();
  t.ok(true, "opened round 2 report");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
