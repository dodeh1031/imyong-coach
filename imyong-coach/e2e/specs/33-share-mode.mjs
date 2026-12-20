// 경기도 수업나눔·수업설계역량 모드: 입력(시간 조건 프리셋) → 분석(채점표·지시문) → 리포트(탭·문항 요구 반영·출처 문구)
//                                  → 실전 모드(수업설계역량 / 구상 없이 즉답형 수업나눔) → 모바일 폭
import { chooseCard, printText, selectVideo } from "../lib/app.mjs";

export const title = "경기 수업나눔 · 수업설계역량 모드";

const Q1 = "[수업나눔 1] 오늘 수업에서 학생 A가 활동에 참여하지 않았습니다. 그 원인과 다음 차시의 지원 방안을 말하시오.";
const Q2 = "[수업나눔 2] 이 수업의 평가 방법과 그 결과를 다음 수업에 반영하는 방법을 말하시오.";

export default async function run(t) {
  const cam = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page, context, errors, visible } = await t.open({ using: cam, deviceScaleFactor: 2 });
  await context.addInitScript(() => {
    window.__spoken = [];
    const voices = [{ name: "Fake 한국어", lang: "ko-KR", localService: true }];
    const synth = {
      getVoices: () => voices,
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice?.name });
        setTimeout(() => u.onend?.(), 1200);
      },
      cancel() {},
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(text) {
          this.text = text;
        }
      },
      configurable: true,
    });
  });
  const spin = (name) => page.getByRole("spinbutton", { name });
  const saveProblem = async (text, name) => {
    await page.fill("#prompt-text", text);
    await visible('button:has-text("이 문제 보관하기")').click();
    await page.getByRole("textbox", { name: "문제 이름" }).first().fill(name);
    await visible('form button[type=submit]:has-text("보관하기")').click();
    await visible(`text=보관함에 '${name}'을(를) 저장했어요.`).waitFor();
  };

  t.step("1. 입력 화면: 수업나눔 모드 · 연습용 점검표라고 밝히고 · 경기 공고 기준 시간 프리셋");
  await page.goto(`${t.base}/`);
  await chooseCard(page, /^수업나눔/);
  await visible("text=공식 채점기준은 공개되지 않아 연습용 점검표예요").first().waitFor();
  await visible("text=수업나눔 · 수업설계역량 문항").first().waitFor();
  await saveProblem(`${Q1}\n${Q2}`, "수업나눔 연습");
  const talk = visible('button:has-text("수업나눔 (즉답형 · 10분)")');
  await visible('button:has-text("수업설계역량 (구상형 1문항 · 5분)")').click();
  t.ok((await spin("구상형 답변 시간").inputValue()) === "5", "수업설계역량 preset: 구상형 5분");
  await talk.click();
  t.ok((await talk.getAttribute("aria-pressed")) === "true", "수업나눔 preset pressed");
  t.ok((await spin("즉답형 답변 시간").inputValue()) === "10" && (await spin("구상형 답변 시간").inputValue()) === "", "즉답형 10분, 구상형 비움");
  t.ok((await visible("text=평가원 10분형").count()) === 0, "면접용 평가원 10분형 프리셋은 숨김");

  t.step("2. 분석 → 리포트: 수업나눔 탭 구성(문항별·수업 흐름·스터디 양식 없음)");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const tabs = (await page.locator("[role=tab] >> visible=true").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
  const has = (name) => tabs.some((x) => x.startsWith(name));
  t.ok(has("종합") && has("구간 피드백") && has("대체 답변") && has("채점표") && has("자기 채점"), `tabs: ${tabs.join(" | ")}`);
  t.ok(!has("문항별") && !has("수업 흐름") && !has("스터디 양식") && !has("자기점검표"), "면접·수업실연 전용 탭은 없음");
  const overview = await page.locator("main").first().innerText();
  t.ok(overview.includes("문항 요구 반영") && overview.includes("(수업나눔 1)"), "문항 요구 반영 card");
  t.ok(!overview.includes("수업 조건 반영"), "'수업 조건 반영'은 수업실연 전용 이름");

  t.step("3. 채점표 탭: 12개 기준 + 연습용·비공개 출처 문구");
  await visible('[role=tab]:has-text("채점표")').click();
  for (const label of ["목표–활동–평가의 일관성", "학생 특성·수준 이해", "평가와 환류", "두괄식·간결성"]) {
    t.ok((await visible(`text=${label}`).count()) >= 1, `criterion shown: ${label}`);
  }
  const rubricText = await page.locator("main").first().innerText();
  t.ok(rubricText.includes("공개되지 않아") && rubricText.includes("실제 채점기준이 아닙니다"), "source says it is a practice checklist, not the official criteria");

  t.step("4. AI에게 간 지시문: 수업나눔 채점표 · 문항 · 시간 조건");
  const log = await t.fake.log();
  const payload = log.at(-1).payload;
  const system = JSON.stringify(payload.systemInstruction);
  const userText = payload.contents[0].parts.map((p) => p.text || "").join("");
  t.ok(system.includes("수업나눔·수업설계역량 점검표") && system.includes("[수업나눔·수업설계역량 작성 순서]"), "share rubric + instructions");
  t.ok(!system.includes("[심층면접 작성 순서]") && !system.includes("[수업실연 작성 순서]"), "no other mode's instructions");
  t.ok(userText.includes("평가 모드: 수업나눔·수업설계역량") && userText.includes(Q1), "mode + questions");
  t.ok(userText.includes("즉답형 답변 시간: 10분"), "time limit sent");
  const keys = Object.keys(payload.generationConfig.responseJsonSchema.properties);
  t.ok(keys.includes("conditionChecks") && !keys.includes("questions") && !keys.includes("flowChecklist"), `response schema keys: ${keys.join(",")}`);

  t.step("5. 자기 채점 탭 12개 · 인쇄 화면에도 문항 요구 반영");
  await visible('[role=tab]:has-text("자기 채점")').click();
  await page.waitForSelector("text=AI 점수를 보기 전에 채점하면").catch(() => {});
  const groups = await page.locator("main [role=radiogroup] >> visible=true").count();
  t.ok(groups === 12, `self-score form has ${groups} criteria`);
  const printed = await printText(page);
  t.ok(printed.includes("문항 요구 반영") && printed.includes("수업나눔 문항"), "print view");

  t.step("6. 실전 모드: 수업설계역량(구상형 1문항) 기본값 ↔ 수업나눔(구상 없이 즉답형)");
  await page.goto(`${t.base}/exam`);
  await chooseCard(page, "수업나눔");
  await visible("text=수업설계역량 (구상형 1문항)").first().waitFor();
  t.ok((await spin("구상 시간").inputValue()) === "10", "수업설계역량: 구상 10분");
  t.ok((await visible("text=경기도 공고 기준").count()) >= 1, "공고 기준 설명");
  await visible('button:has-text("수업나눔 (즉답형)")').click();
  await visible("text=구상 시간 없이 시작해요").waitFor();
  t.ok((await page.getByRole("spinbutton", { name: "구상 시간" }).count()) === 0, "구상 시간 칸 숨김");
  t.ok((await spin("수업나눔 답변 시간").inputValue()) === "10", "수업나눔 답변 10분");
  await spin("수업나눔 답변 시간").fill("0.2");
  await visible('button:has-text("수업설계역량 (구상형 1문항)")').click();
  t.ok((await spin("구상 시간").inputValue()) === "10" && (await spin("구상형 답변").inputValue()) === "5", "수업설계역량으로 되돌리면 구상 10분 · 구상형 5분");
  await visible('button:has-text("수업나눔 (즉답형)")').click();
  await spin("수업나눔 답변 시간").fill("0.2");

  t.step("7. 수업나눔 실전: 구상 없이 5초 → 녹화가 시작되면 문항이 바로 나오고 소리로 읽음");
  await visible('button:has-text("실전 시작")').click();
  await visible("text=곧 녹화가 시작돼요").waitFor({ timeout: 10000 });
  t.ok((await page.locator('[role=timer][aria-label="남은 구상 시간"]').count()) === 0, "no planning timer");
  await visible("text=녹화 00:0").waitFor({ timeout: 15000 });
  await visible('section[aria-label="즉답형 문항"]').waitFor({ timeout: 5000 });
  const asked = await visible('section[aria-label="즉답형 문항"]').innerText();
  t.ok(asked.includes(Q1) && asked.includes(Q2), "both 수업나눔 questions are shown at once");
  await visible("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ timeout: 4000 });
  const heard = await page.evaluate(() => window.__spoken);
  t.ok(heard.length === 1 && heard[0].text.includes("학생 A가 활동에 참여하지 않았습니다") && heard[0].text.includes("평가 방법"), `read aloud: ${heard[0]?.text.slice(0, 30)}…`);
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 30000 });
  t.ok(/\/ 제한 00:12/.test(await visible('section[aria-label="실전 결과"]').innerText()), "auto-stopped at the (shortened) limit");

  t.step("8. 이 연습을 분석 → 수업나눔 모드로 감 · 모바일 폭에서 가로 스크롤 없음");
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const log2 = await t.fake.log();
  const sys2 = JSON.stringify(log2.at(-1).payload.systemInstruction);
  t.ok(sys2.includes("수업나눔·수업설계역량 점검표"), "exam practice analyzed with the share rubric");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/exam`);
  await visible("text=수업나눔").first().waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);
  await page.goto(`${t.base}/`);
  await chooseCard(page, /^수업나눔/);
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow2 <= 0, `input screen: no horizontal scroll (overflow ${overflow2}px)`);
  await page.screenshot({ path: t.shot("share-input-mobile.png") });

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
