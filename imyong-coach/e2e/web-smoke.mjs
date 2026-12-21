#!/usr/bin/env node
// 웹판(Vercel) 점검: 휴대폰 크기(390px)에서 OpenRouter 로그인(가짜) → 샘플 문항 → 영상 올리기 → 2단계 분석 → 리포트
//   + Gemini 키(가짜)로 지도안 손글씨 사진 옮겨 적기: 오류는 기술 정보와 함께 안내, 서버 혼잡(503)은 자동으로 다시 요청
//   + Gemini 키(가짜)로 영상 바로 분석: 파일 올리기 → 스트리밍 분석 1번, 점수 안정화를 켜면 같은 요청을 2번 보내 평균
//   + 같은 Gemini 키로 연결 테스트(성공·키 오류) · 구간 다시 연습(영상 올려 확인 → 기록에 남김) · 지도안 AI 피드백(글만 전송)
//   + OpenAI·Claude·Grok 키(가짜)로 연결 테스트(모델 목록 조회: 성공·키 오류·브라우저 차단 안내)와 채점: 영상 인식은 Gemini, 채점만 그 회사로 직접 요청 (Claude가 혼잡하면 자동으로 다시 요청)
//   + OpenRouter만 연결했을 때 구간 다시 연습: 영상을 OpenRouter의 영상 모델로 확인
// 실제 OpenRouter·Gemini·비용 없음 — 브라우저의 openrouter.ai·generativelanguage.googleapis.com 요청을 가로채 가짜 응답. 화면 사진은 ../docs/screenshots/web-*.png
//   node e2e/web-smoke.mjs   (웹판을 .next-web에 빌드해 실행)
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { localRecords } from "./lib/app.mjs";
import { ensureAssets } from "./lib/assets.mjs";
import { importApp, ROOT } from "./lib/load-ts.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = path.resolve(ROOT, "..", "docs", "screenshots");
const PORT = 3170;
const env = { ...process.env, NEXT_PUBLIC_APP_MODE: "web", NEXT_DIST_DIR: ".next-web", APP_MODE: "", GEMINI_API_KEY: "" };
if (!process.argv.includes("--no-build")) execFileSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], { cwd: ROOT, env, stdio: "inherit" });
const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 60; i++) {
  if (await fetch(base).then((r) => r.ok).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}

const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
const sample = structuredClone(SAMPLE_REPORTS.interview);
delete sample.mode;
const perception = { transcript: sample.transcript, observations: [{ start: "00:05", end: "00:20", kind: "시선", note: "카메라를 바라봄" }], setting: "휴대폰 앞 카메라" };
delete sample.transcript;
const calls = [];
// 구간 다시 연습의 가짜 AI 답 (Gemini·OpenRouter 두 경로에서 같이 씀)
const practiceOut = {
  transcript: [
    { at: "0:02", text: "자, 친구를 만나면 어떻게 인사할까요?" },
    { at: "00:06", text: "(잠시 기다림) 손을 흔들어도 좋아요." },
  ],
  verdict: "partly",
  score: 3,
  good: ["발문 뒤 3초 정도 기다렸어요."],
  remaining: ["반응을 칭찬하는 말이 짧아요."],
  nextTry: "학생이 반응하면 '손을 흔들어 인사했구나!'처럼 행동을 짚어 칭찬해 보세요.",
  summary: "기다림은 좋아졌지만 칭찬이 아직 짧아요.",
};
const orVideoCalls = []; // OpenRouter로 간 영상 요청: 인식인지 구간 연습인지 구분해 기록

const browser = await chromium.launch();
let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failed = true;
};
try {
  const assets = await ensureAssets(chromium);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR" });
  // 가짜 OpenRouter
  await ctx.route("https://openrouter.ai/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push(`${req.method()} ${url.pathname}`);
    if (url.pathname === "/auth") {
      const back = new URL(url.searchParams.get("callback_url"));
      back.searchParams.set("code", "FAKE-CODE");
      back.searchParams.set("state", url.searchParams.get("state"));
      return route.fulfill({ status: 302, headers: { Location: back.toString() } });
    }
    const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
    if (url.pathname === "/api/v1/auth/keys") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ key: "sk-or-v1-fakefakefakefake1234" }) });
    if (url.pathname === "/api/v1/key") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: { usage: 0.42, limit: 10, limit_remaining: 9.58 } }) });
    if (url.pathname === "/api/v1/models") {
      const data = [
        { id: "anthropic/claude-sonnet-5.5", name: "Anthropic: Claude Sonnet 5.5", architecture: { input_modalities: ["text", "image"] } },
        { id: "google/gemini-4-hydrogen", name: "Google: Gemini 4 Hydrogen", architecture: { input_modalities: ["text", "image", "video"] } },
      ];
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data }) });
    }
    if (url.pathname === "/api/v1/chat/completions") {
      const body = JSON.parse(req.postData() ?? "{}");
      const hasVideo = JSON.stringify(body.messages).includes('"video_url"');
      if (hasVideo) {
        const isPractice = JSON.stringify(body.messages).includes("구간 다시 연습");
        orVideoCalls.push({ kind: isPractice ? "practice" : "perception", model: body.model, text: JSON.stringify(body.messages).slice(0, 200000) });
        return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(isPractice ? practiceOut : perception) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }) });
      }
      const text = JSON.stringify(sample);
      const chunks = [];
      for (let i = 0; i < text.length; i += 3000) chunks.push(`data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + 3000) } }] })}\n\n`);
      chunks.push(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 900, completion_tokens: 400 } })}\n\ndata: [DONE]\n\n`);
      return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: chunks.join("") });
    }
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(`${base}/`);
  await page.waitForURL("**/setup", { timeout: 30_000 });
  await page.getByRole("heading", { name: "AI를 어떻게 연결할까요?" }).waitFor();
  check(true, "first visit goes to the web setup screen");
  check((await page.getByText("ChatGPT 구독으로 로그인").count()) > 0 && (await page.getByText("PC 앱에서").count()) > 0, "ChatGPT/local marked PC-only");
  await page.screenshot({ path: path.join(OUT, "web-mobile-setup.png") });

  await page.getByText("OpenRouter로 로그인 (Claude 등)", { exact: true }).click(); // 카드를 누름
  await page.getByRole("button", { name: "OpenRouter로 로그인" }).click();
  await page.waitForURL("**/setup?connected=openrouter*", { timeout: 30_000 }).catch(() => {});
  await page.getByText("OpenRouter 연결됨").waitFor({ timeout: 30_000 });
  check(calls.some((c) => c === "POST /api/v1/auth/keys"), "PKCE code exchanged in the browser");
  await page.getByRole("button", { name: "연결 테스트" }).click();
  await page.getByText("남은 한도 $9.58").last().waitFor();
  check(true, "credits shown");
  await page.screenshot({ path: path.join(OUT, "web-mobile-connected.png") });
  const stored = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("imyong-coach-settings");
    r.onsuccess = () => {
      const g = r.result.transaction("kv").objectStore("kv").get("web-keys:data");
      g.onsuccess = () => res(JSON.stringify(g.result ? Object.keys(g.result) : []));
    };
  }));
  check(stored.includes("iv") && stored.includes("data"), "key stored encrypted in IndexedDB");

  await page.getByRole("button", { name: "샘플 문제로 바로 연습하기" }).click();
  await page.waitForURL(`${base}/`);
  await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
  await page.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
  await page.screenshot({ path: path.join(OUT, "web-mobile-home.png") });
  await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
  await page.waitForURL("**/report");
  await page.getByText("AI 분석 완료").first().waitFor({ timeout: 240_000 });
  check(calls.filter((c) => c === "POST /api/v1/chat/completions").length === 2, "perception + grading went straight to OpenRouter from the browser");
  check((await page.getByText(/채점: 내 OpenRouter 크레딧 \+ 영상 인식: 내 OpenRouter 크레딧/).count()) > 0, "payer shown");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, "web-mobile-report.png") });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 1, `no sideways scroll (${overflow}px)`);
  const manifest = await (await fetch(`${base}/manifest.webmanifest`)).json();
  check(manifest.display === "standalone" && manifest.icons.length >= 2, "PWA manifest");
  const csp = (await fetch(base)).headers.get("content-security-policy") ?? "";
  check(csp.includes("connect-src 'self'") && csp.includes("https://openrouter.ai"), "CSP limits connections to the AI providers");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);

  // ── 웹판 점수 안정화: 영상 인식은 한 번, 채점만 두 번 → 평균 (예전에는 웹판이 이 설정을 무시했음) ──
  {
    const chatCalls = () => calls.filter((c) => c === "POST /api/v1/chat/completions").length;
    const before = chatCalls();
    // 휴대폰에서는 아래 탭 막대의 '연습'이 새 분석 화면
    await page.getByRole("navigation", { name: "주요 화면" }).getByRole("link", { name: "연습" }).click();
    await page.waitForURL(`${base}/`);
    const advanced = page.locator('button[aria-controls="advanced-settings"] >> visible=true');
    await advanced.waitFor();
    if ((await advanced.getAttribute("aria-expanded")) !== "true") await advanced.click();
    await page.getByRole("switch", { name: /점수 안정화/ }).check();
    await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
    await page.waitForURL("**/report");
    await page.getByText("AI 분석 완료").first().waitFor({ timeout: 240_000 });
    check(chatCalls() - before === 3, `stabilization on the web: one perception + two gradings (${chatCalls() - before} calls)`);
    check((await page.getByText(/2회 채점 평균/).count()) > 0, "completion card says 2 runs averaged");
    check(errors.length === 0, `no page errors after stabilization ${JSON.stringify(errors)}`);
  }

  // ── 웹판 OpenRouter만 연결: 구간 다시 연습은 올린 영상을 OpenRouter의 영상 모델로 확인 (Gemini 키 없음) ──
  {
    const practiceBefore = orVideoCalls.filter((c) => c.kind === "practice").length;
    try {
      await page.getByRole("tab", { name: /구간 피드백/ }).click();
      await page.locator('button:has-text("이 장면 다시 연습") >> visible=true').first().click();
      await page.waitForURL("**/practice");
      await page.getByRole("tab", { name: "파일로 올리기" }).click();
      await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
      await page.locator('video[aria-label="이번 연습 영상"]').waitFor();
      await page.locator('button:has-text("AI로 확인하기") >> visible=true').click();
      const result = page.locator('section[aria-label="확인 결과"]');
      await result.waitFor({ timeout: 120_000 });
      await result.locator("text=이 결과를 분석 기록에 남겼어요.").waitFor({ timeout: 15_000 });
      const shown = await result.innerText();
      const pr = orVideoCalls.filter((c) => c.kind === "practice");
      check(shown.includes("일부 개선") && shown.includes("기다림은 좋아졌지만"), "web practice (OpenRouter): verdict and summary shown");
      check(pr.length - practiceBefore === 1 && pr.at(-1).model === "google/gemini-4-hydrogen" && pr.at(-1).text.includes("[지난 피드백]"), `web practice (OpenRouter): one request to the video model with the scene's earlier feedback (${pr.length - practiceBefore} / ${pr.at(-1)?.model})`);
      const orec = (await localRecords(page)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
      check(orec.practice?.length === 1 && orec.practice[0].verdict === "partly", "web practice (OpenRouter): the attempt is stored on the analysis record");
    } catch (err) {
      const shown = await page.locator("[role=alert], [role=status]").allInnerTexts().catch(() => []);
      console.log(`✗ web practice (OpenRouter): did not finish — screen: ${JSON.stringify(shown)} / url: ${page.url()} / video requests: ${JSON.stringify(orVideoCalls.map((c) => c.kind))} / page errors: ${JSON.stringify(errors)}`);
      throw err;
    }
    check(errors.length === 0, `web practice (OpenRouter): no page errors ${JSON.stringify(errors)}`);
  }

  // ── 웹판 지도안 손글씨 옮겨 적기: 브라우저가 내 Gemini 키로 사진을 직접 읽음 (새 브라우저 상태에서 키 붙여 넣기부터) ──
  {
    const { SAMPLE_LESSON_PLAN_HANDWRITING } = await importApp("src/lib/mock/sampleLessonPlan.ts");
    const gctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR" });
    const gcalls = [];
    let glast = null; // 가장 최근 생성 요청(주소·generationConfig)
    let scenario = "bad-request";
    let busyLeft = 0;
    await gctx.route("https://generativelanguage.googleapis.com/**", async (route) => {
      const req = route.request();
      const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" } });
      const pathname = new URL(req.url()).pathname;
      if (pathname.endsWith(":generateContent")) {
        gcalls.push(pathname);
        try {
          glast = { pathname, config: JSON.parse(req.postData() ?? "{}").generationConfig ?? {} };
        } catch {
          glast = { pathname, config: {} };
        }
      }
      const fail = (status, st, message) => route.fulfill({ status, headers: cors, body: JSON.stringify({ error: { code: status, message, status: st } }) });
      if (scenario === "bad-request") return fail(400, "INVALID_ARGUMENT", "Request contains an invalid argument.");
      if (busyLeft > 0) {
        busyLeft--;
        return fail(503, "UNAVAILABLE", "The model is overloaded. Please try again later.");
      }
      return route.fulfill({
        status: 200,
        headers: cors,
        body: JSON.stringify({
          candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(SAMPLE_LESSON_PLAN_HANDWRITING) }] }, finishReason: "STOP", index: 0 }],
          usageMetadata: { promptTokenCount: 2500, candidatesTokenCount: 700, totalTokenCount: 3200 },
        }),
      });
    });
    const gpage = await gctx.newPage();
    const gerrors = [];
    gpage.on("pageerror", (e) => gerrors.push(String(e)));
    await gpage.goto(`${base}/`);
    await gpage.waitForURL("**/setup", { timeout: 30_000 });
    await gpage.getByText("API 키 붙여넣기", { exact: true }).first().click();
    await gpage.getByLabel("키", { exact: true }).fill("AIzaSyFAKEfakeFAKEfake1234567890abcdef");
    await gpage.getByRole("button", { name: "저장", exact: true }).click();
    await gpage.waitForFunction(
      () =>
        new Promise((res) => {
          const r = indexedDB.open("imyong-coach-settings");
          r.onerror = () => res(false);
          r.onsuccess = () => {
            try {
              const g = r.result.transaction("kv").objectStore("kv").get("web-keys:data");
              g.onsuccess = () => res(Boolean(g.result));
              g.onerror = () => res(false);
            } catch {
              res(false);
            }
          };
        }),
      null,
      { timeout: 30_000 },
    );
    await gpage.goto(`${base}/lesson-plan`);
    await gpage.locator('input[aria-label="손글씨 답안 사진·PDF 고르기"]').setInputFiles(assets.png);
    await gpage.locator('ul[aria-label="올린 답안 사진"] > li').first().waitFor();
    const transcribe = () => gpage.locator('button:has-text("글로 옮겨 적기") >> visible=true').click();

    // ① Gemini가 요청을 거부(400): 안내 문구 + 원인을 가릴 기술 정보(HTTP 번호)를 함께 보임
    await transcribe();
    const rejected = gpage.locator('[role=alert]:has-text("Gemini가 요청을 거부했습니다")');
    await rejected.waitFor({ timeout: 30_000 });
    check((await rejected.innerText()).includes("기술 정보: HTTP 400"), "web handwriting: error shows the technical detail (HTTP 400)");
    check(gcalls.length === 1, `web handwriting: a rejected request is not retried (${gcalls.length} request)`);

    // ② 서버 혼잡(503) 한 번: PC 앱처럼 잠시 뒤 자동으로 다시 요청해 성공
    scenario = "busy-once";
    busyLeft = 1;
    const before = gcalls.length;
    await transcribe();
    await gpage.getByText("틀린 글자가 있을 수 있어요").first().waitFor({ timeout: 60_000 });
    check(gcalls.length - before === 2, `web handwriting: busy (503) once → retried automatically (${gcalls.length - before} requests)`);
    check((await gpage.inputValue("#lp-plan")).includes("1. 학습목표"), "web handwriting: transcribed text is in the plan box");
    check((await gpage.locator('[role=alert]:has-text("Gemini가 요청을 거부했습니다")').count()) === 0, "web handwriting: the earlier error is cleared");
    check(glast && glast.pathname.includes("gemini-4-hydrogen") && glast.config.thinkingConfig === undefined, `web handwriting: Hydrogen sends no thinking level (${glast?.pathname}, ${JSON.stringify(glast?.config.thinkingConfig)})`);

    // ③ Neon을 고르면 그 모델로 요청하고, 웹판도 생각 수준은 보내지 않음(.env 없이 모델 기본값)
    await gpage.getByRole("radio", { name: /Neon/ }).check();
    scenario = "ok";
    await gpage.locator('button:has-text("글로 옮겨 적기") >> visible=true').click();
    // 글칸에 글이 있으므로 옮겨 적은 뒤 '붙이기·바꾸기'를 고르게 함 → 바꾸기
    await gpage.locator('button:has-text("지금 글을 이걸로 바꾸기") >> visible=true').click({ timeout: 60_000 });
    check(glast && glast.pathname.includes("gemini-4-neon"), `web handwriting: Neon request used the Neon model (${glast?.pathname})`);
    check(glast?.config.thinkingConfig === undefined, `web handwriting: Neon sends no thinking level either (${JSON.stringify(glast?.config.thinkingConfig)})`);
    check(gerrors.length === 0, `web handwriting: no page errors ${JSON.stringify(gerrors)}`);
    await gctx.close();
  }

  // ── 웹판 Gemini 직접 분석: 브라우저가 내 Gemini 키로 영상을 올리고(파일 API) 스트리밍으로 채점 — 점수 안정화를 켜면 같은 요청을 두 번 보내 평균 ──
  {
    const wctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR" });
    const G = "https://generativelanguage.googleapis.com";
    const expose = { "Access-Control-Expose-Headers": "x-goog-upload-url, x-goog-upload-status" };
    const { SAMPLE_LESSON_PLAN_RESULT } = await importApp("src/lib/mock/sampleLessonPlan.ts");
    const fakeFile = { name: "files/web-smoke", uri: `${G}/v1beta/files/web-smoke`, mimeType: "video/mp4" };
    const wlog = { starts: 0, finalizes: 0, gets: 0, streams: [], generates: [], providers: [], tests: [] };
    let badKey = false; // true면 글 생성 요청을 '키가 올바르지 않음'(400)으로 거절
    // 점수 안정화로 보낸 두 요청 중 뒤에 온 것은 첫 항목 점수를 1점 바꿔 보내서, 평균·두 번의 결과가 기록에 남는지 확인
    let varyNth = 0;
    const directReport = (n) => {
      const body = structuredClone(SAMPLE_REPORTS.interview);
      delete body.mode;
      if (n === varyNth) {
        const cell = Object.values(Object.values(body.scores)[0])[0];
        cell.score = cell.score >= 5 ? cell.score - 1 : cell.score + 1;
      }
      return body;
    };
    await wctx.route(`${G}/**`, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json", ...expose };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS", ...expose } });
      // 파일 올리기(이어 올리기): ① 시작 → 올릴 주소 받기 ② 올리고 마무리 → 파일 정보 ③ 처리 상태(처음엔 준비 중, 다음부터 ACTIVE)
      if (req.method() === "POST" && /^\/upload\/v1(beta)?\/files$/.test(url.pathname)) {
        wlog.starts++;
        return route.fulfill({ status: 200, headers: { ...cors, "x-goog-upload-url": `${G}/upload-session/web-smoke`, "x-goog-upload-status": "active" }, body: "{}" });
      }
      if (req.method() === "POST" && url.pathname === "/upload-session/web-smoke") {
        const finalize = (req.headers()["x-goog-upload-command"] ?? "").includes("finalize");
        if (finalize) wlog.finalizes++;
        return route.fulfill({
          status: 200,
          headers: { ...cors, "x-goog-upload-status": finalize ? "final" : "active" },
          body: JSON.stringify(finalize ? { file: { ...fakeFile, state: "PROCESSING" } } : {}),
        });
      }
      if (req.method() === "GET" && /^\/v1(beta)?\/files\/web-smoke$/.test(url.pathname)) {
        wlog.gets++;
        return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ ...fakeFile, state: "ACTIVE", expirationTime: new Date(Date.now() + 48 * 3_600_000).toISOString() }) });
      }
      // 스트리밍이 아닌 생성: 연결 테스트 · 구간 다시 연습 · 지도안 피드백 (요청 내용으로 구분)
      if (req.method() === "POST" && url.pathname.endsWith(":generateContent")) {
        const payload = JSON.parse(req.postData() ?? "{}");
        const parts = (payload.contents ?? []).flatMap((c) => c.parts ?? []);
        const userText = parts.map((x) => x.text ?? "").join("\n");
        const system = JSON.stringify(payload.systemInstruction ?? "");
        const kind = userText.includes("[연결 점검]") ? "check" : system.includes("기록자") ? "perception" : system.includes("구간 다시 연습") ? "practice" : system.includes("교수·학습과정안 작성' 코치") ? "lessonPlan" : "other";
        wlog.generates.push({ kind, pathname: url.pathname, parts, userText, system });
        if (badKey) return route.fulfill({ status: 400, headers: cors, body: JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }) });
        const out = kind === "check" ? "OK" : kind === "perception" ? JSON.stringify(perception) : kind === "practice" ? JSON.stringify(practiceOut) : kind === "lessonPlan" ? JSON.stringify(SAMPLE_LESSON_PLAN_RESULT) : null;
        if (out === null) return route.fulfill({ status: 404, headers: cors, body: JSON.stringify({ error: { code: 404, message: `web-smoke: unexpected generateContent (${url.pathname})`, status: "NOT_FOUND" } }) });
        return route.fulfill({
          status: 200,
          headers: cors,
          body: JSON.stringify({
            candidates: [{ content: { role: "model", parts: [{ text: out }] }, finishReason: "STOP", index: 0 }],
            usageMetadata: { promptTokenCount: 9000, candidatesTokenCount: 400, totalTokenCount: 9400 },
          }),
        });
      }
      // 스트리밍 채점 (SSE): 샘플 리포트를 여러 조각으로
      if (req.method() === "POST" && url.pathname.endsWith(":streamGenerateContent")) {
        wlog.streams.push(url.pathname);
        const text = JSON.stringify(directReport(wlog.streams.length));
        const n = 4;
        const events = [];
        for (let i = 0; i < n; i++) {
          const last = i === n - 1;
          events.push(
            `data: ${JSON.stringify({
              candidates: [{ content: { role: "model", parts: [{ text: text.slice(Math.floor((text.length * i) / n), Math.floor((text.length * (i + 1)) / n)) }] }, index: 0, ...(last ? { finishReason: "STOP" } : {}) }],
              ...(last ? { usageMetadata: { promptTokenCount: 30000, candidatesTokenCount: 4000, totalTokenCount: 34000 } } : {}),
            })}\r\n\r\n`,
          );
        }
        return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: events.join("") });
      }
      return route.fulfill({ status: 404, headers: cors, body: JSON.stringify({ error: { code: 404, message: `web-smoke: no route ${req.method()} ${url.pathname}`, status: "NOT_FOUND" } }) });
    });
    const wpage = await wctx.newPage();
    const werrors = [];
    wpage.on("pageerror", (e) => werrors.push(String(e)));
    await wpage.goto(`${base}/`);
    await wpage.waitForURL("**/setup", { timeout: 30_000 });
    await wpage.getByText("API 키 붙여넣기", { exact: true }).first().click();
    await wpage.getByLabel("키", { exact: true }).fill("AIzaSyFAKEfakeFAKEfake1234567890abcdef");
    await wpage.getByRole("button", { name: "저장", exact: true }).click();

    // ⓪ 연결 테스트: 저장한 Gemini 키로 짧은 요청을 보내 연결 확인 → 키가 틀리면 쉬운 말로 안내
    await wpage.getByRole("button", { name: "연결 테스트" }).click({ timeout: 30_000 });
    await wpage.locator('[role=status]:has-text("Gemini에 연결됐어요")').waitFor({ timeout: 30_000 });
    check(wlog.generates.filter((g) => g.kind === "check").length === 1 && wlog.generates[0].pathname.includes("gemini-4-hydrogen"), "web connection test: one short request with the chosen model, success shown");
    badKey = true;
    await wpage.getByRole("button", { name: "연결 테스트" }).click();
    const wrongKey = wpage.locator('[role=alert]:has-text("Gemini 키가 올바르지 않아요")');
    await wrongKey.waitFor({ timeout: 30_000 });
    check(true, "web connection test: a rejected key is explained in plain words");
    badKey = false;

    await wpage.getByRole("button", { name: "샘플 문제로 바로 연습하기" }).click({ timeout: 30_000 });
    await wpage.waitForURL(`${base}/`);
    const analyzeOnce = async () => {
      await wpage.locator('button:has-text("AI 분석 시작") >> visible=true').click();
      await wpage.waitForURL("**/report");
      try {
        await wpage.getByText("AI 분석 완료").first().waitFor({ timeout: 120_000 });
        await wpage.waitForSelector("text=기록에 저장됨", { timeout: 15_000 });
      } catch (err) {
        // 실패하면 화면에 보이는 안내와 가짜 서버가 받은 요청을 같이 보여 줌 (원인 찾기용)
        const shown = await wpage.locator('[role=alert], [role=status]').allInnerTexts().catch(() => []);
        console.log(`✗ web direct Gemini: analysis did not finish — screen: ${JSON.stringify(shown)} / requests: ${JSON.stringify(wlog)} / page errors: ${JSON.stringify(werrors)}`);
        throw err;
      }
    };

    // ① 점수 안정화 끔: 영상을 올리고(파일 API) 채점 요청은 한 번 — 완료 카드에 '회 채점 평균'이 없음
    await wpage.setInputFiles('input[type=file][accept^="video"]', assets.video);
    await wpage.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
    await analyzeOnce();
    check(wlog.starts === 1 && wlog.finalizes === 1 && wlog.gets >= 1, `web direct Gemini: video uploaded through the file API (start ${wlog.starts} / finalize ${wlog.finalizes} / status checks ${wlog.gets})`);
    check(wlog.streams.length === 1, `web direct Gemini: one grading request without stabilization (${wlog.streams.length})`);
    check(wlog.streams[0]?.includes("gemini-4-hydrogen"), `web direct Gemini: default model used (${wlog.streams[0]})`);
    check((await wpage.getByText(/회 채점 평균/).count()) === 0, "web direct Gemini: completion card shows no 'runs averaged' note");
    check((await wpage.getByText("AI 분석 완료").first().locator("xpath=../..").innerText()).includes("총 "), "web direct Gemini: completion card shows the elapsed time");

    // ② 점수 안정화 켬: 같은 채점을 두 번 보내(동시에) 평균 — 영상은 이미 올려 둔 파일 하나를 두 번 가리킴
    await wpage.getByRole("navigation", { name: "주요 화면" }).getByRole("link", { name: "연습" }).click();
    await wpage.waitForURL(`${base}/`);
    const advancedToggle = wpage.locator('button[aria-controls="advanced-settings"] >> visible=true');
    await advancedToggle.waitFor();
    if ((await advancedToggle.getAttribute("aria-expanded")) !== "true") await advancedToggle.click();
    await wpage.getByRole("switch", { name: /점수 안정화/ }).check();
    await wpage.locator("text=test-40s.mp4 >> visible=true").first().waitFor(); // 방금 올린 영상이 그대로 선택돼 있음
    const streamsBefore = wlog.streams.length;
    varyNth = streamsBefore + 2;
    await analyzeOnce();
    check(wlog.streams.length - streamsBefore === 2, `web direct Gemini: stabilization sends the grading request twice (${wlog.streams.length - streamsBefore})`);
    check((await wpage.getByText(/2회 채점 평균/).count()) > 0, "web direct Gemini: completion card says 2 runs averaged");
    const wrec = (await localRecords(wpage)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
    const wcells = Object.values(wrec.report.scores).flatMap((a) => Object.values(a));
    check(wcells.every((c) => c.runs?.length === 2) && wrec.report.consistency?.runs === 2 && wrec.meta.runs === 2, "web direct Gemini: scores keep both runs; consistency and meta.runs saved");
    const first = wcells[0];
    check(first.runs[0] !== first.runs[1] && first.score === Math.round(((first.runs[0] + first.runs[1]) / 2) * 2) / 2, `web direct Gemini: the differing score is averaged (${JSON.stringify(first.runs)} → ${first.score})`);
    check(wrec.meta.usage && wrec.meta.usage.prompt === 60000, `web direct Gemini: token usage of both runs added up (${wrec.meta.usage?.prompt})`);

    // ③ 구간 다시 연습: 리포트의 장면을 골라 그 부분만 다시 올리면 브라우저가 Gemini에 보내 확인 → 분석 기록에 남김
    try {
      await wpage.getByRole("tab", { name: /구간 피드백/ }).click();
      await wpage.locator('button:has-text("이 장면 다시 연습") >> visible=true').first().click();
      await wpage.waitForURL("**/practice");
      await wpage.getByRole("tab", { name: "파일로 올리기" }).click();
      await wpage.setInputFiles('input[type=file][accept^="video"]', assets.video);
      await wpage.locator('video[aria-label="이번 연습 영상"]').waitFor();
      const startsBefore = wlog.starts;
      await wpage.locator('button:has-text("AI로 확인하기") >> visible=true').click();
      const result = wpage.locator('section[aria-label="확인 결과"]');
      await result.waitFor({ timeout: 120_000 });
      await result.locator("text=이 결과를 분석 기록에 남겼어요.").waitFor({ timeout: 15_000 });
      const shown = await result.innerText();
      const pr = wlog.generates.filter((g) => g.kind === "practice");
      check(shown.includes("일부 개선") && shown.includes("기다림은 좋아졌지만") && shown.includes("다음 시도에서 할 한 가지"), "web practice: verdict, summary and next-try tip shown");
      check(wlog.starts - startsBefore === 1 && pr.length === 1, `web practice: the new clip was uploaded once, one check request (${wlog.starts - startsBefore} upload / ${pr.length} request)`);
      check(pr[0]?.pathname.includes("gemini-4-hydrogen") && pr[0].parts.some((x) => x.fileData?.fileUri?.includes("web-smoke")), "web practice: Hydrogen, with the uploaded clip attached");
      check(pr[0]?.userText.includes("[지난 피드백]") && pr[0].userText.includes("[개선 방법]"), "web practice: the scene's earlier feedback is in the request");
      const prec = (await localRecords(wpage)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
      check(prec.practice?.length === 1 && prec.practice[0].verdict === "partly" && prec.practice[0].score === 3, "web practice: the attempt is stored on the analysis record");
    } catch (err) {
      const shown = await wpage.locator("[role=alert], [role=status]").allInnerTexts().catch(() => []);
      console.log(`✗ web practice: did not finish — screen: ${JSON.stringify(shown)} / url: ${wpage.url()} / requests: ${JSON.stringify({ ...wlog, generates: wlog.generates.map((g) => g.kind) })} / page errors: ${JSON.stringify(werrors)}`);
      throw err;
    }

    // ④ 지도안 AI 피드백: 쓴 글만 Gemini에 보냄(영상·사진 없음) → 점검표 결과
    try {
      await wpage.goto(`${base}/lesson-plan`);
      await wpage.locator('button:has-text("예시로 채우기") >> visible=true').click();
      const lpBefore = wlog.generates.filter((g) => g.kind === "lessonPlan").length;
      await wpage.locator('button:has-text("AI 피드백 받기") >> visible=true').click();
      const lp = wpage.locator('[data-testid="lesson-plan-result"]');
      await lp.waitFor({ timeout: 60_000 });
      const lpText = await lp.innerText();
      const lpCalls = wlog.generates.filter((g) => g.kind === "lessonPlan");
      check(["총평", "이렇게 고쳐 쓰세요", "연습용 점검표 점수", "실제 채점이 아닙니다"].every((w) => lpText.includes(w)), "web lesson plan: feedback shown (summary, rewrite tips, practice-only score)");
      check(lpCalls.length - lpBefore === 1 && lpCalls[0].pathname.includes("gemini-4-hydrogen"), `web lesson plan: one request with Hydrogen (${lpCalls.length - lpBefore})`);
      check(lpCalls[0].parts.length > 0 && lpCalls[0].parts.every((x) => typeof x.text === "string" && !x.fileData && !x.inlineData), "web lesson plan: only text is sent (no video or photos)");
      check(lpCalls[0].userText.includes("그림 카드(AAC)"), "web lesson plan: the written plan is in the request");
    } catch (err) {
      const shown = await wpage.locator("[role=alert], [role=status]").allInnerTexts().catch(() => []);
      console.log(`✗ web lesson plan: did not finish — screen: ${JSON.stringify(shown)} / requests: ${JSON.stringify(wlog.generates.map((g) => g.kind))} / page errors: ${JSON.stringify(werrors)}`);
      throw err;
    }

    // ⑤ 채점만 다른 회사에 맡기기(OpenAI·Claude·Grok 키): 영상 인식은 Gemini 한 번, 채점 요청은 그 회사로 브라우저에서 바로 — 영상은 채점 쪽에 가지 않음
    const providerKeys = {
      openai: { label: "OpenAI", key: "sk-FAKEopenaiFAKE1234567890", model: "gpt-fake-1", host: "https://api.openai.com", path: "/v1/responses" },
      anthropic: { label: "Claude", key: "sk-ant-FAKEclaudeFAKE1234567890", model: "claude-fake-1", host: "https://api.anthropic.com", path: "/v1/messages" },
      xai: { label: "Grok", key: "xai-FAKEgrokFAKE1234567890", model: "grok-fake-1", host: "https://api.x.ai", path: "/v1/responses" },
    };
    let claudeBusyLeft = 0; // 1이면 Claude의 첫 요청을 '과부하(529)'로 거절
    let modelsReply = "ok"; // 연결 테스트(모델 목록 조회)의 가짜 답: ok · badKey(401) · blocked(브라우저 보안 제한처럼 연결 자체가 막힘)
    const judged = JSON.stringify(sample);
    const sse = (events) => events.map(([name, data]) => `${name ? `event: ${name}\n` : ""}data: ${JSON.stringify(data)}\n\n`).join("");
    const chunksOf = (text, n = 4) => Array.from({ length: n }, (_, i) => text.slice(Math.floor((text.length * i) / n), Math.floor((text.length * (i + 1)) / n)));
    for (const host of new Set(Object.values(providerKeys).map((x) => x.host))) {
      await wctx.route(`${host}/**`, async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
        if (req.method() === "OPTIONS") {
          return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Access-Control-Allow-Headers": "authorization, content-type, accept, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access" } });
        }
        if (req.method() === "GET" && url.pathname === "/v1/models") {
          wlog.tests.push({ host: url.origin, path: url.pathname, headers: req.headers() });
          if (modelsReply === "blocked") return route.abort("failed");
          if (modelsReply === "badKey") return route.fulfill({ status: 401, headers: cors, body: JSON.stringify({ error: { message: "invalid api key" } }) });
          return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: [] }) });
        }
        const body = JSON.parse(req.postData() ?? "{}");
        wlog.providers.push({ host: url.origin, path: url.pathname, headers: req.headers(), body });
        if (req.method() === "POST" && url.pathname === "/v1/responses") {
          const events = chunksOf(judged).map((delta) => ["response.output_text.delta", { type: "response.output_text.delta", delta }]);
          events.push(["response.completed", { type: "response.completed", response: { usage: { input_tokens: 20000, output_tokens: 9000, output_tokens_details: { reasoning_tokens: 3000 } } } }]);
          return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: sse(events) });
        }
        if (req.method() === "POST" && url.pathname === "/v1/messages") {
          if (claudeBusyLeft > 0) {
            claudeBusyLeft--;
            return route.fulfill({ status: 529, headers: cors, body: JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }) });
          }
          const events = [["message_start", { type: "message_start", message: { usage: { input_tokens: 18000 } } }]];
          for (const text of chunksOf(judged)) events.push(["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }]);
          events.push(["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 8000 } }], ["message_stop", { type: "message_stop" }]);
          return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: sse(events) });
        }
        return route.fulfill({ status: 404, headers: cors, body: JSON.stringify({ error: { message: `web-smoke: no route ${req.method()} ${url.pathname}` } }) });
      });
    }
    for (const [id, cfg] of Object.entries(providerKeys)) {
      // 키·모델 이름을 저장하고 '샘플 문제로 바로 연습하기'로 그 엔진을 골라 시작
      await wpage.goto(`${base}/setup`);
      await wpage.getByText("API 키 붙여넣기", { exact: true }).first().click();
      await wpage.getByRole("radio", { name: cfg.label, exact: true }).click();
      await wpage.getByLabel("키", { exact: true }).fill(cfg.key);
      await wpage.getByLabel("모델 이름").fill(cfg.model);
      await wpage.getByRole("button", { name: "저장", exact: true }).click();

      // 연결 테스트: 그 회사의 모델 목록을 키와 함께 브라우저에서 바로 조회 → 성공 안내
      const tlabel = `web ${cfg.label} connection test`;
      const testsBefore = wlog.tests.length;
      await wpage.getByRole("button", { name: "연결 테스트" }).click({ timeout: 30_000 });
      await wpage.locator(`[role=status]:has-text("${cfg.label}에 연결됐어요")`).waitFor({ timeout: 30_000 });
      const tmine = wlog.tests.slice(testsBefore);
      const th = tmine[0]?.headers ?? {};
      check(tmine.length === 1 && tmine[0].host === cfg.host, `${tlabel}: one model-list request straight to ${cfg.host}, success shown`);
      check(id === "anthropic" ? th["x-api-key"] === cfg.key && th["anthropic-dangerous-direct-browser-access"] === "true" && Boolean(th["anthropic-version"]) : th.authorization === `Bearer ${cfg.key}`, `${tlabel}: the key goes only in this company's request header`);
      if (id === "openai") {
        // 브라우저 보안 제한 등으로 연결 자체가 막히면, 분석할 때 다시 확인된다는 쉬운 안내
        modelsReply = "blocked";
        await wpage.getByRole("button", { name: "연결 테스트" }).click();
        await wpage.locator('[role=alert]:has-text("브라우저에서 바로 연결할 수 없었어요")').waitFor({ timeout: 30_000 });
        check(true, `${tlabel}: a blocked browser connection is explained in plain words`);
        modelsReply = "ok";
      }
      if (id === "xai") {
        modelsReply = "badKey";
        await wpage.getByRole("button", { name: "연결 테스트" }).click();
        await wpage.locator('[role=alert]:has-text("Grok 키가 올바르지 않아요")').waitFor({ timeout: 30_000 });
        check(true, `${tlabel}: a rejected key is explained in plain words`);
        modelsReply = "ok";
      }

      await wpage.getByRole("button", { name: "샘플 문제로 바로 연습하기" }).click({ timeout: 30_000 });
      await wpage.waitForURL(`${base}/`);
      await wpage.setInputFiles('input[type=file][accept^="video"]', assets.video);
      await wpage.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
      if (id === "anthropic") claudeBusyLeft = 1;
      const label = `web ${cfg.label} judge`;
      // 지난 기록이 쌓인 뒤의 입력 화면: '지난 연습과 비교' 칸의 긴 기록 이름이 화면 폭을 밀어내지 않음
      const homeOverflow = await wpage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      check(homeOverflow <= 1, `${label}: input screen with past records does not scroll sideways (${homeOverflow}px)`);
      const before = { providers: wlog.providers.length, perceive: wlog.generates.filter((g) => g.kind === "perception").length, streams: wlog.streams.length };
      await analyzeOnce();
      const mine = wlog.providers.slice(before.providers);
      const judgeCalls = mine.filter((c) => c.host === cfg.host && c.path === cfg.path);
      check(wlog.generates.filter((g) => g.kind === "perception").length - before.perceive === 1 && wlog.streams.length === before.streams, `${label}: video read once by Gemini, not graded by Gemini directly`);
      check(judgeCalls.length === (id === "anthropic" ? 2 : 1) && mine.length === judgeCalls.length, `${label}: grading went straight to ${cfg.host}${id === "anthropic" ? " (busy once → retried automatically)" : ""} (${judgeCalls.length} request(s))`);
      const last = judgeCalls.at(-1);
      const text = id === "anthropic" ? last.body.messages?.[0]?.content?.at(-1)?.text : last.body.input?.[0]?.content?.[0]?.text;
      check(last.body.model === cfg.model && String(text).includes("[발화 기록]") && !JSON.stringify(last.body).includes("files/web-smoke"), `${label}: the typed model name and the transcript are sent, the uploaded video is not`);
      check(id === "anthropic" ? last.headers["x-api-key"] === cfg.key && last.headers["anthropic-dangerous-direct-browser-access"] === "true" && Boolean(last.headers["anthropic-version"]) : last.headers.authorization === `Bearer ${cfg.key}`, `${label}: the key goes only in this company's request header`);
      const card = await wpage.getByText("AI 분석 완료").first().locator("xpath=../..").innerText();
      // 카드는 모델 이름을 보기 좋게 바꿔 보여 줌 (gpt-fake-1 → Gpt Fake 1)
      const shownModel = cfg.model.split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
      check(card.includes("2단계(영상 인식") && card.includes(shownModel), `${label}: completion card shows two-stage with the model name (${shownModel})`);
      const jrec = (await localRecords(wpage)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
      check(jrec.meta.engine === id && jrec.meta.model === cfg.model && jrec.meta.perception?.by === "gemini" && jrec.report.transcript?.length > 0, `${label}: record saved with engine ${id} and the Gemini-read transcript`);
    }
    check(werrors.length === 0, `web direct Gemini: no page errors ${JSON.stringify(werrors)}`);
    await wctx.close();
  }
} finally {
  await browser.close();
  app.kill();
}
console.log(failed ? "실패" : "모두 통과");
process.exit(failed ? 1 : 0);
