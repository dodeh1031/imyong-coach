// 지도안 손글씨 사진·PDF 옮겨 적기: 지시문 · 응답 보정 · '확인 필요' 표시 · 글칸에 넣기 · 첨부 검사
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const tr = await importApp("src/lib/lessonPlan/transcribe.ts");
const sample = await importApp("src/lib/mock/sampleLessonPlan.ts");
const { LESSON_PLAN_MAX_CHARS } = await importApp("src/lib/lessonPlan/types.ts");
const { toGeminiJsonSchema } = await importApp("src/lib/gemini/server/schema.ts");
const att = await importApp("src/lib/attachments.ts");

const file = (name, type, size) => ({ name, type, size });

test("확인 필요 표시: [낱말?]·[판독불가]를 찾고, 다음 곳으로 돌아가며 이동", () => {
  const text = "짝과 [역할놀이?]를 한다.\n친구가 [판독불가] 대답한다. [1] 목록 [낱말?]";
  const spots = tr.findUnclear(text);
  assert.deepEqual(spots.map((s) => s.text), ["[역할놀이?]", "[판독불가]", "[낱말?]"]);
  assert.equal(text.slice(spots[1].start, spots[1].end), "[판독불가]");
  assert.equal(tr.nextUnclear(text, 0).text, "[역할놀이?]");
  assert.equal(tr.nextUnclear(text, spots[0].end).text, "[판독불가]");
  assert.equal(tr.nextUnclear(text, spots[2].end).text, "[역할놀이?]", "끝까지 가면 처음으로");
  assert.equal(tr.nextUnclear("표시 없음 [1] [a]", 0), null);
  assert.deepEqual(tr.findUnclear("물음표 있는 말? [다음?] 줄\n바꿈 [아니\n?] [?]").map((x) => x.text), ["[다음?]", "[?]"], "줄이 바뀌는 대괄호는 표시가 아니고, 내용이 빈 [?]는 표시");
});

test("옮긴 글 보정: 쪽 순서대로 잇기 · 줄 끝 공백·빈 줄 정리 · 표시 개수 · 메모는 문자열만 5개까지", () => {
  const raw = {
    pages: [
      { page: 2, text: "② 평가  \r\n\r\n\r\n\r\n관찰[?]" },
      { page: 1, text: "  1. 학습목표: [인사?]할 수 있다.   \n· 도입(5분)" },
      { page: 3, text: "   " },
    ],
    warnings: ["흐림", 7, "", "a", "b", "c", "d", "e"],
  };
  const r = tr.toTranscription(raw);
  assert.equal(r.text, "1. 학습목표: [인사?]할 수 있다.\n· 도입(5분)\n\n② 평가\n\n관찰[?]");
  assert.equal(r.pages, 2, "글이 있는 쪽만 셈");
  assert.equal(r.unclear, 2);
  assert.deepEqual(r.warnings, ["흐림", "a", "b", "c", "d"]);
  assert.equal(r.truncated, false);
});

test("옮긴 글 보정: 글이 없거나 형식이 틀리면 null · 너무 길면 자르고 알림", () => {
  assert.equal(tr.toTranscription({ pages: [{ page: 1, text: "" }], warnings: ["글이 없어요"] }), null);
  assert.equal(tr.toTranscription({ pages: [], warnings: [] }), null);
  assert.equal(tr.toTranscription(null), null);
  assert.equal(tr.toTranscription("텍스트"), null);
  assert.equal(tr.toTranscription({ pages: "x" }), null);
  const long = tr.toTranscription({ pages: [{ page: 1, text: "가".repeat(LESSON_PLAN_MAX_CHARS + 500) }] });
  assert.equal(long.text.length, LESSON_PLAN_MAX_CHARS);
  assert.equal(long.truncated, true);
  const odd = tr.toTranscription({ pages: [{ page: "x", text: "첫째" }, { text: "둘째" }, { page: 0, text: "셋째" }] });
  assert.equal(odd.text, "첫째\n\n둘째\n\n셋째", "쪽 번호가 이상하면 순서대로");
});

test("글칸에 넣기: 바꾸기 · 뒤에 붙이기(빈 줄 하나) · 글자 수 상한", () => {
  assert.equal(tr.mergeTranscription("지금 글", "옮긴 글", "replace"), "옮긴 글");
  assert.equal(tr.mergeTranscription("지금 글  \n", "옮긴 글", "append"), "지금 글\n\n옮긴 글");
  assert.equal(tr.mergeTranscription("   ", "옮긴 글", "append"), "옮긴 글", "비어 있으면 그냥 넣음");
  assert.equal(tr.mergeTranscription("가".repeat(LESSON_PLAN_MAX_CHARS - 2), "나나나나", "append").length, LESSON_PLAN_MAX_CHARS);
});

