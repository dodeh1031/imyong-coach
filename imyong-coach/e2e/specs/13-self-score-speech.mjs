// 분석 중 자기 채점 → AI와 비교 · 말하기 지표·발화 검색 · 인쇄 화면 · 기록의 내 점수
import { selectVideo } from "../lib/app.mjs";

export const title = "자기 채점 비교 · 말하기 지표 · 인쇄";

export default async function run(t) {
  const { page, errors, visible } = await t.open();

  t.step("1. 시간 조건 입력 후 분석 시작");
  await page.goto(`${t.base}/`);
  await page.fill("#prompt-text", "[조건] ① AAC 활용 ② 모둠 활동 ③ 행동지원 전략");
  await page.getByRole("spinbutton", { name: "수업실연 제한 시간" }).fill("15");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=분석 진행 중");

  t.step("2. 분석 중에 자기 채점 → 저장");
  await visible('button:has-text("자기 채점하기")').first().click();
  await page.waitForSelector("text=AI 점수를 보기 전에 채점하면");
  const groups = page.locator("main [role=radiogroup] >> visible=true");
  const n = await groups.count();
  t.ok(n === 25, `self-score form has ${n} criteria (demo rubric)`);
  // 점수 고르기 단추(1~5)는 휴대폰에서도 누르기 쉬운 크기(32px 이상)여야 하고, 휴대폰 너비에서 화면이 옆으로 밀리지 않아야 함
  const small = await page.evaluate(() =>
    [...document.querySelectorAll("main [role=radiogroup] [role=radio]")]
      .filter((e) => e.getBoundingClientRect().width > 1 && (e.getBoundingClientRect().width < 32 || e.getBoundingClientRect().height < 32))
      .map((e) => `${e.textContent} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
  );
  t.ok(small.length === 0, `score buttons at least 32px ${JSON.stringify(small.slice(0, 3))}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - 390);
  t.ok(over <= 0, `self-score form fits a phone width (overflow ${over}px)`);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (let i = 0; i < n; i++) await groups.nth(i).getByRole("radio").nth(i % 3 === 0 ? 4 : i % 3 === 1 ? 2 : 3).check();
  await visible('button:has-text("자기 채점 저장")').click();
  await page.waitForSelector("text=AI 분석이 끝나면 항목별로 비교해 드려요");
  t.ok(true, "self-score saved while analyzing");

  t.step("3. 완료 → 자기 채점 vs AI 비교");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 300000 });
  await page.waitForSelector("text=기록에 저장됨", { timeout: 15000 });
  await page.waitForSelector("text=자기 채점 vs AI", { timeout: 10000 });
  t.ok((await visible("text=내가 더 후하게 본 항목").count()) >= 1, "higher/lower summary shown");
  const log = await t.fake.log();
  const payload = log.at(-1).payload;
  t.ok(payload.generationConfig.responseJsonSchema.propertyOrdering[0] === "transcript", "schema asks transcript first");
  t.ok(payload.contents[0].parts.map((p) => p.text || "").join("").includes("15분"), "time limit sent");

  t.step("4. 말하기 지표 · 발화 검색");
  await visible('[role=tab]:has-text("말하기")').click();
  await page.waitForSelector("text=말하기 지표");
  await page.fill("input[type=search]", "이제");
  const found = await page.locator("text=/\\d+개 찾음/").innerText();
  t.ok(/^[1-9]\d*개 찾음/.test(found), `transcript search: ${found}`);
  await page.fill("input[type=search]", "");

  t.step("5. 인쇄 화면");
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.waitForSelector(".print-root", { state: "attached" });
  const printTitle = await page.title();
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: t.shot("report.pdf"), format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await page.waitForTimeout(200);
  t.ok((await page.locator(".print-root").count()) === 0 && printTitle !== (await page.title()), `print title while printing: ${printTitle}`);

  t.step("6. 기록 목록에 내 점수");
  await page.goto(`${t.base}/history`);
  await page.waitForSelector("text=기록 목록");
  t.ok((await page.locator('li:has-text("test-40s.mp4") >> text=나').count()) === 1, "history row shows 나 score");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
