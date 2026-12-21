// 여러 테스트에서 쓰는 앱 조작 도우미

/** 입력 화면에서 영상 파일 고르기 */
export async function selectVideo(page, file) {
  await page.setInputFiles('input[type=file][accept^="video"]', file);
  // 같은 이름이 '지난 연습과 비교' 목록(숨은 option)에도 있을 수 있어 보이는 것만
  await page.locator(`text=${file.split("/").pop()} >> visible=true`).first().waitFor();
}

/** 'AI 분석 시작' → 리포트 화면에서 완료까지 기다리기 */
export async function analyze(page, { waitSaved = false, timeout = 180000 } = {}) {
  await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout });
  if (waitSaved) await page.waitForSelector("text=기록에 저장됨", { timeout: 15000 });
}

/** 인쇄용 화면을 잠깐 그려 글자만 가져오기 */
export function printText(page) {
  return page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"));
    const text = document.querySelector(".print-root")?.textContent ?? "";
    window.dispatchEvent(new Event("afterprint"));
    return text;
  });
}

/** 브라우저(IndexedDB)에 저장된 분석 기록 */
export function localRecords(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("imyong-coach");
        req.onsuccess = () => {
          const get = req.result.transaction("records").objectStore("records").getAll();
          get.onsuccess = () => {
            req.result.close();
            resolve(get.result);
          };
          get.onerror = reject;
        };
        req.onerror = reject;
      }),
  );
}

/** 기록 백업 파일 형식으로 감싸기 */
export const historyFile = (records) => ({ app: "imyong-coach", kind: "history", version: 1, exportedAt: new Date().toISOString(), records });

/** 기록 화면의 '기록 불러오기'로 파일 넣기 */
export async function importHistory(page, file) {
  await page.setInputFiles('input[type=file][accept="application/json,.json"]', file);
}

/** 입력 화면 1단계의 '고급 설정' 펼치기 (이미 펼쳐져 있으면 그대로) */
export async function openAdvanced(page) {
  const button = page.locator('button[aria-controls="advanced-settings"] >> visible=true');
  const panel = page.locator("#advanced-settings >> visible=true");
  await button.waitFor();
  // 새로고침 직후에는 화면이 살아나기 전이라 '접힘'으로 보이다가, 기억해 둔 펼침 상태가 반영되는 순간 열립니다.
  // 그 틈에 누르면 열려 있던 것을 도로 접으므로, 펼쳐질 때까지 상태를 다시 보고 누릅니다(컴퓨터가 바쁠수록 틈이 넓어짐).
  for (let i = 0; i < 6; i++) {
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
    if (await panel.waitFor({ timeout: 2500 }).then(() => true, () => false)) return;
  }
  await panel.waitFor();
}

/** 고르기 카드(Astryx SelectableCard) 누르기 — 라디오는 카드 안에 숨어 있어서 그 카드를 누름. name: 문자열(포함) 또는 정규식 */
export async function chooseCard(page, name) {
  await page.getByRole("radio", { name }).filter({ visible: true }).first().locator("..").click();
}

/** 고르기 묶음(radiogroup 이름)에서 지금 골라져 있는 값 */
export function chosenValue(page, group) {
  return page.getByRole("radiogroup", { name: group }).getByRole("radio", { checked: true }).getAttribute("value");
}

/** 고르기 칸(Astryx Selector: 누르면 목록이 열려요). name은 칸 이름 그대로(정확히). 지금 골라진 항목의 글자는 innerText */
export const selector = (page, name) => page.getByRole("combobox", { name, exact: true });

/** 고르기 칸을 열어 항목 이름(정확히)으로 고르기 */
export async function pickOption(page, name, label) {
  await selector(page, name).click();
  await page.getByRole("option", { name: label, exact: true }).click();
}

/** 실전 모드 '문제' 칸 */
export const problemPicker = (page) => selector(page, "문제");

/** 실전 모드 '문제' 칸에서 이름으로 고르기 */
export const pickProblem = (page, label) => pickOption(page, "문제", label);
