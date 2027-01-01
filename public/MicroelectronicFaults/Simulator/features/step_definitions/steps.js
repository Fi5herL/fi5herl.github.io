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
  MCU,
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

// ---- 動畫 ----
const SCENES = ["grid", "timeline"];

function checkAnimation(c, f, s) {
  const r = simulate(c.id, f.id, s.id, { seed: 5, trace: true });
  const ev = r.events;
  assert.ok(
    Array.isArray(ev) && ev.length > 0,
    `${c.id}/${f.id}/${s.id} 沒有動畫`
  );
  return r;
}

Then(/^每個組件的每個故障和解法都能產生動畫腳本$/, function () {
  for (const c of components)
    for (const f of c.faults)
      for (const s of c.solutions) checkAnimation(c, f, s);
});

Then(/^每個動畫都有畫面、故障發生的那一刻和結論$/, function () {
  for (const c of components)
    for (const f of c.faults)
      for (const s of c.solutions) {
        const { events } = checkAnimation(c, f, s);
        const id = `${c.id}/${f.id}/${s.id}`;
        assert.ok(
          events.some(e => e.type === "frame" || e.type === "timeline"),
          `${id} 沒有畫面`
        );
        for (const e of events)
          if (e.type === "frame" || e.type === "timeline")
            assert.ok(SCENES.includes(e.scene), `${id} 場景 ${e.scene}`);
        assert.ok(
          events.some(e => e.type === "fault"),
          `${id} 沒有故障發生那一刻`
        );
        assert.equal(events.at(-1).type, "result", `${id} 最後不是結論`);
      }
});

Then(/^每個動畫的結論都和同一次模擬的結果一致$/, function () {
  for (const c of components)
    for (const f of c.faults)
      for (const s of c.solutions) {
        const traced = checkAnimation(c, f, s);
        const plain = simulate(c.id, f.id, s.id, { seed: 5 });
        const last = traced.events.at(-1);
        assert.equal(last.detected, plain.detected, `${c.id}/${f.id}/${s.id}`);
        assert.equal(
          traced.latencyMs,
          plain.latencyMs,
          `${c.id}/${f.id}/${s.id}`
        );
      }
});

When(/^產生故障「(.+)」用解法「(.+)」的動畫$/, function (fault, solution) {
  this.anim = simulate(this.component.id, fault, solution, {
    seed: 5,
    trace: true,
  });
});

Then(/^動畫中應有一格提到「(.+)」$/, function (text) {
  assert.ok(
    this.anim.events.some(
      e =>
        (e.caption ?? "").includes(text) ||
        (Array.isArray(e.marks) ? e.marks : []).some(m =>
          (m.caption ?? "").includes(text)
        )
    ),
    `動畫沒有提到「${text}」`
  );
});

Then(/^動畫結論應為(偵測到|沒有偵測)$/, function (what) {
  assert.equal(this.anim.events.at(-1).detected, what === "偵測到");
});

Then(/^動畫應以時間軸呈現$/, function () {
  assert.ok(this.anim.events.some(e => e.type === "timeline"));
});

// ---- Class B / C ----
Then(/^每個解法都標明可接受的等級$/, function () {
  for (const c of components)
    for (const s of c.solutions) {
      assert.ok(Array.isArray(s.classes), `${c.id}/${s.name} 沒有 classes`);
      for (const k of s.classes) assert.ok(["B", "C"].includes(k));
    }
});

Then(/^每個組件在它有要求的等級都至少有一個可接受的解法$/, function () {
  for (const c of components)
    for (const k of ["B", "C"]) {
      if (!c.faults.some(f => f.classes.includes(k))) continue;
      assert.ok(
        c.solutions.some(s => s.classes.includes(k)),
        `${c.id} 在 Class ${k} 沒有可接受的解法`
      );
    }
});

Then(/^Class ([BC]) 要求的故障應有 (\d+) 個$/, function (k, n) {
  assert.equal(
    this.component.faults.filter(f => f.classes.includes(k)).length,
    Number(n)
  );
});

Then(/^解法「(.+)」不屬於任何一級可接受的手法$/, function (name) {
  const s = this.component.solutions.find(x => x.name === name);
  assert.deepEqual(s.classes, []);
});

// ---- MCU 架構 ----
Then(/^每個組件都對應到至少一個 MCU 方塊$/, function () {
  for (const c of components) {
    const info = MCU.components[c.id];
    assert.ok(info && info.blocks.length > 0, `${c.id} 沒有對應方塊`);
    for (const b of info.blocks)
      assert.ok(MCU.block(b), `${c.id} 的方塊 ${b} 不存在`);
  }
});

Then(/^每個 MCU 方塊都有名稱和角色介紹$/, function () {
  for (const b of MCU.blocks) {
    assert.ok(b.name, b.id);
    assert.ok(b.role && b.role.length > 10, `${b.id} 缺角色介紹`);
  }
});

Then(/^每個組件都說明它在 MCU 裡擔任的角色$/, function () {
  for (const c of components)
    assert.ok(MCU.components[c.id].role.length > 10, `${c.id} 缺角色說明`);
});

Then(/^每個組件都至少舉出 (\d+) 個不同 MCU 家族的實例$/, function (n) {
  for (const c of components) {
    const ex = MCU.components[c.id].examples;
    assert.ok(
      new Set(ex.map(e => e.family)).size >= Number(n),
      `${c.id} 實例不足`
    );
    for (const e of ex) assert.ok(e.text.length > 5, `${c.id} 實例內容太短`);
  }
});

Then(/^每個組件的傳播路徑都經過它自己的方塊，最後到達外部負載$/, function () {
  for (const c of components) {
    const info = MCU.components[c.id];
    const ids = info.path.map(p => p.block);
    assert.ok(
      ids.some(b => info.blocks.includes(b)),
      `${c.id} 的路徑沒有經過自己的方塊`
    );
    assert.equal(ids.at(-1), "load", `${c.id} 的路徑沒有到負載`);
    for (const p of info.path)
      assert.ok(p.text.length > 3, `${c.id} 步驟說明太短`);
  }
});

Then(/^每條傳播路徑上相鄰的兩個方塊在方塊圖上都有連線$/, function () {
  for (const c of components) {
    const ids = MCU.components[c.id].path.map(p => p.block);
    for (let i = 1; i < ids.length; i++)
      assert.ok(
        MCU.connected(ids[i - 1], ids[i]),
        `${c.id}：${ids[i - 1]} 和 ${ids[i]} 沒有連線`
      );
  }
});

Then(/^每個組件都寫出單點失效對安全功能的後果$/, function () {
  for (const c of components)
    assert.ok(MCU.components[c.id].impact.length > 10, `${c.id} 缺後果說明`);
});

Then(/^它在 MCU 裡的方塊應包含「(.+)」$/, function (name) {
  const names = MCU.components[this.component.id].blocks.map(
    b => MCU.block(b).name
  );
  assert.ok(
    names.some(n => n.includes(name)),
    `${this.component.id} 的方塊 ${names.join("、")} 不含「${name}」`
  );
});
