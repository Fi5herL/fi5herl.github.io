import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseMarch,
  marchOpsPerCell,
  MARCH_LIBRARY,
  ramCoverage,
  createRam,
  runMarch,
} from "../engine/index.js";

test("解析 March 元素的方向與操作", () => {
  const els = parseMarch("{⇕(w0);⇑(r0,w1);⇓(r1,w0)}");
  assert.deepEqual(els[1], {
    order: "up",
    ops: [
      { op: "r", value: 0 },
      { op: "w", value: 1 },
    ],
  });
  assert.equal(els[2].order, "down");
  assert.equal(els[0].order, "any");
});

test("標準 March C− 是 10N、March C 是 11N", () => {
  assert.equal(marchOpsPerCell(MARCH_LIBRARY["March C−"]), 10);
  assert.equal(marchOpsPerCell(MARCH_LIBRARY["March C"]), 11);
  assert.equal(marchOpsPerCell(MARCH_LIBRARY["March X"]), 6);
});

test("錯誤記號會丟出錯誤", () => {
  assert.throws(() => parseMarch("⇑(r0"));
  assert.throws(() => parseMarch("{⇑(r2)}"));
  assert.throws(() => parseMarch("{}"));
});

test("無故障記憶體跑 March 不會有讀錯", () => {
  const ram = createRam(16);
  const res = runMarch(ram, MARCH_LIBRARY["March C−"]);
  assert.equal(res.mismatch, null);
  assert.equal(res.ops, 160);
});

test("單元卡 1 會在第一次讀 0 時被抓到", () => {
  const ram = createRam(8, { type: "SAF", cell: 3, value: 1 });
  const res = runMarch(ram, MARCH_LIBRARY["MATS+"]);
  assert.equal(res.mismatch.address, 3);
  assert.equal(res.mismatch.expected, 0);
  assert.equal(res.mismatch.actual, 1);
});

test("N=8 與 N=16 的 March C− 覆蓋率都是 100%", () => {
  for (const n of [8, 16]) {
    const cov = ramCoverage("March C−", { n });
    for (const cls of ["SAF", "TF", "AF", "CFin", "CFid", "CFst"]) {
      assert.equal(cov[cls].rate, 1, `${cls} @N=${n}`);
    }
  }
});

test("故障全集的大小", () => {
  const n = 8;
  const cov = ramCoverage("MATS+", { n });
  assert.equal(cov.SAF.total, 2 * n);
  assert.equal(cov.TF.total, 2 * n);
  assert.equal(cov.CFin.total, 2 * n * (n - 1));
  assert.equal(cov.CFid.total, 4 * n * (n - 1));
  assert.equal(cov.CFst.total, 4 * n * (n - 1));
  assert.equal(cov.AF.total, 2 * n + 2 * n * (n - 1));
});
