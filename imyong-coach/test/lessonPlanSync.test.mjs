// 지도안 연습 기록의 컴퓨터 간 맞추기: 합치기 규칙 · 파일 형식 · 저장소(지우기·되살리기) · 폴더 동기화(두 컴퓨터 흉내)
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { planAttemptMerge, pruneAttemptTombstones, attemptSignature, MAX_ATTEMPTS } = await importApp("src/lib/lessonPlan/merge.ts");
const { buildAttemptsFile, parseAttemptsFile, parseAttempts, LESSON_PLANS_FILE_NAME } = await importApp("src/lib/lessonPlan/files.ts");
const store = await importApp("src/lib/lessonPlan/store.ts");
const { syncLessonPlansInFolder } = await importApp("src/lib/lessonPlan/folderSync.ts");
const { lessonPlanAttemptSchema } = await importApp("src/lib/lessonPlan/types.ts");
const sample = await importApp("src/lib/mock/sampleLessonPlan.ts");

const attempt = (i, extra = {}) => ({
  id: `a${i}`,
  createdAt: new Date(2026, 11, 1, 9, i).toISOString(),
  promptText: "문제",
  planText: "과정안 ".repeat(20),
  spentSec: 1800,
  result: sample.SAMPLE_LESSON_PLAN_RESULT,
  model: "gemini-4-hydrogen",
  mock: false,
  ...extra,
});
const ids = (list) => list.map((a) => a.id);
const tomb = (id, i) => ({ id, deletedAt: new Date(2026, 11, 2, 9, i).toISOString() });

/* ───────────── 합치기 (순수 함수) ───────────── */

test("합치기: 없는 기록은 들어오고, 같은 기록은 그대로, 최근 순", () => {
  const plan = planAttemptMerge([attempt(1), attempt(3)], [attempt(2), attempt(3)]);
  assert.deepEqual(ids(plan.merged), ["a3", "a2", "a1"]);
  assert.deepEqual([plan.added, plan.updated, plan.removed], [1, 0, 0]);
  assert.deepEqual(planAttemptMerge([], []), { merged: [], added: 0, updated: 0, removed: 0 });
});

test("합치기: 지운 표시가 이기고, 표시가 더 오래됐거나(되살림 updatedAt이 더 최근) 없는 기록은 남음", () => {
  // 다른 컴퓨터에서 a1을 지움 → 이 컴퓨터에서도 지움
  let plan = planAttemptMerge([attempt(1), attempt(2)], [], [tomb("a1", 0)]);
  assert.deepEqual(ids(plan.merged), ["a2"]);
  assert.equal(plan.removed, 1);
  // 들어올 기록이 이미 지운 것이면 들이지 않음 (지운 게 되살아나지 않음)
  plan = planAttemptMerge([], [attempt(1)], [tomb("a1", 0)]);
  assert.deepEqual(plan.merged, []);
  assert.deepEqual([plan.added, plan.removed], [0, 0], "이 컴퓨터에 없던 기록이라 '지운 기록'으로 세지 않음");
  // 지운 뒤에 되살린(updatedAt이 더 최근) 사본은 살아남음
  const revived = attempt(1, { updatedAt: new Date(2026, 11, 3).toISOString() });
  plan = planAttemptMerge([], [revived], [tomb("a1", 0)]);
  assert.deepEqual(ids(plan.merged), ["a1"]);
  assert.equal(plan.added, 1);
  // 같은 id는 더 최근 사본으로 바뀜
  plan = planAttemptMerge([attempt(1)], [revived]);
  assert.equal(plan.updated, 1);
  assert.equal(plan.merged[0].updatedAt, revived.updatedAt);
  // 지운 표시 정리: 되살아난 기록의 표시만 지움
  assert.deepEqual(pruneAttemptTombstones([revived, attempt(2)], [tomb("a1", 0), tomb("a2", 5), tomb("a9", 1)]).map((t) => t.id), ["a2", "a9"]);
});

