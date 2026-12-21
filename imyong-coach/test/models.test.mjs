// 분석 모델 목록: 선택지 순서·기본값·생각 수준 (새 모델을 넣을 때 연결 점검·기본값이 틀어지지 않게)
import assert from "node:assert/strict";
import { test } from "node:test";
import { ThinkingLevel } from "@google/genai";
import { importApp } from "../e2e/lib/load-ts.mjs";

const models = await importApp("src/lib/models.ts");
const { thinkingConfigFor } = await importApp("src/lib/gemini/thinking.ts");

test("models: Hydrogen이 기본(맨 앞), Neon이 그 뒤 — 순서가 기본값과 연결 점검을 정함", () => {
  assert.deepEqual(
    models.MODEL_OPTIONS.map((m) => m.id),
    ["gemini-4-hydrogen", "gemini-4-neon"],
  );
  assert.equal(models.MODEL_OPTIONS[0].paidOnly, undefined, "기본 모델은 무료 등급 키로도 써야 함");
});

test("models: 연결 점검은 paidOnly 모델로 등급을, 첫 일반 모델로 무료 사용을 봄", () => {
  assert.equal(models.MODEL_OPTIONS.find((m) => m.paidOnly)?.id, "gemini-4-neon");
  assert.equal(models.MODEL_OPTIONS.find((m) => !m.paidOnly)?.id, "gemini-4-hydrogen");
  assert.equal(models.modelLabel("gemini-4-hydrogen"), "Hydrogen");
});

test("models: 목록에서 뺀 모델(Helium)로 남은 기록도 이름은 읽을 수 있게 보이고, 가격을 모르니 비용은 비움", () => {
  assert.equal(models.modelLabel("gemini-helium"), "Gemini Helium");
  const usage = { prompt: 200_000, output: 100_000, thoughts: 0, total: 300_000 };
  assert.equal(models.estimateCostUsd("gemini-helium", usage), null);
  assert.ok(Math.abs(models.estimateCostUsd("gemini-4-hydrogen", usage) - 1.05) < 1e-9);
});

test("thinking: 어떤 모델도 생각 수준을 고정하지 않아 기본은 아무것도 보내지 않음", () => {
  assert.ok(models.MODEL_OPTIONS.every((m) => !("thinkingLevel" in m)), "목록에 생각 수준 고정값이 없음");
  assert.deepEqual(thinkingConfigFor("gemini-4-hydrogen"), {}, "Hydrogen은 지금까지처럼 아무것도 보내지 않음");
  assert.deepEqual(thinkingConfigFor("gemini-4-neon"), {});
  assert.deepEqual(thinkingConfigFor("totally-unknown-model"), {});
});

test("thinking: .env.local 값(override)이 있으면 그 값을 보내고, gemini-2 계열에는 보내지 않음", () => {
  assert.deepEqual(thinkingConfigFor("gemini-4-neon", ThinkingLevel.LOW), { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } });
  assert.deepEqual(thinkingConfigFor("gemini-4-hydrogen", ThinkingLevel.HIGH), { thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH } });
  assert.deepEqual(thinkingConfigFor("gemini-2.5-pro", ThinkingLevel.HIGH), {}, "2.5 계열은 thinkingLevel을 지원하지 않음");
});
