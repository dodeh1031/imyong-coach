// 발화 기록의 '근거' 표시: 리포트가 근거로 든 말을 표시하고, 그 말을 누르면 영상이 그 장면으로 이동
//                        · 근거로 쓰인 발화만 보기 · 검색과 함께 · 영상이 없으면 이동 불가 · 모바일에서 넘치지 않음
import { analyze, selectVideo } from "../lib/app.mjs";

export const title = "발화 기록 근거 → 영상 이동";

export default async function run(t) {
  const { page, errors, visible } = await t.open();
  const time = () => page.evaluate(() => document.querySelector("main video, video")?.currentTime ?? -1);

  t.step("1. 영상과 함께 분석 → 말하기 탭의 발화 기록");
  await page.goto(`${t.base}/`);
  await page.fill("#prompt-text", "[조건] ① AAC 활용 ② 모둠 활동");
  await selectVideo(page, t.assets.video);
  await analyze(page);
  await visible('[role=tab]:has-text("말하기")').click();
  await page.waitForSelector("text=발화 기록");
  const cited = page.locator("li[data-cited=true] >> visible=true");
  const nCited = await cited.count();
  const nAll = await page.locator("ol > li:has(button:has-text(':')) >> visible=true").count();
  t.ok(nCited >= 3, `근거로 표시된 발화 ${nCited}개`);
  t.ok(nAll >= nCited, `전체 발화 ${nAll}개 중 근거 ${nCited}개`);
  t.ok((await cited.first().locator('[aria-label="이 말이 근거로 쓰인 곳"] li').count()) >= 1, "근거 이름표가 붙음");

  t.step("2. 근거로 표시된 말을 누르면 영상이 그 장면으로 이동");
  // 샘플 발화 '00:14 …친구를 만났을 때 하는 인사말…' (구간 피드백 '도입이 길어짐'의 근거)
  const target = visible('li[data-cited=true]:has-text("친구를 만났을 때") >> button:has-text("친구를 만났을 때")').first();
  await target.click();
  await page.waitForFunction(() => {
    const v = document.querySelector("video");
    return !!v && v.currentTime >= 13.5 && v.currentTime < 25;
  }, null, { timeout: 8000 });
  t.ok(true, `발화 글을 눌러 영상 ${(await time()).toFixed(1)}초로 이동`);
  // 타임스탬프 버튼도 그대로 동작
  await visible('li[data-cited=true] >> button:has-text("00:00")').first().click();
  await page.waitForFunction(() => (document.querySelector("video")?.currentTime ?? 99) < 5, null, { timeout: 8000 });
  t.ok(true, "타임스탬프 버튼도 동작 (0초 부근)");

  t.step("3. '근거로 쓰인 발화만' 보기");
  const toggle = visible('button:has-text("근거로 쓰인 발화만")').first();
  t.ok((await toggle.getAttribute("aria-pressed")) === "false", "처음엔 꺼져 있음");
  await toggle.click();
  t.ok((await toggle.getAttribute("aria-pressed")) === "true", "켜짐");
  const shown = await page.locator("ol > li:has(button:has-text(':')) >> visible=true").count();
  const shownCited = await page.locator("ol > li[data-cited=true] >> visible=true").count();
  t.ok(shown === shownCited && shown === nCited, `근거 발화만 ${shown}개`);
  // 검색과 함께 쓰기
  await page.fill("input[type=search]", "이제");
  const both = await page.locator("ol > li:has(button:has-text(':')) >> visible=true").count();
  t.ok(both >= 1 && both <= nCited, `근거 + 검색 '이제' → ${both}개`);
  await page.fill("input[type=search]", "없는표현을찾아봅니다");
  await page.waitForSelector("text=찾는 표현이 없어요.");
  await page.fill("input[type=search]", "");
  await toggle.click();
  t.ok((await page.locator("ol > li:has(button:has-text(':')) >> visible=true").count()) === nAll, "끄면 전체가 다시 보임");

  t.step("4. 모바일 폭(390px)에서 가로로 넘치지 않음");
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `가로 넘침 ${overflow}px`);
  await visible('button:has-text("근거로 쓰인 발화만")').first().scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollBy(0, 160));
  await page.waitForTimeout(400); // 색 전환이 끝난 뒤 찍기
  await page.screenshot({ path: t.shot("evidence-mobile.png"), fullPage: false });

  t.step("5. 영상 없이 분석한 기록은 근거는 보여 주되 이동은 못 함");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${t.base}/history`);
  await page.waitForSelector("text=기록 목록");
  await visible('button[aria-label="1회 기록 영상만 지우기"]').click();
  await page.waitForSelector("text=영상을 지웠어요");
  await visible('button:has-text("열기")').first().click();
  await page.waitForURL("**/report");
  await visible('[role=tab]:has-text("말하기")').click();
  await page.waitForSelector("text=발화 기록");
  t.ok((await page.locator("li[data-cited=true] >> visible=true").count()) >= 3, "저장된 기록에서도 근거가 표시됨");
  t.ok(
    (await visible('li[data-cited=true] >> button:has-text("친구를 만났을 때")').first().isDisabled()) === true,
    "영상을 다시 올리기 전엔 이동 버튼이 꺼져 있음",
  );

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
