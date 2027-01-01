import { test } from "node:test";
import assert from "node:assert/strict";
import { components, getComponent, simulate } from "../engine/index.js";

test("用編號或名稱都能找到組件", () => {
  assert.equal(getComponent("4.2").id, "4.2");
  assert.equal(getComponent(getComponent("3").name).id, "3");
  assert.equal(getComponent("不存在"), null);
});

test("故障與解法的 id 在組件內不重複", () => {
  for (const c of components) {
    const f = new Set(c.faults.map(x => x.id));
    const s = new Set(c.solutions.map(x => x.id));
    assert.equal(f.size, c.faults.length, c.id);
    assert.equal(s.size, c.solutions.length, c.id);
  }
});

test("每個故障都標明永久或暫時，且屬於 Class B 或 C", () => {
  for (const c of components) {
    for (const f of c.faults) {
      assert.ok(["permanent", "transient"].includes(f.kind), f.id);
      assert.ok(f.classes.length > 0, f.id);
    }
  }
});

test("每個故障 × 解法組合都能跑出結果且有紀錄", () => {
  for (const c of components) {
    for (const f of c.faults) {
      for (const s of c.solutions) {
        const r = simulate(c.id, f.id, s.id, { seed: 1 });
        assert.equal(typeof r.applicable, "boolean");
        assert.ok(
          Array.isArray(r.log) && r.log.length > 0,
          `${c.id}/${f.id}/${s.id}`
        );
        if (r.applicable && r.detected) {
          assert.ok(r.latencyMs >= 0, `${c.id}/${f.id}/${s.id} latency`);
        }
      }
    }
  }
});

test("找不到故障或解法時丟出錯誤", () => {
  assert.throws(() => simulate("4.1", "沒有這個", "CRC-32"));
  assert.throws(() => simulate("4.1", "單一位元翻轉", "沒有這個"));
});
