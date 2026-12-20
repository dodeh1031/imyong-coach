// 모델이 영상 해상도 낮추기 설정을 거부하면: 그 설정만 빼고 다시 요청 → 완료 카드에 안내 (정상일 땐 안내 없음)
import { analyze, selectVideo } from "../lib/app.mjs";

export const title = "해상도 설정 거부 → 설정 빼고 재요청 · 완료 카드 안내";

export default async function run(t) {
  const { page, errors } = await t.open();
  await page.goto(`${t.base}/`);
  await selectVideo(page, t.assets.video);

  t.step("1. 평소: 해상도 설정을 보내고 안내는 없음");
  await analyze(page);
  let log = (await t.fake.log()).filter((x) => x.payload?.generationConfig?.responseJsonSchema);
  t.ok(String(log.at(-1).payload.generationConfig.mediaResolution).includes("LOW"), `request carries the low-resolution setting: ${log.at(-1).payload.generationConfig.mediaResolution}`);
  t.ok((await page.locator("text=기본 해상도로 분석했어요").count()) === 0, "no notice on a normal run");

  t.step("2. 모델이 해상도 설정을 거부(400) → 설정 빼고 다시 요청, 분석은 끝까지 감");
  await t.fake.mode("media-reject-once");
  const before = (await t.fake.log()).length;
  await page.locator('button:has-text("다시 분석") >> visible=true').click();
  await page.waitForSelector("text=기본 해상도로 분석했어요", { timeout: 180000 });
  const calls = (await t.fake.log()).slice(before);
  t.ok(calls.length === 2, `rejected once, then retried: ${calls.length} requests`);
  t.ok(Boolean(calls[0].payload.generationConfig?.mediaResolution), "1st request had the setting");
  t.ok(!calls[1].payload.generationConfig?.mediaResolution, "2nd request dropped the setting");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 60000 });
  t.ok((await page.locator("text=Google AI Studio에서 실제 청구액을 확인하세요").count()) >= 1, "notice tells the user to check the real bill");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
