// 모델 선택: Hydrogen·Neon만(기본은 Hydrogen), .env의 목록에 없는 모델(argon)은 무시 (실행기가 GEMINI_MODEL=gemini-4-argon으로 켬)
import { analyze, chooseCard, selectVideo, chosenValue } from "../lib/app.mjs";

export const title = "모델 선택지 · 목록에 없는 모델 무시";

export default async function run(t) {
  const cfg = await (await fetch(`${t.base}/api/gemini/config`)).json();
  t.ok(JSON.stringify(cfg.options.map((o) => o.id)) === '["gemini-4-hydrogen","gemini-4-neon"]', `options only Hydrogen/Neon: ${cfg.options.map((o) => o.label).join(", ")}`);
  t.ok(cfg.defaultModel === "gemini-4-hydrogen" && cfg.ignoredModel === "gemini-4-argon", "env argon ignored, default Hydrogen");

  const { page, context, errors } = await t.open();
  await context.addInitScript(() => {
    try {
      localStorage.setItem("imyong-coach:model", "gemini-4-argon");
    } catch {}
  });
  await page.goto(`${t.base}/`);
  const models = page.getByRole("radiogroup", { name: "분석 모델 선택" });
  await models.waitFor();
  t.ok((await models.getByRole("radio").count()) === 2, "picker shows 2 options");
  t.ok((await chosenValue(page, "분석 모델 선택")) === "gemini-4-hydrogen", "saved argon choice falls back to Hydrogen");
  t.ok((await page.locator("text=목록에 없는 모델이라 쓰지 않아요").count()) === 1, "small note about ignored env model");
  t.ok((await models.getByRole("radio", { name: /Argon/ }).count()) === 0, "no Argon option");

  await selectVideo(page, t.assets.video);
  await analyze(page);
  const log = await t.fake.log();
  t.ok(log.at(-1).model === "gemini-4-hydrogen", "request used Hydrogen");
  t.ok(log.at(-1).key === "fake-key", "server sent the configured key (never from the browser)");
  t.ok(log.at(-1).payload.generationConfig?.thinkingConfig === undefined, "Hydrogen: no thinking level sent (model default, as before)");

  // Neon: 고르면 그 모델로 요청하고(생각 수준은 모델 기본값에 맡겨 보내지 않음), 예상 비용은 Neon 단가(입력 3·출력 15)로 계산
  await page.click("header >> text=새 분석");
  await chooseCard(page, /Neon/);
  t.ok((await chosenValue(page, "분석 모델 선택")) === "gemini-4-neon", "Neon selectable");
  await analyze(page);
  const log2 = await t.fake.log();
  t.ok(log2.at(-1).model === "gemini-4-neon", "request used Neon");
  t.ok(log2.at(-1).payload.generationConfig?.thinkingConfig === undefined, "Neon: no thinking level sent either");
  const neonCard = await page.locator("text=AI 분석 완료").first().locator("xpath=ancestor::*[contains(., '예상 비용')][1]").innerText();
  t.ok(neonCard.includes("예상 비용 약 $0.36"), `Neon cost uses the Neon price: ${(neonCard.match(/예상 비용[^\n·]*/) || [""])[0]}`);
  t.ok((await page.locator("text=기본 해상도로 분석했어요").count()) === 0, "no resolution notice on a normal run");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
