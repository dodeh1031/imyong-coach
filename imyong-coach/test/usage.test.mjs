// 토큰 사용량 변환(어떤 응답은 합계가 입력+출력+추론보다 큼)과 영상 해상도 거부 시 재요청
import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "@google/genai";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { toTokenUsage } = await importApp("src/lib/gemini/usage.ts");
const { callWithMediaResolutionFallback } = await importApp("src/lib/gemini/mediaResolution.ts");
const models = await importApp("src/lib/models.ts");

test("usage: 합계가 입력+출력+추론과 같으면(Hydrogen) 값 그대로", () => {
  const u = toTokenUsage({ promptTokenCount: 103619, candidatesTokenCount: 13575, thoughtsTokenCount: 13628, totalTokenCount: 130822 });
  assert.deepEqual(u, { prompt: 103619, output: 13575, thoughts: 13628, total: 130822 });
});

test("usage: 합계가 더 크면(2026-12-20 Helium 실제 응답) 차이를 입력으로 계산", () => {
  const u = toTokenUsage({ promptTokenCount: 17466, candidatesTokenCount: 12700, thoughtsTokenCount: 9119, totalTokenCount: 256722 });
  assert.equal(u.prompt, 234903, "256,722 − 12,700 − 9,119");
  assert.equal(u.total, 256722);
  const cost = models.estimateCostUsd("gemini-4-hydrogen", u);
  assert.ok(Math.abs(cost - 0.5163) < 0.001, `cost from the total ${cost}`);
  const hydrogen = models.estimateCostUsd("gemini-4-hydrogen", toTokenUsage({ promptTokenCount: 103619, candidatesTokenCount: 13575, thoughtsTokenCount: 13628, totalTokenCount: 130822 }));
  assert.ok(Math.abs(hydrogen - 0.3595) < 0.001, `Hydrogen cost ${hydrogen}`);
});

test("usage: 없는 칸은 null, 합계가 없으면 입력 칸 그대로, 응답에 사용량이 없으면 null", () => {
  assert.equal(toTokenUsage(undefined), null);
  assert.equal(toTokenUsage(null), null);
  assert.deepEqual(toTokenUsage({ promptTokenCount: 500 }), { prompt: 500, output: null, thoughts: null, total: null });
  assert.deepEqual(toTokenUsage({ promptTokenCount: 500, candidatesTokenCount: 50 }), { prompt: 500, output: 50, thoughts: null, total: null });
  assert.equal(toTokenUsage({ candidatesTokenCount: 50, totalTokenCount: 900 }).prompt, null, "입력 칸이 없으면 추정하지 않음");
});

const rejection = () => new ApiError({ status: 400, message: "Invalid value at 'generation_config.media_resolution': not supported for this model." });

test("mediaResolution: 모델이 해상도 설정을 거부하면 그 설정만 빼고 다시 요청하고 dropped로 알림", async () => {
  const seen = [];
  const dropped = [];
  const out = await callWithMediaResolutionFallback(
    { mediaResolution: "MEDIA_RESOLUTION_LOW", maxOutputTokens: 100 },
    async (c) => {
      seen.push(c);
      if (c.mediaResolution) throw rejection();
      return "ok";
    },
    (e) => dropped.push(e),
  );
  assert.deepEqual(out, { value: "ok", dropped: true });
  assert.equal(seen.length, 2);
  assert.equal(seen[1].mediaResolution, undefined);
  assert.equal(seen[1].maxOutputTokens, 100, "다른 설정은 그대로");
  assert.equal(dropped.length, 1);
});

test("mediaResolution: 정상이면 한 번만, 다른 오류·설정이 없던 요청의 거부는 그대로 던짐", async () => {
  let calls = 0;
  const ok = await callWithMediaResolutionFallback({ mediaResolution: "MEDIA_RESOLUTION_LOW" }, async () => (calls++, "ok"));
  assert.deepEqual(ok, { value: "ok", dropped: false });
  assert.equal(calls, 1);

  await assert.rejects(
    callWithMediaResolutionFallback({ mediaResolution: "MEDIA_RESOLUTION_LOW" }, async () => {
      throw new ApiError({ status: 400, message: "API key not valid." });
    }),
    /API key not valid/,
  );
  await assert.rejects(
    callWithMediaResolutionFallback({}, async () => {
      throw rejection();
    }),
    /media_resolution/,
  );
});
