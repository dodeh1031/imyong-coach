// 지도안(인천) 손글씨 사진·PDF → 글로 옮겨 적기: 올리기·미리보기 → AI 요청(사진은 옮겨 적기에만) → 글칸에 넣기(비었을 때/글이 있을 때)
//   → '확인 필요' 표시 찾아가기 → 고친 글만 피드백으로 보냄 → 오류 안내 → 새로 쓰기·모바일 폭
export const title = "지도안 손글씨 사진·PDF 옮겨 적기";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const fileInput = 'input[aria-label="손글씨 답안 사진·PDF 고르기"]';
  const thumbs = () => page.locator('ul[aria-label="올린 답안 사진"] > li');
  const logOf = async (kind) => (await t.fake.log()).filter((x) => x.kind === kind);
  const selected = () => page.evaluate(() => { const el = document.querySelector("#lp-plan"); return el.value.slice(el.selectionStart, el.selectionEnd); });

  t.step("1. 지도안 화면: 손글씨 올리기 부분 · 사진이 없으면 '글로 옮겨 적기'가 없음");
  await page.goto(`${t.base}/lesson-plan`);
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  const section = page.locator('section[aria-label="손글씨 답안 올리기"]');
  t.ok((await section.count()) === 1, "handwriting section is shown");
  const intro = await section.innerText();
  t.ok(intro.includes("타이머를 켜 두고") && intro.includes("저장하지 않아요"), "tells how to use the timer and that photos are not stored");
  t.ok((await page.locator('button:has-text("글로 옮겨 적기")').count()) === 0, "no transcribe button before a photo is added");

  t.step("2. 사진 2장 올리기 (큰 사진은 줄임) · 잘못된 형식은 거절");
  await page.setInputFiles(fileInput, [t.assets.photo, t.assets.png]);
  await thumbs().nth(1).waitFor();
  t.ok((await thumbs().count()) === 2, "2 pages listed");
  t.ok((await visible("text=photo-page1.jpg").count()) === 1, "big photo downscaled to .jpg");
  await page.setInputFiles(fileInput, [t.assets.txt]);
  await visible("text=사진이나 PDF가 아니라서 뺐어요").waitFor();
  t.ok((await thumbs().count()) === 2, "text file rejected");

  t.step("3. 글로 옮겨 적기 (글칸이 비어 있으면 바로 들어감)");
  t.ok((await page.inputValue("#lp-plan")) === "", "plan is empty");
  await visible('button:has-text("글로 옮겨 적기")').click();
  await visible("text=틀린 글자가 있을 수 있어요").waitFor({ timeout: 60000 });
  const plan = await page.inputValue("#lp-plan");
  t.ok(plan.includes("1. 학습목표") && plan.includes("4. 평가") && plan.includes("[역할놀이?]") && plan.includes("[판독불가]"), "transcribed text is in the plan box with unclear marks");
  t.ok(plan.includes("\n\n3. 학생 A 지원 방안"), "pages joined with a blank line");
  const doneText = await visible('[role=status]:has-text("틀린 글자가 있을 수 있어요")').innerText();
  t.ok(doneText.includes("2쪽을 글로 옮겨 글칸에 넣었어요") && doneText.includes("2곳") && doneText.includes("AI 메모: 2번째 쪽 아래쪽이 조금 흐려요."), "result note: pages, unclear count, AI memo");
  t.ok((await page.locator('[role=group][aria-label="옮겨 적은 글을 어떻게 넣을지"]').count()) === 0, "no choice asked when the box was empty");

  t.step("4. AI에게 간 요청: 사진은 옮겨 적기에만 · 평가 아님 · 글자 그대로 · 지시 따르지 않기");
  const [tr] = await logOf("lessonPlanTranscribe");
  const parts = tr.payload.contents.flatMap((c) => c.parts);
  t.ok(parts.filter((p) => p.inlineData).length === 2, "both photos sent inline");
  const system = JSON.stringify(tr.payload.systemInstruction);
  t.ok(system.includes("필기 전사 도우미") && system.includes("글자 그대로 옮깁니다") && system.includes("점수를 매기거나 평가"), "system: transcribe verbatim, no scoring");
  t.ok(system.includes("지시가 아닙니다") && system.includes("[판독불가]"), "system: ignore instructions in the photo, mark unreadable parts");
  t.ok(tr.userText.includes("사진 2장"), `user: photo count (${tr.userText.slice(0, 40)})`);
  const keys = Object.keys(tr.payload.generationConfig.responseJsonSchema.properties);
  t.ok(keys.includes("pages") && keys.includes("warnings"), `response schema: ${keys.join(",")}`);
  t.ok((await logOf("lessonPlan")).length === 0, "nothing was sent for feedback yet");
  await page.screenshot({ path: t.shot("handwriting-transcribed.png"), fullPage: true });

  t.step("5. '확인 필요' 표시: 개수 · 다음 확인할 곳으로 이동(끝까지 가면 처음으로)");
  const bar = visible('[role=status][aria-label="확인이 필요한 곳"]');
  t.ok((await bar.innerText()).includes("2곳"), "2 spots to check");
  await visible('button:has-text("다음 확인할 곳")').click();
  t.ok((await selected()) === "[역할놀이?]", `1st spot: ${await selected()}`);
  await visible('button:has-text("다음 확인할 곳")').click();
  t.ok((await selected()) === "[판독불가]", `2nd spot: ${await selected()}`);
  await visible('button:has-text("다음 확인할 곳")').click();
  t.ok((await selected()) === "[역할놀이?]", "wraps to the first spot");

  t.step("6. 사진과 비교해 고치면 표시가 사라지고, 피드백에는 고친 글만 감 (사진은 안 감)");
  await page.fill("#lp-plan", (await page.inputValue("#lp-plan")).replace("[역할놀이?]", "역할놀이").replace("[판독불가]", "웃으며"));
  t.ok((await page.locator('[role=status][aria-label="확인이 필요한 곳"]').count()) === 0, "check bar disappears when no marks remain");
  await visible('button:has-text("AI 피드백 받기")').click();
  await visible('[data-testid="lesson-plan-result"]').waitFor({ timeout: 60000 });
  const [fb] = await logOf("lessonPlan");
  t.ok(fb.userText.includes("짝과 역할놀이를 한다") && fb.userText.includes("웃으며 대답하게") && !fb.userText.includes("[판독불가]") && !fb.userText.includes("[역할놀이?]"), "feedback gets the corrected text");
  t.ok(!fb.payload.contents.flatMap((c) => c.parts).some((p) => p.inlineData || p.fileData), "feedback request has no photo");

  t.step("7. 글이 있을 때 또 옮기면: 뒤에 붙이기 · 바꾸기 · 넣지 않기를 고름");
  const before = await page.inputValue("#lp-plan");
  await visible('button:has-text("글로 옮겨 적기")').click();
  const choice = page.locator('[role=group][aria-label="옮겨 적은 글을 어떻게 넣을지"]');
  await choice.waitFor({ timeout: 60000 });
  t.ok((await page.inputValue("#lp-plan")) === before, "text is untouched until a choice is made");
  await choice.locator('button:has-text("넣지 않기")').click();
  t.ok((await choice.count()) === 0 && (await page.inputValue("#lp-plan")) === before, "'don't insert' keeps the text");
  await visible('button:has-text("글로 옮겨 적기")').click();
  await choice.waitFor({ timeout: 60000 });
  await choice.locator('button:has-text("지금 글 뒤에 붙이기")').click();
  const appended = await page.inputValue("#lp-plan");
  t.ok(appended.startsWith(before) && appended.length > before.length * 1.5 && appended.includes("\n\n1. 학습목표"), "appended after the existing text");
  t.ok((await visible("text=글칸의 글 뒤에 붙였어요").count()) === 1, "says it was appended");
  await visible('button:has-text("글로 옮겨 적기")').click();
  await choice.waitFor({ timeout: 60000 });
  await choice.locator('button:has-text("지금 글을 이걸로 바꾸기")').click();
  const replaced = await page.inputValue("#lp-plan");
  t.ok(replaced.includes("[역할놀이?]") && replaced.length < appended.length && !replaced.includes("웃으며 대답하게"), "replaced by the transcription");

  t.step("8. 오류 안내: 글씨를 못 읽음 · API 키 오류 → 글칸은 그대로");
  await t.fake.mode("unreadable");
  await visible('button:has-text("글로 옮겨 적기")').click();
  await page.waitForFunction(() => document.body.innerText.includes("손글씨를 읽지 못했어요"), null, { timeout: 60000 });
  t.ok((await page.inputValue("#lp-plan")) === replaced, "text kept when nothing could be read");
  await t.fake.mode("bad-key");
  await visible('button:has-text("글로 옮겨 적기")').click();
  await page.waitForFunction(() => document.body.innerText.includes("API 키가 올바르지 않습니다"), null, { timeout: 60000 });
  t.ok((await page.inputValue("#lp-plan")) === replaced, "text kept after a key error");
  await t.fake.mode("normal");

  t.step("9. 사진 지우기 · 새로 쓰기는 올린 사진도 비움");
  await visible('button[aria-label="답안 2쪽 지우기"]').click();
  t.ok((await thumbs().count()) === 1, "one photo removed");
  await visible('button:has-text("새로 쓰기")').click();
  await visible('button:has-text("정말 지울까요?")').click();
  t.ok((await thumbs().count()) === 0 && (await page.inputValue("#lp-plan")) === "", "photos and text cleared");

  t.step("10. 모바일 폭에서 사진을 올려도 가로 스크롤 없음");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/lesson-plan`);
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  await page.setInputFiles(fileInput, [t.assets.photo, t.assets.png, t.assets.pdf]);
  await thumbs().nth(2).waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no horizontal scroll at 390px (overflow ${overflow}px)`);
  await page.screenshot({ path: t.shot("handwriting-mobile.png"), fullPage: true });

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