test("합치기: 최근 20개만 남기고, 두 컴퓨터가 같은 결과로 맞춰짐", () => {
  const A = Array.from({ length: 15 }, (_, i) => attempt(i * 2)); // 짝수 분
  const B = Array.from({ length: 15 }, (_, i) => attempt(i * 2 + 1)); // 홀수 분
  const onA = planAttemptMerge(A, B).merged;
  const onB = planAttemptMerge(B, A).merged;
  assert.equal(onA.length, MAX_ATTEMPTS);
  assert.deepEqual(ids(onA), ids(onB), "어느 쪽에서 합쳐도 같은 20개");
  assert.equal(onA[0].id, "a29", "가장 최근이 맨 위");
  // 다시 합쳐도 변하지 않음
  assert.equal(attemptSignature(planAttemptMerge(onA, onB).merged, []), attemptSignature(onA, []));
});

/* ───────────── 파일 형식 ───────────── */

test("파일: 내보냈다가 다시 읽으면 같고, 틀린 항목은 건너뛰고, 다른 형식은 거부", () => {
  const text = buildAttemptsFile([attempt(1), attempt(2)], [tomb("a9", 1)]);
  const back = parseAttemptsFile(text);
  assert.deepEqual(ids(back.attempts), ["a1", "a2"]);
  assert.deepEqual(back.deleted.map((t) => t.id), ["a9"]);
  assert.ok(lessonPlanAttemptSchema.safeParse(back.attempts[0]).success);
  const dirty = JSON.parse(text);
  dirty.attempts.push({ id: "bad" }, 5);
  dirty.deleted.push({ nope: 1 });
  const cleaned = parseAttemptsFile(JSON.stringify(dirty));
  assert.deepEqual([cleaned.attempts.length, cleaned.deleted.length], [2, 1]);
  assert.throws(() => parseAttemptsFile(JSON.stringify({ app: "imyong-coach", kind: "history", records: [] })));
  assert.throws(() => parseAttemptsFile("{깨짐"));
  assert.deepEqual(parseAttempts("아님"), []);
  assert.equal(LESSON_PLANS_FILE_NAME, "imyong-lessonplans.json");
  assert.ok(!/^imyong-history.*\.json$/i.test(LESSON_PLANS_FILE_NAME), "분석 기록 파일 읽기에 섞이지 않음");
});

/* ───────────── 컴퓨터 하나의 저장소 ───────────── */

function computer() {
  const m = new Map();
  return {
    m,
    use() {
      globalThis.localStorage = {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => void m.set(k, String(v)),
        removeItem: (k) => void m.delete(k),
      };
    },
  };
}
const rev = () => store.useLessonPlanRevision.getState();

test("저장소: 저장·지우기는 동기화 신호를 올리고, 동기화로 받은 변경은 올리지 않음", () => {
  computer().use();
  const before = rev();
  store.addAttempt(attempt(1));
  assert.equal(rev().localRevision, before.localRevision + 1);
  store.removeAttempt("a1");
  assert.equal(rev().localRevision, before.localRevision + 2);
  assert.deepEqual(store.lessonPlanTombstones.load().map((t) => t.id), ["a1"], "지운 표시가 남음");
  const mid = rev();
  store.applySyncedAttempts([attempt(2)]);
  assert.equal(rev().localRevision, mid.localRevision, "동기화 반영은 다시 동기화를 부르지 않음");
  assert.equal(rev().revision, mid.revision + 1, "화면 목록 새로 읽기용 신호는 올림");
});

test("저장소: 백업에서 불러오기 — 새 기록은 들어오고, 지웠던 기록은 되살아나 동기화에서도 유지", () => {
  computer().use();
  store.addAttempt(attempt(1));
  store.removeAttempt("a1");
  assert.deepEqual(store.importAttempts([attempt(1), attempt(2)]), { added: 2, updated: 0 });
  const list = store.loadAttempts();
  assert.deepEqual(ids(list), ["a2", "a1"]);
  assert.ok(list.find((a) => a.id === "a1").updatedAt, "되살린 기록은 '방금 되살림' 시각이 붙음");
  assert.deepEqual(store.lessonPlanTombstones.load(), [], "지운 표시는 없어짐");
  // 같은 파일을 또 불러와도 변화 없음
  assert.deepEqual(store.importAttempts([attempt(1), attempt(2)]), { added: 0, updated: 0 });
});

/* ───────────── 폴더 동기화 (학교·집 두 컴퓨터 흉내) ───────────── */

