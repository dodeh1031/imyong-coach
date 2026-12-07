// 백업 알림: 기록이 쌓였는데 백업도 폴더 동기화도 안 했을 때만 알려 주고, '나중에'·'지금 백업'으로 조용해짐
import { importHistory } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "백업 알림";

export default async function run(t) {
  t.step("1. 알림 조건(순수 함수): 7일 · 30일 · 새 기록 · 동기화 · 나중에");
  {
    const { backupReminder } = await importApp("src/lib/backupReminder.ts");
    const DAY = 86400000;
    const now = Date.parse("2026-12-31T00:00:00.000Z");
    const ago = (d) => new Date(now - d * DAY).toISOString();
    const base = { folderConnected: false, lastBackup: "", snoozeUntil: "", now };
    const r = (days) => ({ createdAt: ago(days) });
    t.ok(backupReminder({ ...base, records: [] }) === null, "no records → no reminder");
    t.ok(backupReminder({ ...base, records: [r(3)] }) === null, "first record only 3 days old → wait");
    t.ok(backupReminder({ ...base, records: [r(3), r(8)] })?.kind === "never", "oldest record 8 days, never backed up → remind");
    t.ok(backupReminder({ ...base, records: [r(8)], folderConnected: true }) === null, "folder sync connected → no reminder");
    t.ok(backupReminder({ ...base, records: [r(8)], snoozeUntil: new Date(now + DAY).toISOString() }) === null, "snoozed → quiet");
    t.ok(backupReminder({ ...base, records: [r(8)], snoozeUntil: ago(1) })?.kind === "never", "snooze over → remind again");
    t.ok(backupReminder({ ...base, records: [r(40)], lastBackup: ago(10) }) === null, "backed up 10 days ago → fine");
    t.ok(backupReminder({ ...base, records: [r(50)], lastBackup: ago(40) }) === null, "backed up 40 days ago but nothing new since → quiet");
    const stale = backupReminder({ ...base, records: [r(50), r(5)], lastBackup: ago(40) });
    t.ok(stale?.kind === "stale" && stale.days === 40, "backed up 40 days ago and new records since → remind (40 days)");
  }

  t.step("2. 화면: 기록을 불러오면 알림 → 나중에 → 새로고침해도 조용 → 지금 백업하면 사라짐");
  const { page, errors, visible } = await t.open({ contextOptions: { acceptDownloads: true } });
  await page.goto(`${t.base}/history`);
  t.ok((await visible('section[aria-label="백업 안내"]').count()) === 0, "no records → no reminder");
  await importHistory(page, t.assets.oldBackup);
  await page.waitForSelector("text=새 기록 3개를 불러왔어요");
  const box = visible('section[aria-label="백업 안내"]');
  await box.waitFor();
  t.ok((await box.innerText()).includes("아직 백업한 적이 없어요"), "reminder: never backed up");

  await box.locator('button:has-text("나중에")').click();
  t.ok((await visible('section[aria-label="백업 안내"]').count()) === 0, "나중에 hides it");
  await page.reload();
  await visible('button:has-text("전체 백업")').waitFor();
  t.ok((await visible('section[aria-label="백업 안내"]').count()) === 0, "still quiet after reload (snoozed)");

  await page.evaluate(() => localStorage.removeItem("imyong-coach:backup-snooze"));
  await page.reload();
  await box.waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), box.locator('button:has-text("지금 백업")').click()]);
  t.ok(/^imyong-history-.*\.json$/.test(download.suggestedFilename()), `backup file saved: ${download.suggestedFilename()}`);
  await page.waitForFunction(() => document.querySelectorAll('section[aria-label="백업 안내"]').length === 0);
  t.ok((await visible('section[aria-label="백업 안내"]').count()) === 0, "backup done → reminder gone");
  t.ok(Boolean(await page.evaluate(() => localStorage.getItem("imyong-coach:last-backup"))), "last backup time remembered");

  t.step("3. 위쪽 '전체 백업' 버튼으로 해도 마지막 백업 시각이 기억됨");
  await page.evaluate(() => localStorage.removeItem("imyong-coach:last-backup"));
  await page.reload();
  await box.waitFor();
  const [d2] = await Promise.all([page.waitForEvent("download"), visible('button:has-text("전체 백업")').first().click()]);
  t.ok(Boolean(d2.suggestedFilename()), "header 전체 백업 downloads");
  await page.waitForFunction(() => document.querySelectorAll('section[aria-label="백업 안내"]').length === 0);
  t.ok((await visible('section[aria-label="백업 안내"]').count()) === 0, "reminder gone after header backup");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
