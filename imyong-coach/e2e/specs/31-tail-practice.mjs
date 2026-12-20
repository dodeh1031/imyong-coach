// 꼬리 질문 실전 연습: 리포트의 꼬리 질문 → 실전 모드(구상 없이 바로 5초 뒤 녹화 · 질문이 바로 나오고 소리로 읽음)
//                      → 분석에 앞 문항·꼬리 질문이 들어감 · 여러 개 이어서 연습 · 다른 문제를 고르면 평소대로
import { chooseCard, problemPicker } from "../lib/app.mjs";

export const title = "꼬리 질문 실전 연습";

const TAIL_1 = "협력교수를 제안했는데 담임교사가 계속 거절하면 어떻게 하시겠습니까?";
const TAIL_2 = "담임교사는 동의했는데 보호자가 '다른 아이들에게 방해가 된다'며 통합 참여를 반대하면 어떻게 조율하시겠습니까?";

export default async function run(t) {
  const cam = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page, context, errors, visible } = await t.open({ using: cam, deviceScaleFactor: 2 });
  // 가짜 음성 엔진: 읽은 글을 모아 두고 1.5초 뒤 '다 읽음'
  await context.addInitScript(() => {
    window.__spoken = [];
    const voices = [{ name: "Fake 한국어", lang: "ko-KR", localService: true }];
    const synth = {
      getVoices: () => voices,
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice?.name });
        setTimeout(() => u.onend?.(), 1500);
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
  const micOn = () => page.evaluate(() => [...document.querySelectorAll("video")].find((v) => v.srcObject)?.srcObject.getAudioTracks()[0]?.enabled);
  const spin = (name) => page.getByRole("spinbutton", { name });
  const spoken = () => page.evaluate(() => window.__spoken);

  t.step("1. 리포트: 꼬리 질문마다 연습 버튼 · 두 개 이상이면 이어서 연습 버튼");
  await page.goto(`${t.base}/`);
  await chooseCard(page, /^심층면접/);
  await page.setInputFiles('input[type=file][accept^="video"]', t.assets.video);
  await visible(`text=${t.assets.video.split("/").pop()}`).first().waitFor();
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  await visible('[role=tab]:has-text("문항별")').click();
  t.ok((await visible('button:has-text("이 질문으로 즉답 연습 (2분)")').count()) === 5, "one practice button per tail question (5)");
  t.ok((await visible('button:has-text("꼬리 질문 2개 이어서 연습 (4분)")').count()) === 1, "'all in a row' only for the question with 2 tail questions");

  t.step("2. 질문 하나: 실전 모드 준비 화면은 구상 시간 없이 답변 시간만");
  await visible('button:has-text("이 질문으로 즉답 연습 (2분)")').first().click();
  await page.waitForURL("**/exam");
  await visible("text=꼬리 질문 연습").first().waitFor();
  t.ok((await problemPicker(page).innerText()).includes("새 분석 화면에 입력한 문제"), "the problem is the one just loaded (not a random pick)");
  t.ok((await spin("꼬리 질문 답변 시간").inputValue()) === "2", "answer time is 2 minutes");
  t.ok((await page.getByRole("spinbutton", { name: "구상 시간" }).count()) === 0, "no 구상 time field");
  t.ok((await visible("text=구상 시간 없이 시작해요").count()) === 1, "notice: starts without planning");
  await page.screenshot({ path: t.shot("tail-setup.png"), fullPage: true });

  t.step("3. 시작 → 구상 없이 5초 카운트다운 → 녹화 → 꼬리 질문이 바로 나오고 소리로 읽음");
  await visible('button:has-text("실전 시작")').click();
  await visible("text=곧 녹화가 시작돼요").waitFor({ timeout: 10000 });
  t.ok((await page.locator('[role=timer][aria-label="남은 구상 시간"]').count()) === 0, "no planning timer");
  await visible("text=녹화 00:0").waitFor({ timeout: 15000 }); // 카운트다운이 끝나고 녹화가 시작된 뒤
  await visible('section[aria-label="즉답형 문항"]').waitFor({ timeout: 5000 });
  const asked = await visible('section[aria-label="즉답형 문항"]').innerText();
  t.ok(asked.includes(TAIL_1) && asked.includes("앞 문항 ·"), "the tail question and the earlier question are shown right away");
  t.ok((await visible("text=구상형 문항").count()) === 0, "no 구상형 box");
  await visible("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ timeout: 4000 });
  t.ok((await micOn()) === false, "mic muted while the question is read");
  const heard = await spoken();
  t.ok(heard.length === 1 && heard[0].voice === "Fake 한국어" && heard[0].text === TAIL_1, `only the question is read aloud: ${JSON.stringify(heard.map((h) => h.text))}`);
  await page.locator("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ state: "detached", timeout: 5000 });
  t.ok((await micOn()) === true, "mic back on after reading");
  await page.screenshot({ path: t.shot("tail-recording.png") });
  await visible('button:has-text("녹화 종료")').click();
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 15000 });
  const summary = await visible('section[aria-label="실전 결과"]').innerText();
  t.ok(!summary.includes("구상"), `no 구상 row in the result: ${summary.replace(/\n/g, " ")}`);
  t.ok(/즉답형\s+녹화 00:0\d에 제시/.test(summary), "revealed at the very start of the recording");

  t.step("4. 이 연습을 분석하면 앞 문항과 꼬리 질문·시간 조건이 AI에게 감");
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const log = await t.fake.log();
  const userText = log.at(-1).payload.contents[0].parts.map((p) => p.text || "").join("");
  t.ok(userText.includes("(앞 문항:") && userText.includes(`즉답형 1. ${TAIL_1}`), "analysis got the earlier question and the tail question");
  t.ok(userText.includes("즉답형 답변 시간: 2분"), "analysis got the 2-minute limit");

  t.step("5. 같은 문항의 꼬리 질문 2개를 이어서: 한꺼번에 나오고 순서대로 읽음 · 시간은 4분");
  // 4단계의 분석 결과(같은 샘플 리포트)에서 이어서
  await visible('[role=tab]:has-text("문항별")').click();
  await visible('button:has-text("꼬리 질문 2개 이어서 연습 (4분)")').click();
  await page.waitForURL("**/exam");
  await visible("text=꼬리 질문 2개가 한꺼번에 나와요").waitFor();
  t.ok((await spin("꼬리 질문 답변 시간").inputValue()) === "4", "answer time is 4 minutes for 2 questions");
  await spin("꼬리 질문 답변 시간").fill("0.2");
  await visible('button:has-text("실전 시작")').click();
  await visible('section[aria-label="즉답형 문항"]').waitFor({ timeout: 20000 });
  const both = await visible('section[aria-label="즉답형 문항"]').innerText();
  t.ok(both.includes(`즉답형 1. ${TAIL_1}`) && both.includes(`즉답형 2. ${TAIL_2}`), "both tail questions shown in order");
  await visible("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ timeout: 4000 });
  const heard2 = (await spoken()).at(-1);
  t.ok(heard2.text === `${TAIL_1} ${TAIL_2}`, `both read in order: ${heard2.text.slice(0, 40)}…`);
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 30000 });
  t.ok(/\/ 제한 00:12/.test(await visible('section[aria-label="실전 결과"]').innerText()), "auto-stopped at the (shortened) limit");

  t.step("6. 다른 문제로 바꾸면 평소 실전 모드(구상 시간이 돌아옴)");
  await visible('button:has-text("다른 문제로 다시 하기")').click();
  // 꼬리 질문 연습으로 들어온 화면은 한 번 쓰면 사라지므로, 다시 들어와 문제를 바꿔 본다
  await page.click("header >> text=리포트");
  await visible('[role=tab]:has-text("문항별")').click();
  await visible('button:has-text("이 질문으로 즉답 연습 (2분)")').first().click();
  await page.waitForURL("**/exam");
  await visible("text=꼬리 질문 연습").first().waitFor();
  await chooseCard(page, "수업실연");
  await spin("구상 시간").waitFor();
  t.ok((await spin("구상 시간").inputValue()) !== "0" && Number(await spin("구상 시간").inputValue()) > 0, "planning time is back to a normal value");
  t.ok((await page.locator("text=구상 시간 없이 시작해요").count()) === 0, "tail notice gone");

  t.step("7. 휴대폰 너비: 꼬리 질문 준비 화면 가로 스크롤 없음");
  await visible('button:has-text("다른 문제로 다시 하기")').count();
  await page.click("header >> text=리포트");
  await visible('[role=tab]:has-text("문항별")').click();
  await visible('button:has-text("꼬리 질문 2개 이어서 연습 (4분)")').click();
  await page.waitForURL("**/exam");
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
