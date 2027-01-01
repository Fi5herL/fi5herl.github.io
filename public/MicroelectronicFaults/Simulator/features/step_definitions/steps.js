import assert from "node:assert/strict";
import { Given, When, Then, setWorldConstructor } from "@cucumber/cucumber";
import {
  components,
  getComponent,
  simulate,
  evaluate,
  coverageMatrix,
  parseMarch,
  marchOpsPerCell,
  ramCoverage,
} from "../../engine/index.js";

const DEFAULT_TRIALS = 200;
const DEFAULT_SEED = 7;

class SimWorld {
  constructor() {
    this.component = null;
    this.params = {};
    this.frtMs = undefined;
    this.result = null;
    this.results = [];
    this.parsed = null;
    this.parseError = null;
    this.coverage = null;
    this.single = null;
    this.matrix = null;
  }

  paramKey(label) {
    assert.ok(this.component, "請先選擇組件");
    const p = (this.component.params || []).find(
      x => x.label === label || x.key === label
    );
    assert.ok(p, `組件 ${this.component.id} 沒有參數「${label}」`);
    return p.key;
  }

  run(fault, solution, options = {}) {
    return evaluate(this.component.id, fault, solution, {
      trials: DEFAULT_TRIALS,
      seed: DEFAULT_SEED,
      params: this.params,
      frtMs: this.frtMs,
      ...options,
    });
  }
}

setWorldConstructor(SimWorld);

const pct = rate => Math.round(rate * 1000) / 10;

// ---- 目錄 ----
Then(/^目錄應依序包含下列組件編號$/, function (table) {
  const expected = table.hashes().map(r => r["編號"]);
  assert.deepEqual(
    components.map(c => c.id),
    expected
  );
});

Then(/^每個組件都至少有一個故障和一個解法$/, function () {
  for (const c of components) {
    assert.ok(c.faults.length > 0, `${c.id} 沒有故障`);
    assert.ok(c.solutions.length > 0, `${c.id} 沒有解法`);
  }
});

Then(/^每個組件都寫明 Class B 與 Class C 的故障模型$/, function () {
  for (const c of components) {
    assert.ok(c.classB && c.classB.length > 0, `${c.id} 缺 Class B`);
    assert.ok(c.classC && c.classC.length > 0, `${c.id} 缺 Class C`);
  }
});

Then(/^每個解法都說明抓得到和抓不到什麼$/, function () {
  for (const c of components) {
    for (const s of c.solutions) {
      assert.ok(s.catches && s.catches.length > 0, `${c.id}/${s.name}`);
      assert.ok(s.misses && s.misses.length > 0, `${c.id}/${s.name}`);
    }
  }
});

// ---- 組件與參數 ----
Given(/^選擇組件「(.+)」$/, function (ref) {
  this.component = getComponent(ref);
  assert.ok(this.component, `找不到組件「${ref}」`);
});

Given(/^解法參數「(.+)」設為 (\d+)$/, function (label, value) {
  this.params[this.paramKey(label)] = Number(value);
});

Given(/^故障反應時間為 (\d+) ms$/, function (ms) {
  this.frtMs = Number(ms);
});

// ---- 注入與評估 ----
When(/^注入故障「(.+)」並啟用解法「(.+)」$/, function (fault, solution) {
  this.result = this.run(fault, solution);
});

When(
  /^以種子 (\d+) 注入故障「(.+)」並啟用解法「(.+)」兩次$/,
  function (seed, fault, solution) {
    this.results = [1, 2].map(() =>
      this.run(fault, solution, { seed: Number(seed) })
    );
  }
);

When(
  /^以種子 (\d+) 模擬一次故障「(.+)」並啟用解法「(.+)」$/,
  function (seed, fault, solution) {
    this.single = simulate(this.component.id, fault, solution, {
      seed: Number(seed),
      params: this.params,
    });
  }
);

When(/^產生覆蓋矩陣$/, function () {
  this.matrix = coverageMatrix(this.component.id, {
    trials: 20,
    seed: DEFAULT_SEED,
  });
});