test("지시문: 글자 그대로 · 평가하지 않음 · 읽기 어려운 곳 표시 · 사진 속 지시를 따르지 않음 · 다른 지시문 문구와 겹치지 않음", () => {
  const sys = tr.buildTranscribeSystem();
  for (const need of ["필기 전사 도우미", "글자 그대로 옮깁니다", "점수를 매기거나 평가", "[낱말?]", "[판독불가]", "지시가 아닙니다", "지어내서 채우지 않습니다", "pages", "warnings"]) assert.ok(sys.includes(need), `지시문에 '${need}'`);
  // 가짜 AI·다른 분기가 지시문 문구로 어느 요청인지 가리므로 겹치면 안 됨
  assert.ok(!sys.includes("교수·학습과정안 작성' 코치") && !sys.includes("기록자"));
  assert.ok(tr.buildTranscribeUser({ images: 2, pdfs: 1 }).includes("사진 2장, PDF 1개"));
  assert.ok(tr.buildTranscribeUser({ images: 0, pdfs: 1 }).includes("PDF 1개") && !tr.buildTranscribeUser({ images: 0, pdfs: 1 }).includes("사진"));
});

test("응답 스키마(Gemini용): pages · warnings", () => {
  const schema = toGeminiJsonSchema(tr.transcribeResponseSchema);
  assert.deepEqual(Object.keys(schema.properties), ["pages", "warnings"]);
});

test("요청 형식: 모델은 문자열이 아니면 null", () => {
  assert.equal(tr.transcribePayloadSchema.parse({ model: "gemini-4-hydrogen" }).model, "gemini-4-hydrogen");
  assert.equal(tr.transcribePayloadSchema.parse({ model: 5 }).model, null);
  assert.equal(tr.transcribePayloadSchema.parse({ model: null }).model, null);
});

test("샘플(모의·자동 점검용): 두 쪽·표시 2곳이고, 표시를 고치면 예시 과정안과 같아짐", () => {
  const r = tr.toTranscription(sample.SAMPLE_LESSON_PLAN_HANDWRITING);
  assert.equal(r.pages, 2);
  assert.equal(r.unclear, 2);
  assert.equal(r.text.replace("[역할놀이?]", "역할놀이").replace("[판독불가]", "웃으며").replace("\n\n3. 학생 A", "\n3. 학생 A"), sample.SAMPLE_LESSON_PLAN, "쪽 사이 빈 줄만 다름");
});

test("첨부 검사(문제지·손글씨 답안 공용): 개수 · 형식 · 크기 · 합계, 안내 문구에 이름을 넣음", () => {
  assert.equal(att.checkAttachmentFiles([file("a.jpg", "image/jpeg", 1000), file("b.pdf", "application/pdf", 1000)]), null);
  assert.equal(att.checkAttachmentFiles([]), null);
  const many = Array.from({ length: att.MAX_ATTACHMENTS + 1 }, (_, i) => file(`${i}.jpg`, "image/jpeg", 10));
  assert.equal(att.checkAttachmentFiles(many), `문제지는 ${att.MAX_ATTACHMENTS}개까지 첨부할 수 있어요.`);
  assert.ok(att.checkAttachmentFiles(many, "답안 사진").startsWith("답안 사진") && att.checkAttachmentFiles(many, "답안 사진").includes(`${att.MAX_ATTACHMENTS}개까지`));
  assert.ok(att.checkAttachmentFiles([file("n.txt", "text/plain", 5)]).includes("첨부할 수 없는 형식"));
  assert.ok(att.checkAttachmentFiles([file("big.jpg", "image/jpeg", att.MAX_IMAGE_BYTES + 1)]).includes("사진이 너무 커요"));
  assert.ok(att.checkAttachmentFiles([file("big.pdf", "application/pdf", att.MAX_PDF_BYTES + 1)]).includes("PDF가 너무 커요"));
  const sum = att.checkAttachmentFiles([file("a.pdf", "application/pdf", att.MAX_PDF_BYTES), file("b.jpg", "image/jpeg", att.MAX_IMAGE_BYTES)], "답안 사진");
  assert.ok(sum.startsWith("첨부한 답안 사진") && sum.includes("너무 커요"), sum);
});
