// 휴대폰 화면·접근성: 가로 넘침 없음 · 누를 곳 크기 · 읽기용 이름 · 글자 크기·대비 · '동작 줄이기'
// 화면을 고치다가 휴대폰에서 다시 작아지거나, 연한 글자가 늘어나는 것을 막는 점검입니다.
import { chooseCard, problemPicker, selector } from "../lib/app.mjs";
export const title = "휴대폰 화면 · 접근성(크기·이름·글자 대비·동작 줄이기)";

const PAGES = ["/", "/report", "/exam", "/history", "/practice", "/guide"];

// 화면 안에서 실행: 누르기 어려운 것 · 이름 없는 것 · 너무 작은 글자
function scanLayout() {
  const rect = (e) => e.getBoundingClientRect();
  const shown = (e) => {
    const r = rect(e);
    return r.width > 1 && r.height > 1;
  };
  const label = (e) => ((e.innerText || e.getAttribute("aria-label") || e.getAttribute("title") || e.type || e.tagName) + "").trim().slice(0, 18);

  // 문장 속 글 링크(inline)와 라디오·체크박스(겉의 label이 눌림 영역)는 제외
  const targets = [...document.querySelectorAll("button, [role=tab], a")].filter((e) => {
    if (!shown(e) || e.disabled || e.getAttribute("aria-disabled") === "true") return false;
    if (getComputedStyle(e).display === "inline") return false;
    return true;
  });
  const small = targets.filter((e) => rect(e).height < 32 || rect(e).width < 32).map((e) => `${label(e)} ${Math.round(rect(e).width)}x${Math.round(rect(e).height)}`);

  const named = [...document.querySelectorAll("button, a, input, select, textarea")].filter((e) => {
    if (e.type === "hidden") return false;
    if (e.closest('[aria-hidden="true"]')) return false; // 화면 읽기에서 빠진 장식(예: 탭 줄 옆 밀기 화살표, tabindex=-1)
    const text = (e.textContent || "").trim(); // 접힌 영역 안은 innerText가 비므로 textContent로
    return !text && !e.getAttribute("aria-label") && !e.getAttribute("aria-labelledby") && !e.getAttribute("title") && !(e.labels && e.labels.length) && !e.closest("label");
  });
  const unnamed = named.map((e) => `${e.tagName.toLowerCase()}${e.type ? `[${e.type}]` : ""}`);

  const tiny = new Set();
  document.querySelectorAll("body *").forEach((e) => {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !shown(e)) return;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < 11) tiny.add(`${fs}px ${(e.innerText || "").trim().slice(0, 14)}`);
  });

  return { overflowX: document.documentElement.scrollWidth > innerWidth + 2, small, unnamed, tiny: [...tiny] };
}