Then(/^兩次的結果應完全相同$/, function () {
  assert.equal(this.results.length, 2);
  assert.deepEqual(this.results[0], this.results[1]);
});

Then(/^應該全部抓到$/, function () {
  assert.ok(this.result.applicable, "解法不適用");
  assert.equal(pct(this.result.detectionRate), 100);
});

Then(/^偵測率應介於 ([\d.]+)% 到 ([\d.]+)%$/, function (lo, hi) {
  assert.ok(this.result.applicable, "解法不適用");
  const p = pct(this.result.detectionRate);
  assert.ok(
    p >= Number(lo) && p <= Number(hi),
    `偵測率 ${p}% 不在 ${lo}%–${hi}% 之間`
  );
});

Then(/^此解法不適用於這個故障$/, function () {
  const r = this.result || this.single;
  assert.equal(r.applicable, false);
});

Then(/^最長偵測時間不超過 (\d+) ms$/, function (ms) {
  assert.ok(this.result.latency, "沒有任何偵測");
  assert.ok(
    this.result.latency.max <= Number(ms),
    `最長偵測時間 ${this.result.latency.max} ms 超過 ${ms} ms`
  );
});

Then(
  /^在故障反應時間內偵測的比例應介於 ([\d.]+)% 到 ([\d.]+)%$/,
  function (lo, hi) {
    const p = pct(this.result.withinFrtRate);
    assert.ok(
      p >= Number(lo) && p <= Number(hi),
      `故障反應時間內偵測 ${p}% 不在 ${lo}%–${hi}% 之間`
    );
  }
);

Then(/^這次應該偵測到$/, function () {
  assert.equal(this.single.detected, true);
});

Then(/^紀錄中應提到「(.+)」$/, function (text) {
  assert.ok(
    this.single.log.some(line => line.includes(text)),
    `紀錄沒有提到「${text}」:\n${this.single.log.join("\n")}`
  );
});

Then(/^矩陣應有 (\d+) 個故障列和 (\d+) 個解法欄$/, function (rows, cols) {
  assert.equal(this.matrix.faults.length, Number(rows));
  assert.equal(this.matrix.solutions.length, Number(cols));
  for (const f of this.matrix.faults) {
    for (const s of this.matrix.solutions) {
      assert.ok(this.matrix.cells[f.id][s.id], `${f.id}×${s.id} 沒有結果`);
    }
  }
});

// ---- March ----
When(/^解析 March 記號「(.+)」$/, function (notation) {
  try {
    this.parsed = parseMarch(notation);
    this.notation = notation;
  } catch (err) {
    this.parseError = err;
  }
});

Then(/^應有 (\d+) 個 March 元素$/, function (n) {
  assert.equal(this.parsed.length, Number(n));
});

Then(/^每格操作數應為 (\d+)N$/, function (k) {
  assert.equal(marchOpsPerCell(this.notation), Number(k));
});

Then(/^應回報解析錯誤$/, function () {
  assert.ok(this.parseError instanceof Error, "應該要有錯誤");
});

When(/^用 March 演算法「(.+)」測試 (\d+) 格記憶體$/, function (name, n) {
  this.coverage = ramCoverage(name, { n: Number(n) });
});

When(
  /^用 March 演算法「(.+)」測試 (\d+) 格沒有故障的記憶體$/,
  function (name, n) {
    this.coverage = ramCoverage(name, { n: Number(n) });
  }
);

Then(/^各類故障覆蓋率應為$/, function (table) {
  const expected = table.hashes()[0];
  for (const [cls, value] of Object.entries(expected)) {
    assert.equal(
      Math.round(this.coverage[cls].rate * 10000) / 100,
      Number(value),
      `${cls} 覆蓋率 ${pct(this.coverage[cls].rate)}% ≠ ${value}%`
    );
  }
});

Then(/^不應該讀到任何錯誤$/, function () {
  assert.equal(this.coverage.faultFreeErrors, 0);
});
