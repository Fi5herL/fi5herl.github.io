import { test } from "node:test";
import assert from "node:assert/strict";
import { createRng, nextRunAt, scanDetectTime } from "../engine/index.js";

test("同一個種子產生相同序列", () => {
  const a = createRng(123);
  const b = createRng(123);
  for (let i = 0; i < 20; i++) assert.equal(a.next(), b.next());
});

test("亂數落在 [0,1)，整數落在範圍內", () => {
  const r = createRng(9);
  for (let i = 0; i < 1000; i++) {
    const x = r.next();
    assert.ok(x >= 0 && x < 1);
    const k = r.int(3, 7);
    assert.ok(k >= 3 && k <= 7 && Number.isInteger(k));
  }
});

test("nextRunAt 找出故障之後第一次執行的時間", () => {
  assert.equal(nextRunAt(0, 10), 0);
  assert.equal(nextRunAt(1, 10), 10);
  assert.equal(nextRunAt(10, 10), 10);
  assert.equal(nextRunAt(23, 10, 5), 25);
});

test("分段掃描：測到故障所在那一段才偵測", () => {
  // 4 段，每段 10 ms，第 0 段在 t=0、第 1 段 t=10 ...
  const opts = { units: 4, unitsPerSlice: 1, slicePeriodMs: 10 };
  assert.equal(scanDetectTime(0, { ...opts, unitIndex: 2 }), 20);
  assert.equal(scanDetectTime(21, { ...opts, unitIndex: 2 }), 60);
});

test("整輪檢查碼：要等包含故障的那一輪結束", () => {
  const opts = {
    units: 4,
    unitsPerSlice: 1,
    slicePeriodMs: 10,
    verifyAt: "pass",
  };
  // 故障在第 1 段之前發生 → 本輪（t=30 結束）就算得到
  assert.equal(scanDetectTime(5, { ...opts, unitIndex: 1 }), 30);
  // 故障在第 1 段已經掃過之後 → 要等下一輪結束 t=70
  assert.equal(scanDetectTime(15, { ...opts, unitIndex: 1 }), 70);
});
