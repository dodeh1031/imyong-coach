// 피드백 품질: 평가셋·지시문 계약·응답 보정 (evals/run.mjs와 같은 기준)
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";
import { runCases, runPromptContract } from "../evals/run.mjs";

test("평가셋: 품질 점검이 망친 리포트를 잡아내고 좋은 리포트는 통과", async () => {
  for (const r of await runCases()) assert.ok(r.ok, `${r.name}: 빠진 코드 ${r.missing.join(",")} / 나온 문제 ${r.issues.map((i) => i.code).join(",")}`);
});

test("지시문 계약: 임용 채점 핵심 규칙이 지시문·응답 형식에 남아 있음", async () => {
  for (const r of await runPromptContract()) assert.ok(r.ok, r.name);
});

test("응답 보정: 두괄식·꼬리 질문이 빠지거나 형식이 틀려도 리포트를 살림", async () => {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { toReport } = await importApp("src/lib/gemini/server/normalize.ts");
  const raw = structuredClone(SAMPLE_REPORTS.interview);
  delete raw.mode;
  delete raw.questions[0].opening;
  raw.questions[1].tailQuestions = [{ question: "" }, { question: "구체적으로요?", intent: 3 }, "x"];
  const report = toReport(raw, "interview", 900);
  assert.deepEqual(report.questions[0].opening, { quote: "", conclusionFirst: false, note: "" });
  assert.deepEqual(report.questions[1].tailQuestions, [{ question: "구체적으로요?", intent: "", answerGuide: "" }]);
  assert.equal(report.questions[2].tailQuestions.length, 1);
});

