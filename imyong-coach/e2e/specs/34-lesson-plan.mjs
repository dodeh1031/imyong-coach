// 인천 교수·학습과정안 쓰기: 안내(연습용·공고 근거) → 60분 타이머 → 작성 규정 알림 → AI 피드백(글만 전송) → 이어 쓰기·기록·초과 시간
//                          → 오류 안내 → 모바일 폭
export const title = "인천 교수·학습과정안 쓰기";

const DRAFT_KEY = "imyong.lessonPlan.draft.v1";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const timer = () => page.locator('[role=timer]').first().innerText();
  const last = async () => (await t.fake.log()).filter((x) => x.kind === "lessonPlan").at(-1);

  t.step("1. 머리글 '지도안' → 안내: 연습용 점검표 · 공고 근거(시간·답안지)");
  await page.goto(`${t.base}/`);
  await visible('nav a[href="/lesson-plan"]').click();
  await page.waitForURL("**/lesson-plan");
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  const aside = await visible('aside[aria-label="연습용 점검표 안내"]').innerText();
  t.ok(aside.includes("실제 채점기준이 아닙니다") && aside.includes("공개되지 않아"), "says it is a practice checklist (official criteria not public)");
  t.ok(aside.includes("2026. 12. 9.") && aside.includes("답안지 2매(단면)") && aside.includes("2027. 1. 7.(목) 09:00~10:00"), "cites the notice date, exam time and answer sheets");
  t.ok((await timer()) === "60:00", "timer starts at 60:00");
  t.ok(await visible('button:has-text("AI 피드백 받기")').isDisabled(), "submit disabled while empty");

  t.step("2. 타이머: 시작 → 줄어듦 → 일시정지하면 멈춤");
  await visible('button:has-text("시작")').click();
  await page.waitForFunction(() => /^59:5\d$|^59:4\d$/.test(document.querySelector("[role=timer]")?.textContent ?? ""), null, { timeout: 8000 });
  await visible('button:has-text("일시정지")').click();
  const frozen = await timer();
  await page.waitForTimeout(1500);
  t.ok((await timer()) === frozen, `paused at ${frozen}`);
  await visible('button:has-text("이어서 쓰기")').waitFor();

  t.step("3. 쓰는 동안: 개인정보·강조 기호 알림 (문제에 나온 이름은 제외)");
  await page.fill("#lp-prompt", "해맑은초등학교 특수학급 3학년 국어. 학생 A에게 맞는 인사말 수업의 과정안을 쓰시오. ① 목표 ② 활동");
  await page.fill("#lp-plan", "학습목표: 인사할 수 있다. 해맑은초등학교 담당 교사 ★ 활동: 인사하기");
  t.ok((await visible('ul[aria-label="작성 규정 알림"]').innerText()).includes("강조용 별표"), "emphasis mark noticed");
  t.ok(!(await visible('ul[aria-label="작성 규정 알림"]').innerText()).includes("학교·기관 이름"), "school name that appears in the problem is not flagged");
  await page.fill("#lp-plan", "학습목표: 인사할 수 있다. 서울가나다초등학교 연락처 010-1234-5678 활동: 인사하기");
  const warn = await visible('ul[aria-label="작성 규정 알림"]').innerText();
  t.ok(warn.includes("학교·기관 이름") && warn.includes("전화번호"), "school name and phone number noticed");

  t.step("4. 예시로 채우기 → AI 피드백 (글만 전송 · 점검표·작성 규정·원문 표시)");
  await visible('button:has-text("예시로 채우기")').click();
  t.ok((await page.inputValue("#lp-plan")).includes("그림 카드(AAC)"), "example plan filled");
  t.ok(!(await visible('ul[aria-label="작성 규정 알림"]').count()), "example has no notices");
  await visible('button:has-text("AI 피드백 받기")').click();
  await visible('[data-testid="lesson-plan-result"]').waitFor({ timeout: 60000 });
  const body = await page.locator('[data-testid="lesson-plan-result"]').innerText();
  for (const need of ["총평", "이렇게 고쳐 쓰세요", "문제 요구 반영", "공고 작성 규정 점검", "연습용 점검표 점수", "실제 채점이 아닙니다"]) t.ok(body.includes(need), `result shows: ${need}`);
  const areaLabels = ["학습목표", "교수·학습활동", "평가", "자료 및 유의점", "전체"];
  const scoreRows = await page.locator(areaLabels.map((l) => `section[aria-label="${l}"] li`).join(", ")).count();
  t.ok(scoreRows === 25, `25 criteria listed under the 5 areas (${scoreRows})`);
  const pointsText = await page.locator('[data-testid="lesson-plan-points"]').innerText();
  t.ok(/14\s*\/\s*25/.test(pointsText), `table-based conversion shown: ${pointsText.replace(/\s+/g, " ")}`);
  t.ok(body.includes("소계 19/25 → 3.8/5점") && body.includes("소계 25/50 → 5/10점"), "area subtotal → points shown like the table");
  t.ok(body.includes("기관명·연도가 없고") && body.includes("실제 채점 점수가 아닙니다"), "the conversion is explained as practice-only");
  t.ok(!body.includes("원문과 조금 달라요"), "all quoted parts are found in the written plan");
  t.ok(body.includes("지원이 3가지 적혀 있어요") || body.includes("3가지"), "requirement advice shown");
  t.ok((await visible("text=지난 연습").count()) >= 1 && (await page.locator('ul[aria-label="지난 연습 목록"] > li').count()) === 1, "attempt saved in the list");

  t.step("5. AI에게 간 요청: 글만 · 지시문 · 구분 표시 · 쓴 시간 · 구조화 응답");
  const req = await last();
  const system = JSON.stringify(req.payload.systemInstruction);
  t.ok(system.includes("교수·학습과정안 작성' 코치") && system.includes("실제 시험의 채점기준이나 점수를 아는 것처럼 말하지 않습니다"), "system: practice-only coach");
  t.ok(system.includes("학생 A") || system.includes("학생 이름"), "system: no invented names rule");
  t.ok(req.userText.includes("<<<과정안 시작>>>") && req.userText.includes("<<<문제 시작>>>") && req.userText.includes("그림 카드(AAC)"), "user: delimited problem and plan");
  t.ok(/쓴 시간 \d\d:\d\d/.test(req.userText), "user: time spent included");
  t.ok(!req.payload.contents.flatMap((c) => c.parts).some((p) => p.fileData || p.inlineData), "no video/file sent");
  const keys = Object.keys(req.payload.generationConfig.responseJsonSchema.properties);
  t.ok(["requirements", "scores", "rules", "fixes", "strengths", "summary"].every((k) => keys.includes(k)), `response schema: ${keys.join(",")}`);
  await page.screenshot({ path: t.shot("lesson-plan-result.png"), fullPage: true });

  t.step("6. 새로고침해도 글·시간·기록이 남음 · 지난 연습 열기 · 이어서 고쳐 쓰기 · 지우기");
  await page.reload();
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  t.ok((await page.inputValue("#lp-plan")).includes("그림 카드(AAC)") && (await page.inputValue("#lp-prompt")).includes("특수학급"), "draft restored");
  t.ok((await timer()) !== "60:00", `time kept: ${await timer()}`);
  t.ok((await page.locator('ul[aria-label="지난 연습 목록"] > li').count()) === 1, "attempt list kept");
  await page.fill("#lp-plan", "다른 글");
  await visible('ul[aria-label="지난 연습 목록"] button:has-text("열기")').click();
  await visible("text=지난 연습을 보고 있어요").waitFor();
  await visible('button:has-text("이 글로 이어서 고쳐 쓰기")').click();
  t.ok((await page.inputValue("#lp-plan")).includes("그림 카드(AAC)"), "continued from the past attempt");
  t.ok((await timer()) === "60:00", "time reset when continuing");
  await visible('ul[aria-label="지난 연습 목록"] button:has-text("지우기")').click();
  t.ok((await page.locator('ul[aria-label="지난 연습 목록"] > li').count()) === 0, "attempt deleted");

  t.step("6-2. 점검표를 바꾸기 전에 저장한 기록(예전 11개 기준)도 그대로 열림 · 지난 연습 목록에 환산은 새 기록에만");
  await page.waitForTimeout(800);
  await page.evaluate((key) => {
    const ids = ["goal.clarity", "goal.standard", "learner.profile", "learner.support", "activity.flow", "activity.align", "activity.detail", "assess.method", "assess.feedback", "writing.rules", "writing.expression"];
    const attempt = (id, hour) => ({
      id,
      createdAt: new Date(2026, 10, 20, hour).toISOString(),
      promptText: "예전 문제",
      planText: "학습목표: 인사할 수 있다. 활동: 인사하기. 평가: 관찰".repeat(2),
      spentSec: 1500,
      model: "gemini-4-hydrogen",
      mock: false,
      result: {
        requirements: [],
        scores: ids.map((x, i) => ({ id: x, score: (i % 5) + 1, reason: "예전 점검표로 남은 근거" })),
        rules: [],
        fixes: [{ quote: "평가: 관찰", problem: "기준이 없어요", rewrite: "기준을 쓰기", criterion: "assess.method" }],
        strengths: [],
        summary: "예전 점검표로 받은 총평입니다.",
      },
    });
    localStorage.setItem(key, JSON.stringify([attempt("old-1", 9)]));
  }, "imyong.lessonPlan.attempts.v1");
  await page.reload();
  await visible('ul[aria-label="지난 연습 목록"] button:has-text("열기")').click();
  await visible('[data-testid="lesson-plan-result"]').waitFor();
  const oldBody = await page.locator('[data-testid="lesson-plan-result"]').innerText();
  t.ok(oldBody.includes("예전 점검표로 받은 총평입니다."), "old attempt opens with its summary");
  t.ok(oldBody.includes("점검표를 바꾸기 전에 저장한 기록"), "says it was saved before the checklist changed");
  const oldRows = await page.locator('section[aria-label="학습목표·성취기준"] li, section[aria-label="학습자 이해·지원"] li, section[aria-label="교수·학습 활동"] li, section[aria-label="평가"] li, section[aria-label="작성 규정·표현"] li').count();
  t.ok(oldRows === 11, `old attempt shows its own 11 criteria (${oldRows})`);
  t.ok((await page.locator('[data-testid="lesson-plan-points"]').count()) === 0 && !oldBody.includes("표 기준 환산"), "no table-based conversion for old attempts");
  t.ok(oldBody.includes("평가 방법·기준의 구체성"), "old criterion labels are kept in the fix list");
  await visible('ul[aria-label="지난 연습 목록"] button:has-text("지우기")').click();
  t.ok((await page.locator('ul[aria-label="지난 연습 목록"] > li').count()) === 0, "old attempt deleted");

  t.step("7. 60분 초과: 초과 표시 · 경고 · AI에게 '초과'로 전달");
  await page.waitForTimeout(800); // 직전 자동 저장(0.4초 뒤)이 끝난 다음에 저장소를 바꿈
  await page.evaluate(
    (key) => localStorage.setItem(key, JSON.stringify({ promptText: "문제", planText: "학습목표: 인사할 수 있다. ".repeat(4), elapsedSec: 3700, savedAt: new Date().toISOString() })),
    DRAFT_KEY,
  );
  await page.reload();
  await visible('[role=timer]').waitFor();
  t.ok((await timer()) === "+01:40", `over the limit: ${await timer()}`);
  t.ok((await visible('[role=alert]:has-text("60분이 지났어요")').count()) === 1, "over-limit warning");
  await visible('button:has-text("AI 피드백 받기")').click();
  await visible('[data-testid="lesson-plan-result"]').waitFor({ timeout: 60000 });
  t.ok((await last()).userText.includes("제한 60분 초과"), "AI is told the time limit was exceeded");

  t.step("8. 오류(API 키 오류)는 알기 쉬운 안내로 · 글은 그대로");
  await t.fake.mode("bad-key");
  await visible('button:has-text("AI 피드백 받기")').click();
  await page.waitForFunction(() => document.body.innerText.includes("API 키가 올바르지 않습니다"), null, { timeout: 60000 });
  t.ok((await visible('[role=alert]:has-text("API 키가 올바르지 않습니다")').count()) === 1, "error alert shown");
  t.ok((await page.inputValue("#lp-plan")).includes("학습목표"), "the written plan is kept after an error");
  await t.fake.mode("normal");

  t.step("9. 새로 쓰기는 한 번 더 눌러야 지움 · 모바일 폭에서 가로 스크롤 없음");
  await visible('button:has-text("새로 쓰기")').click();
  await visible('button:has-text("정말 지울까요?")').waitFor();
  t.ok((await page.inputValue("#lp-plan")).length > 0, "first click does not erase");
  await visible('button:has-text("정말 지울까요?")').click();
  t.ok((await page.inputValue("#lp-plan")) === "" && (await timer()) === "60:00", "second click clears text and time");
  await page.reload();
  t.ok((await page.inputValue("#lp-plan")) === "", "cleared draft stays cleared");
  // 머리글 링크가 늘어도 좁은 노트북·태블릿 폭에서 넘치지 않음 (머리글 오른쪽 끝이 화면 안)
  for (const width of [640, 700, 768, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${t.base}/lesson-plan`);
    await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      navRight: Math.round(document.querySelector("header nav").getBoundingClientRect().right),
      width: document.documentElement.clientWidth,
    }));
    t.ok(m.over <= 0 && m.navRight <= m.width, `header fits at ${width}px (overflow ${m.over}px, nav right ${m.navRight}px)`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/lesson-plan`);
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no horizontal scroll at 390px (overflow ${overflow}px)`);
  await page.screenshot({ path: t.shot("lesson-plan-mobile.png"), fullPage: true });

  t.step("10. 휴대폰 폭: 머리글 링크가 숨어도 아래 탭 막대에서 '지도안'으로 갈 수 있음 (좁은 폰 폭에서도 6개 탭이 안 넘침)");
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${t.base}/`);
    const bar = page.getByRole("navigation", { name: "주요 화면" });
    await bar.waitFor();
    const m = await bar.evaluate((el) => ({
      over: el.scrollWidth - el.clientWidth,
      tabs: [...el.querySelectorAll('a[href]')].map((a) => ({ href: a.getAttribute("href"), w: Math.round(a.getBoundingClientRect().width), right: Math.round(a.getBoundingClientRect().right) })),
      width: document.documentElement.clientWidth,
    }));
    t.ok(m.tabs.some((x) => x.href === "/lesson-plan"), `bottom tab bar has 지도안 at ${width}px`);
    t.ok(m.over <= 0 && m.tabs.every((x) => x.right <= m.width && x.w >= 48), `tabs fit at ${width}px (${m.tabs.map((x) => x.w).join("/")}px)`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/`);
  await page.getByRole("navigation", { name: "주요 화면" }).getByRole("link", { name: "지도안" }).click();
  await page.waitForURL("**/lesson-plan");
  await visible("text=교수·학습과정안 쓰기 (인천)").first().waitFor();
  t.ok(true, "tapping 지도안 in the bottom tab bar opens the lesson-plan screen");
  await page.screenshot({ path: t.shot("lesson-plan-mobile-tabbar.png") });

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