/** 폴더 하나를 메모리로 흉내 (File System Access API 중 쓰는 부분만) */
function fakeFolder() {
  const files = new Map();
  return {
    files,
    async getFileHandle(name, opts = {}) {
      if (!files.has(name) && !opts.create) throw new DOMException("없음", "NotFoundError");
      if (!files.has(name)) files.set(name, "");
      return {
        async getFile() {
          return { text: async () => files.get(name) };
        },
        async createWritable() {
          return {
            async write(blob) {
              files.set(name, await blob.text());
            },
            async close() {},
          };
        },
      };
    },
  };
}
const fail = (msg) => new Error(msg);

test("폴더 동기화: 학교 → 집으로 옮겨지고, 집에서 지우면 학교에서도 지워지고, 지운 것은 되살아나지 않음", async () => {
  const folder = fakeFolder();
  const school = computer();
  const home = computer();

  // 둘 다 비어 있으면 빈 파일을 만들지 않음
  school.use();
  assert.deepEqual(await syncLessonPlansInFolder(folder, fail), { added: 0, updated: 0, removed: 0, wrote: false });
  assert.equal(folder.files.size, 0);

  // 학교에서 연습 2개 → 폴더에 저장
  store.addAttempt(attempt(1));
  store.addAttempt(attempt(2));
  let r = await syncLessonPlansInFolder(folder, fail);
  assert.equal(r.wrote, true);
  assert.deepEqual(ids(parseAttemptsFile(folder.files.get(LESSON_PLANS_FILE_NAME)).attempts).sort(), ["a1", "a2"]);
  assert.equal((await syncLessonPlansInFolder(folder, fail)).wrote, false, "바뀐 게 없으면 다시 쓰지 않음");

  // 집: 처음 연결 → 학교의 2개를 받음. 집에서도 연습 하나 더
  home.use();
  r = await syncLessonPlansInFolder(folder, fail);
  assert.deepEqual([r.added, r.wrote], [2, false]);
  assert.deepEqual(ids(store.loadAttempts()), ["a2", "a1"]);
  store.addAttempt(attempt(3));
  await syncLessonPlansInFolder(folder, fail);

  // 학교: 집에서 한 연습을 받음 → a1을 지움
  school.use();
  r = await syncLessonPlansInFolder(folder, fail);
  assert.equal(r.added, 1);
  store.removeAttempt("a1");
  r = await syncLessonPlansInFolder(folder, fail);
  assert.equal(r.wrote, true);
  assert.ok(parseAttemptsFile(folder.files.get(LESSON_PLANS_FILE_NAME)).deleted.some((t) => t.id === "a1"), "지운 표시가 폴더에 남음");

  // 집: a1이 사라지고, 다시 동기화해도 되살아나지 않음
  home.use();
  r = await syncLessonPlansInFolder(folder, fail);
  assert.equal(r.removed, 1);
  assert.deepEqual(ids(store.loadAttempts()), ["a3", "a2"]);
  await syncLessonPlansInFolder(folder, fail);
  assert.deepEqual(ids(store.loadAttempts()), ["a3", "a2"]);

  // 학교에서 백업으로 a1을 되살리면 집에도 돌아옴
  school.use();
  assert.deepEqual(store.importAttempts([attempt(1)]), { added: 1, updated: 0 });
  await syncLessonPlansInFolder(folder, fail);
  home.use();
  await syncLessonPlansInFolder(folder, fail);
  assert.deepEqual(ids(store.loadAttempts()), ["a3", "a2", "a1"]);
});

test("폴더 동기화: 파일이 깨졌으면 덮어쓰지 않고 안내, 이 컴퓨터 기록은 그대로", async () => {
  const folder = fakeFolder();
  computer().use();
  store.addAttempt(attempt(1));
  folder.files.set(LESSON_PLANS_FILE_NAME, "{드라이브가 받는 중");
  await assert.rejects(syncLessonPlansInFolder(folder, fail), /imyong-lessonplans\.json/);
  assert.equal(folder.files.get(LESSON_PLANS_FILE_NAME), "{드라이브가 받는 중", "깨진 파일을 덮어쓰지 않음");
  assert.deepEqual(ids(store.loadAttempts()), ["a1"]);
});
