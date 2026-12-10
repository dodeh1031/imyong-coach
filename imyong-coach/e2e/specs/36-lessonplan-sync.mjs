// 지도안(인천) 연습 기록의 학교·집 맞추기: 전체 백업에 포함 · 폴더 동기화(받기·지운 것 전달·되살리기)
//   폴더는 브라우저 저장 공간(OPFS)으로 흉내 내고, '컴퓨터를 바꾸기'는 이 브라우저의 저장소를 비우는 것으로 흉내 냅니다.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { historyFile, importHistory } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "지도안 연습 기록 · 전체 백업 · 폴더 동기화";

const ATTEMPTS_KEY = "imyong.lessonPlan.attempts.v1";

export default async function run(t) {
  const { SAMPLE_LESSON_PLAN_RESULT } = await importApp("src/lib/mock/sampleLessonPlan.ts");
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const mkAttempt = (id, min, planText) => ({
    id,
    createdAt: new Date(Date.UTC(2026, 11, 1, 5, min)).toISOString(),
    promptText: "특수학급 국어 인사말 수업의 교수·학습과정안을 쓰시오.",
    planText,
    spentSec: 2400,
    result: SAMPLE_LESSON_PLAN_RESULT,
    model: "gemini-4-hydrogen",
    mock: false,
  });
  const attempts = [mkAttempt("lp-1", 10, "첫 번째 연습 과정안입니다. ".repeat(10)), mkAttempt("lp-2", 20, "두 번째 연습 과정안입니다. ".repeat(10))];
  const record = {
    id: "lp-sync-record",
    version: 1,
    createdAt: new Date(Date.UTC(2026, 11, 1, 6, 0)).toISOString(),
    mode: "demo",
    title: "분석 기록 1",
    promptText: "테스트",
    durationSec: 600,
    report: SAMPLE_REPORTS.demo,
    meta: null,
    hasVideo: false,
  };
  const recordFile = t.tmp("lp-sync-record.json");
  fs.writeFileSync(recordFile, JSON.stringify(historyFile([record])));

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-e2e-lpsync-"));
  const ctx = t.track(await t.chromium.launchPersistentContext(profile, { viewport: { width: 1440, height: 900 }, acceptDownloads: true }));
  await ctx.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
  });
  const { page, errors, visible } = t.wrap(ctx.pages()[0] || (await ctx.newPage()));
  const BASE = t.base127;
  const readDrive = (name) =>
    page.evaluate(async (name) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
      try {
        return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
      } catch {
        return null;
      }
    }, name);
  /** 조건이 맞을 때까지 폴더의 파일을 다시 읽음 (자동 동기화는 바뀐 뒤 잠시 있다가 실행됨) */
  async function driveUntil(name, ok, what) {
    const deadline = Date.now() + 15000;
    let last = null;
    while (Date.now() < deadline) {
      last = await readDrive(name);
      if (last && ok(last)) return last;
      await page.waitForTimeout(300);
    }
    throw new Error(`폴더 파일이 기대한 상태가 되지 않음: ${what} — ${JSON.stringify(last)?.slice(0, 300)}`);
  }
  const clearBrowser = async () => {
    await page.goto(`${BASE}/api/gemini/config`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const n of ["imyong-coach", "imyong-coach-settings", "imyong-coach-problems"])
        await new Promise((r) => {
          const q = indexedDB.deleteDatabase(n);
          q.onsuccess = q.onerror = q.onblocked = r;
        });
    });
  };
  const syncCard = () => page.locator('section:has(h2:text("드라이브 폴더 동기화"))');
  const list = () => page.locator('ul[aria-label="지난 연습 목록"] > li');
  const listedIds = async () => {
    await page.goto(`${BASE}/lesson-plan`);
    await visible("text=지난 연습").first().waitFor();
    return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "[]").map((a) => a.id).sort(), ATTEMPTS_KEY);
  };

  try {
    t.step("1. 학교 PC: 지도안 연습 2개와 분석 기록 1개가 있음");
    await page.goto(`${BASE}/api/gemini/config`);
    await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [ATTEMPTS_KEY, attempts]);
    await page.goto(`${BASE}/history`);
    await importHistory(page, recordFile);
    await visible("text=새 기록 1개").waitFor();
    await page.goto(`${BASE}/lesson-plan`);
    await visible("text=지난 연습").first().waitFor();
    t.ok((await list().count()) === 2, "2 attempts listed");
    t.ok((await visible("text=드라이브 폴더 동기화나 전체 백업으로 옮겨요").count()) >= 1, "page says how to move them to another computer");

    t.step("2. 전체 백업 파일에 지도안 연습 기록이 들어감");
    await page.goto(`${BASE}/history`);
    const [download] = await Promise.all([page.waitForEvent("download"), visible('button:has-text("전체 백업")').click()]);
    const backupPath = t.tmp("lp-full-backup.json");
    await download.saveAs(backupPath);
    const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
    t.ok(backup.records.length === 1 && backup.lessonPlanAttempts?.length === 2, `backup has the record and both attempts (${backup.lessonPlanAttempts?.length})`);
    t.ok(backup.lessonPlanAttempts.every((a) => a.planText.length > 50 && a.result?.scores?.length), "attempts keep the written plan and the feedback");

    t.step("3. 폴더 연결 → imyong-lessonplans.json에 저장");
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=마지막 동기화").waitFor({ timeout: 15000 });
    const file = await driveUntil("imyong-lessonplans.json", (f) => f.attempts?.length === 2, "2 attempts written");
    t.ok(file.kind === "lessonplans" && file.attempts.map((a) => a.id).sort().join() === "lp-1,lp-2", "folder file has both attempts");
    t.ok((await readDrive("imyong-history-sync.json"))?.records?.length === 1, "analysis record file still separate");

    t.step("4. 집 PC 흉내: 저장소를 비우고 같은 폴더 연결 → 지도안 연습 2개를 받음");
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=지도안 연습 2개").waitFor({ timeout: 15000 });
    t.ok((await listedIds()).join() === "lp-1,lp-2", "both attempts arrived");
    t.ok((await list().count()) === 2, "and show in the list");

    t.step("5. 집에서 하나 지움 → 폴더에 지운 표시가 전달됨");
    // 목록은 최근 순 → 첫 줄이 lp-2. 그 줄을 지움
    await list().first().locator('button:has-text("지우기")').click();
    t.ok((await list().count()) === 1, "one left on this computer");
    const afterDelete = await driveUntil("imyong-lessonplans.json", (f) => f.deleted?.some((d) => d.id === "lp-2"), "tombstone for lp-2");
    t.ok(afterDelete.attempts.map((a) => a.id).join() === "lp-1", "folder keeps only lp-1");

    t.step("6. 학교 PC 흉내: 새로 연결하면 지운 것은 돌아오지 않음");
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=지도안 연습 1개").waitFor({ timeout: 15000 });
    t.ok((await listedIds()).join() === "lp-1", "only lp-1 (the deleted one stays deleted)");

    t.step("7. 전체 백업 파일로 불러오면 지웠던 연습이 돌아오고, 폴더에서도 유지됨");
    await page.goto(`${BASE}/history`);
    await importHistory(page, backupPath);
    await visible("text=지도안 연습 1개도 반영했어요").waitFor({ timeout: 15000 });
    t.ok((await listedIds()).join() === "lp-1,lp-2", "the deleted attempt is back");
    const revived = await driveUntil(
      "imyong-lessonplans.json",
      (f) => f.attempts?.length === 2 && !(f.deleted ?? []).some((d) => d.id === "lp-2"),
      "lp-2 back in the folder without its tombstone",
    );
    t.ok(revived.attempts.some((a) => a.id === "lp-2" && a.updatedAt), "revived attempt is stamped as restored");
    // 다시 동기화해도 되살린 것이 사라지지 않음
    await page.goto(`${BASE}/history`);
    await syncCard().locator('button:has-text("지금 동기화")').click();
    await page.waitForTimeout(1500);
    t.ok((await listedIds()).join() === "lp-1,lp-2", "still both after another sync");

    t.step("8. 분석 기록이 없어도 지도안 연습만 있으면 전체 백업을 만들고 불러올 수 있음");
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await visible("text=아직 저장된 기록이 없어요").waitFor();
    t.ok(await visible('button:has-text("전체 백업")').isDisabled(), "backup disabled when there is nothing at all");
    await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [ATTEMPTS_KEY, [attempts[0]]]);
    await page.goto(`${BASE}/history`);
    await visible("text=아직 저장된 기록이 없어요").waitFor();
    const backupButton = visible('button:has-text("전체 백업 (지도안 1)")');
    t.ok(await backupButton.isEnabled(), "backup enabled with only a lesson-plan attempt");
    t.ok((await visible("text=지도안 연습 기록 1개는 위의").count()) >= 1, "empty state says the attempt can be saved with the backup button");
    const [onlyLp] = await Promise.all([page.waitForEvent("download"), backupButton.click()]);
    const onlyPath = t.tmp("lp-only-backup.json");
    await onlyLp.saveAs(onlyPath);
    const onlyBackup = JSON.parse(fs.readFileSync(onlyPath, "utf8"));
    t.ok(onlyBackup.records.length === 0 && onlyBackup.lessonPlanAttempts?.length === 1, "backup holds just the attempt");
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await importHistory(page, onlyPath);
    await visible("text=지도안 연습 1개도 반영했어요").waitFor({ timeout: 15000 });
    t.ok((await listedIds()).join() === "lp-1", "attempt restored from the backup that has no analysis records");

    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