test("실제 응답 점검: 기록 'JSON 내보내기' 파일·예전 형식·깨진 파일을 모두 다룸", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { runRecorded } = await import("../evals/run.mjs");
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "recorded-"));
  try {
    const rec = (mode, model) => ({ id: `r-${mode}`, mode, durationSec: 900, report: structuredClone(SAMPLE_REPORTS[mode]), meta: { model, promptVersion: "2026-12-21.1" } });
    // 기록 화면의 내보내기 파일: 기록이 둘이면 이름에 번호가 붙음
    fs.writeFileSync(path.join(dir, "a-export.json"), JSON.stringify({ app: "imyong-coach", records: [rec("interview", "gemini-4-hydrogen"), rec("demo", "gemini-4-neon")] }));
    // 예전의 평평한 형식
    fs.writeFileSync(path.join(dir, "b-flat.json"), JSON.stringify({ durationSec: 900, promptVersion: "old", report: structuredClone(SAMPLE_REPORTS.demo) }));
    // 망친 응답: 영상 길이(300초)를 넘는 타임스탬프 → 기준(0개) 초과로 실패
    fs.writeFileSync(path.join(dir, "c-bad.json"), JSON.stringify({ records: [{ ...rec("demo", "gemini-4-hydrogen"), durationSec: 300 }] }));
    fs.writeFileSync(path.join(dir, "d-broken.json"), "{ not json");
    fs.writeFileSync(path.join(dir, "e-empty.json"), JSON.stringify({ records: [] }));
    fs.writeFileSync(path.join(dir, "notes.txt"), "json이 아니면 무시");

    const rows = await runRecorded(0, dir);
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    assert.deepEqual(Object.keys(byName), ["a-export.json #1", "a-export.json #2", "b-flat.json", "c-bad.json", "d-broken.json", "e-empty.json"]);
    assert.ok(byName["a-export.json #1"].ok && byName["a-export.json #2"].ok && byName["b-flat.json"].ok, "샘플 리포트는 문제 0개");
    assert.equal(byName["a-export.json #1"].model, "gemini-4-hydrogen");
    assert.equal(byName["a-export.json #2"].promptVersion, "2026-12-21.1");
    assert.equal(byName["b-flat.json"].promptVersion, "old");
    assert.ok(!byName["c-bad.json"].ok && byName["c-bad.json"].count > 0, "기준을 넘는 응답은 실패");
    assert.ok(!byName["d-broken.json"].ok && byName["d-broken.json"].error, "깨진 JSON은 멈추지 않고 실패로 표시");
    assert.ok(!byName["e-empty.json"].ok && byName["e-empty.json"].error, "기록이 없는 파일도 실패로 표시");
    // 기준(--max-issues)을 주지 않으면 문제 개수만 보여 주고 통과
    assert.ok((await runRecorded(null, dir)).find((r) => r.name === "c-bad.json").ok);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("말투·칭찬 점검: 문장 부호가 없는 기록·다른 모드·개수가 모자란 경우는 건드리지 않고, 분명한 경우만 알림", async () => {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { lintReport } = await importApp("src/lib/quality/reportLint.ts");
  const codes = (r) => lintReport(r, { durationSec: 900 }).map((i) => i.code);
  const demo = (mutate) => {
    const r = structuredClone(SAMPLE_REPORTS.demo);
    mutate(r);
    return r;
  };
  const respect4 = { score: 4, at: "02:00", evidence: "전 과정에서 경어를 유지합니다." };
  const line = (text) => ({ start: "02:00", end: "02:05", text });
  // 반말이어도 물음표가 없으면 세지 않음(전사에 문장 부호가 없는 경우를 탓하지 않음)
  assert.deepEqual(codes(demo((r) => { r.transcript.push(line("지금 무엇이 보여 어떻게 해야 돼 어떤 게 큰 거 같아 이건 알겠어")); r.scores.posture.respect = respect4; })), []);
  // 분명한 반말 질문이 두 번뿐이면 알리지 않음 / 세 번이면 알림
  assert.deepEqual(codes(demo((r) => { r.transcript.push(line("지금 무엇이 보여? 어떻게 해야 돼?")); r.scores.posture.respect = respect4; })), []);
  assert.deepEqual(codes(demo((r) => { r.transcript.push(line("지금 무엇이 보여? 어떻게 해야 돼? 어떤 게 큰 거 같아?")); r.scores.posture.respect = respect4; })), ["honorific_claim_vs_transcript"]);
  // 같은 말이 심층면접 리포트에 있어도 수업실연 점검은 하지 않음
  const interview = structuredClone(SAMPLE_REPORTS.interview);
  interview.transcript.push(line("지금 무엇이 보여? 어떻게 해야 돼? 어떤 게 큰 거 같아? 잘했어요. 최고! 잘했습니다. 훌륭해요! 잘했어요. 최고!"));
  assert.deepEqual(codes(interview), []);
  // 칭찬: 단정 표현이 없거나, 한마디 칭찬이 다섯 번 이하이거나, 행동을 짚은 긴 칭찬이면 알리지 않음
  // (샘플 기록에 이미 있는 칭찬 말은 '좋'으로 바꿔 세는 값을 0에서 시작하고, 다른 점검 결과는 보지 않음)
  const praise = (evidence, ...lines) =>
    demo((r) => {
      for (const c of r.transcript) c.text = c.text.replace(/잘\s*했|잘\s*하셨|잘\s*해\s*(주|줬|줄)|최고|훌륭|멋져|멋지|대단/g, "좋");
      lines.forEach((t) => r.transcript.push(line(t)));
      r.scores.posture.praise = { score: 4, at: "03:00", evidence };
    });
  const flagged = (r) => codes(r).includes("praise_claim_vs_transcript");
  const six = ["잘했어요.", "최고!", "잘했습니다.", "잘했어요.", "훌륭해요!", "최고!"];
  assert.equal(flagged(praise("행동을 짚는 칭찬을 해 줍니다.", ...six)), false, "단정 표현 없음");
  assert.equal(flagged(praise("구체적인 칭찬을 일관되게 제공합니다.", ...six.slice(0, 5))), false, "다섯 번 이하");
  assert.equal(flagged(praise("구체적인 칭찬을 일관되게 제공합니다.", "팔을 끝까지 벌렸네요, 정말 잘했어요 지윤이가 천천히 해서 보기 좋아요.", ...six.slice(0, 5))), false, "행동을 짚은 긴 문장은 세지 않음");
  assert.equal(flagged(praise("구체적인 칭찬을 일관되게 제공합니다.", ...six)), true, "여섯 번이면 알림");
});