// 화면 안에서 실행: 글자색과 배경색의 대비가 기준(작은 글자 4.5:1, 큰 글자 3:1)에 못 미치는 것 (비활성 버튼은 제외)
function scanContrast() {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true });
  const px = (c) => {
    if (!c || c === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = "#000";
    cx.fillStyle = c;
    cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const backdrop = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = px(getComputedStyle(e).backgroundColor);
      if (c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let base = { r: 255, g: 255, b: 255 };
    for (const c of layers.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
    return base;
  };
  const bad = new Map();
  document.querySelectorAll("body *").forEach((el) => {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (el.closest(":disabled, [aria-disabled=true], .sr-only, [aria-hidden=true]")) return;
    const cs = getComputedStyle(el);
    const fg = px(cs.color);
    const bg = backdrop(el);
    const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
    const [hi, lo] = [Math.max(lum(mix), lum(bg)), Math.min(lum(mix), lum(bg))];
    const ratio = (hi + 0.05) / (lo + 0.05);
    const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && parseInt(cs.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) bad.set(`${(el.innerText || "").trim().slice(0, 16)} (${ratio.toFixed(2)})`, 1);
  });
  return [...bad.keys()];
}

// 휴대폰 흉내 화면에서는 내용이 넓으면 화면 자체가 넓어져(scrollWidth도 같이 커짐) '가로 넘침'으로 안 잡히므로, 화면 폭이 390을 넘었는지로 봄
const PHONE_W = 390;
const widenedBy = (page) => page.evaluate((w) => Math.max(0, window.innerWidth - w, document.documentElement.scrollWidth - w), PHONE_W);

// 입력 화면에서 문제를 하나 보관해 둠(실전 모드 준비 화면의 '문제' 칸·시간 칸이 나타나게)
async function storeProblem(page, name) {
  await page.getByRole("textbox", { name: "문제 이름" }).fill(name);
  await page.locator("form button[type=submit]").filter({ hasText: "보관하기" }).first().click();
  await page.getByText(/저장했어요/).first().waitFor();
}

export default async function run(t) {
  t.step("1. 휴대폰 너비(390px): 가로 넘침 없음 · 누르기 쉬운 크기 · 이름 · 글자 크기");
  {
    const { page, errors } = await t.open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, contextOptions: { isMobile: true, hasTouch: true } });
    for (const path of PAGES) {
      await page.goto(`${t.base}${path}`);
      await page.waitForLoadState("networkidle");
      if (path === "/") await page.locator('button[aria-expanded]:has-text("고급 설정")').click();
      const r = await page.evaluate(scanLayout);
      t.ok(!r.overflowX, `${path}: no horizontal scroll`);
      t.ok((await widenedBy(page)) === 0, `${path}: screen not widened by content (${await widenedBy(page)}px)`);
      t.ok(r.small.length === 0, `${path}: tap targets at least 32px ${JSON.stringify(r.small)}`);
      t.ok(r.unnamed.length === 0, `${path}: every control has a name ${JSON.stringify(r.unnamed)}`);
      t.ok(r.tiny.length === 0, `${path}: no text under 11px ${JSON.stringify(r.tiny)}`);
    }
    // 기록 화면(기록이 있는 상태): 세부 기준 보기·정렬 고르기, 이번 주 체크리스트, 저장 공간 고르기
    await page.goto(`${t.base}/history`);
    await page.waitForLoadState("networkidle");
    await page.setInputFiles('input[type=file][accept="application/json,.json"]', t.assets.oldBackup);
    await selector(page, "정렬").waitFor();
    await page.waitForTimeout(300);
    let h = await page.evaluate(scanLayout);
    t.ok((await widenedBy(page)) === 0, `/history with records: screen not widened (${await widenedBy(page)}px)`);
    t.ok(h.small.length === 0, `/history with records: tap targets at least 32px ${JSON.stringify(h.small)}`);
    t.ok(h.unnamed.length === 0, `/history with records: every control has a name ${JSON.stringify(h.unnamed)}`);
    await selector(page, "정렬").click();
    await page.getByRole("option").first().waitFor();
    h = await page.evaluate(scanLayout);
    t.ok(h.small.length === 0, `/history sort list open: tap targets at least 32px ${JSON.stringify(h.small)}`);
    await page.keyboard.press("Escape");
    // 새 분석 화면은 시험 유형마다 시간 조건 칸이 다르므로(예: 심층면접에만 긴 시간 프리셋) 유형별로도 확인
    await page.goto(`${t.base}/`);
    await page.waitForLoadState("networkidle");
    for (const [name, label] of [[/^심층면접/, "심층면접"], [/^수업실연/, "수업실연"], [/^수업나눔/, "수업나눔"]]) {
      await chooseCard(page, name);
      // 값이 들어 있어야 숫자 칸 안의 지우기(×) 단추가 나타나므로 하나 채워 둠
      const first = page.getByRole("spinbutton").first();
      await first.fill("5");
      await first.press("Enter");
      await page.waitForTimeout(300);
      const r = await page.evaluate(scanLayout);
      t.ok(!r.overflowX, `/ (${label}): no horizontal scroll`);
      t.ok((await widenedBy(page)) === 0, `/ (${label}): screen not widened by content (${await widenedBy(page)}px)`);
      t.ok(r.small.length === 0, `/ (${label}): tap targets at least 32px ${JSON.stringify(r.small)}`);
    }
    // 문제 보관함: 목록·보관 양식을 열어도 화면이 넓어지거나 누르기 작은 곳이 없어야 함
    await page.getByRole("button", { name: /보관함에서 불러오기/ }).click();
    let r = await page.evaluate(scanLayout);
    t.ok((await widenedBy(page)) === 0, `problem list open: screen not widened (${await widenedBy(page)}px)`);
    t.ok(r.small.length === 0, `problem list open: tap targets at least 32px ${JSON.stringify(r.small)}`);
    await page.fill("#prompt-text", "휴대폰 화면 확인용 문제 글");
    await page.getByRole("button", { name: "이 문제 보관하기" }).click();
    await page.getByRole("textbox", { name: "문제 이름" }).waitFor();
    r = await page.evaluate(scanLayout);
    t.ok((await widenedBy(page)) === 0, `problem save form open: screen not widened (${await widenedBy(page)}px)`);
    t.ok(r.small.length === 0, `problem save form open: tap targets at least 32px ${JSON.stringify(r.small)}`);
    t.ok(r.unnamed.length === 0, `problem save form open: every control has a name ${JSON.stringify(r.unnamed)}`);
    // 실전 모드 준비 화면: 문제를 보관해 두면 시험 유형마다 시간 칸·문제 고르기·스위치가 나타나므로 유형별로, 문제 목록을 연 모습까지 확인
    await storeProblem(page, "휴대폰 확인 문제");
    await page.goto(`${t.base}/exam`);
    await page.waitForLoadState("networkidle");
    await chooseCard(page, /^수업나눔/); // 문제는 수업나눔으로 보관했고, 새로 열면 기본 유형(수업실연)부터 시작하므로
    await problemPicker(page).waitFor();
    for (const [name, label] of [[/^수업나눔/, "수업나눔"], [/^수업실연/, "수업실연"], [/^심층면접/, "심층면접"]]) {
      await chooseCard(page, name);
      await page.waitForTimeout(300);
      r = await page.evaluate(scanLayout);
      t.ok(!r.overflowX, `/exam (${label}): no horizontal scroll`);
      t.ok((await widenedBy(page)) === 0, `/exam (${label}): screen not widened by content (${await widenedBy(page)}px)`);
      t.ok(r.small.length === 0, `/exam (${label}): tap targets at least 32px ${JSON.stringify(r.small)}`);
      t.ok(r.unnamed.length === 0, `/exam (${label}): every control has a name ${JSON.stringify(r.unnamed)}`);
    }
    await chooseCard(page, /^수업나눔/);
    await problemPicker(page).click();
    await page.getByRole("option").first().waitFor();
    r = await page.evaluate(scanLayout);
    t.ok((await widenedBy(page)) === 0, `/exam problem list open: screen not widened (${await widenedBy(page)}px)`);
    t.ok(r.small.length === 0, `/exam problem list open: tap targets at least 32px ${JSON.stringify(r.small)}`);
    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  }

  t.step("2. 글자 대비(PC 너비): 비활성 버튼 말고는 모두 읽기 쉬운 대비");
  {
    const { page, errors } = await t.open();
    for (const path of PAGES) {
      await page.goto(`${t.base}${path}`);
      await page.waitForLoadState("networkidle");
      if (path === "/") await page.locator('button[aria-expanded]:has-text("고급 설정")').click();
      if (path === "/history") {
        // 기록이 있고 백업 안 한 상태(백업 알림이 보이는 화면)까지 함께 확인
        await page.setInputFiles('input[type=file][accept="application/json,.json"]', t.assets.oldBackup);
        await page.locator('section[aria-label="백업 안내"]').waitFor();
      }
      const bad = await page.evaluate(scanContrast);
      t.ok(bad.length === 0, `${path}: text contrast ${JSON.stringify(bad)}`);
    }
    // 실전 모드 준비 화면(문제를 보관해 둔 상태: 문제 칸·시간 칸·스위치가 모두 보임)
    await page.goto(`${t.base}/`);
    await page.fill("#prompt-text", "글자 대비 확인용 문제 글");
    await page.getByRole("button", { name: "이 문제 보관하기" }).click();
    await storeProblem(page, "글자 대비 확인 문제");
    await page.goto(`${t.base}/exam`);
    await page.waitForLoadState("networkidle");
    await problemPicker(page).waitFor();
    const badExam = await page.evaluate(scanContrast);
    t.ok(badExam.length === 0, `/exam (문제 보관 후): text contrast ${JSON.stringify(badExam)}`);
    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  }

  t.step("3. 동작 줄이기: 운영체제 설정을 켜면 깜빡임·전환이 멈추고, 돌아가는 아이콘은 천천히");
  {
    const probe = () => {
      const mk = (cls) => {
        const d = document.createElement("div");
        d.className = cls;
        document.body.appendChild(d);
        const cs = getComputedStyle(d);
        return { dur: parseFloat(cs.animationDuration), count: cs.animationIterationCount };
      };
      return { pulse: mk("animate-pulse"), spin: mk("animate-spin"), transition: parseFloat(getComputedStyle(document.querySelector("a[href='/guide']")).transitionDuration) };
    };
    const calm = await t.open({ contextOptions: { reducedMotion: "reduce" } });
    await calm.page.goto(`${t.base}/`);
    const a = await calm.page.evaluate(probe);
    t.ok(a.pulse.count === "1" && a.pulse.dur < 0.001, "reduce: pulse runs once, instantly");
    t.ok(a.spin.count === "infinite" && a.spin.dur >= 2, "reduce: spinner still turns, slowly");
    t.ok(a.transition < 0.001, "reduce: hover transitions are instant");
    const normal = await t.open({ contextOptions: { reducedMotion: "no-preference" } });
    await normal.page.goto(`${t.base}/`);
    const b = await normal.page.evaluate(probe);
    t.ok(b.pulse.count === "infinite" && b.spin.dur === 1, "default: animations unchanged");
  }
}
