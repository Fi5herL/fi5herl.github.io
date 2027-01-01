import {
  components,
  getComponent,
  defaultParams,
  simulate,
  evaluate,
  coverageMatrix,
  MARCH_LIBRARY,
  parseMarch,
  marchOpsPerCell,
  ramCoverage,
  createRam,
  faultUniverse,
  describeRamFault,
  RAM_FAULT_CLASSES,
  RAM_FAULT_LABELS,
  MCU,
} from "./engine/index.js";
import { mountPlayer, stopPlayer } from "./player.js";
import { drawMcu, mountPropagation, stopPropagation } from "./mcu-view.js";

const FEATURES = [
  "01_catalog.feature",
  "02_ram_march.feature",
  "03_memory_components.feature",
  "04_cpu.feature",
  "05_interrupt_clock.feature",
  "06_datapath_comm.feature",
  "07_io_analog_monitor.feature",
  "08_timeline.feature",
  "09_animation.feature",
  "10_class_b_c.feature",
  "11_mcu_architecture.feature",
];

const state = {
  tab: "faults",
  componentId: "4.2",
  faultId: null,
  pickedSolution: null,
  animSolution: null,
  cls: "B",
  params: {},
  frtMs: 100,
  trials: 200,
  seed: 1,
};

// ---------- 小工具 ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const pct = x => `${Math.round(x * 1000) / 10}%`;
const $ = sel => document.querySelector(sel);

function bar(rate) {
  const span = h("span");
  span.style.width = `${Math.round(rate * 100)}%`;
  return h("div", { class: "bar" }, span);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (["faults", "mcu", "march", "spec"].includes(p.get("tab")))
    state.tab = p.get("tab");
  if (p.get("c") && getComponent(p.get("c"))) state.componentId = p.get("c");
  if (["B", "C"].includes(p.get("class"))) state.cls = p.get("class");
}

function writeHash() {
  const p = new URLSearchParams({
    tab: state.tab,
    c: state.componentId,
    class: state.cls,
  });
  history.replaceState(null, "", `#${p}`);
}

function component() {
  return getComponent(state.componentId);
}

function selectComponent(id) {
  state.componentId = id;
  state.faultId = null;
  state.pickedSolution = null;
  state.animSolution = null;
  state.params = {};
  if (state.tab !== "faults") switchTab("faults");
  else {
    renderSidebar();
    renderFaults();
    writeHash();
  }
}

// ---------- 側欄與手機下拉選單 ----------
function renderSidebar() {
  const list = $("#componentList");
  list.replaceChildren();
  let group = null;
  for (const c of components) {
    if (c.group !== group) {
      group = c.group;
      list.append(h("li", { class: "group-title" }, group));
    }
    list.append(
      h(
        "li",
        {},
        h(
          "button",
          {
            "aria-current": c.id === state.componentId ? "true" : "false",
            onclick: () => selectComponent(c.id),
          },
          h("span", { class: "cid" }, c.id),
          h("span", {}, c.name)
        )
      )
    );
  }
  $("#componentSelect").replaceChildren(
    ...components.map(c =>
      h(
        "option",
        { value: c.id, selected: c.id === state.componentId },
        `${c.id} ${c.name}`
      )
    )
  );
}

const classFaults = c => c.faults.filter(f => f.classes.includes(state.cls));
const accepted = s => s.classes.includes(state.cls);

function setClass(k) {
  state.cls = k;
  const c = component();
  if (!classFaults(c).some(f => f.id === state.faultId)) state.faultId = null;
  renderFaults();
  writeHash();
}

function componentHeader(c) {
  return h(
    "div",
    { class: "card comp-head" },
    h("p", { class: "muted small" }, "IEC/UL 60730-1 H.11.12 · Table H.1"),
    h("h2", {}, `${c.id}　${c.name}`),
    h(
      "div",
      { class: "class-switch", role: "group", "aria-label": "軟體等級" },
      ["B", "C"].map(k =>
        h(
          "button",
          {
            type: "button",
            "data-class": k,
            "aria-pressed": state.cls === k ? "true" : "false",
            onclick: () => setClass(k),
          },
          `Class ${k}`
        )
      )
    ),
    h(
      "p",
      { class: "small" },
      h("b", {}, `Class ${state.cls} 要涵蓋的故障：`),
      state.cls === "B" ? c.classB : c.classC
    ),
    h("p", { class: "muted small" }, c.model)
  );
}

// ---------- MCU 架構 ----------
function componentOfBlock(blockId) {
  return components.find(c => MCU.components[c.id].blocks.includes(blockId));
}

function mcuCard(c) {
  const info = MCU.components[c.id];
  const host = h("div");
  const card = h(
    "div",
    { class: "card", id: "mcuCard" },
    h("h3", {}, "它在 MCU 裡的位置，以及單點失效怎麼傳到負載"),
    h("p", { class: "small" }, info.role),
    host,
    h("h3", {}, "市面上常見架構的例子"),
    h(
      "ul",
      { class: "examples" },
      info.examples.map(e => h("li", {}, h("b", {}, `${e.family}：`), e.text))
    ),
    h(
      "p",
      { class: "muted small" },
      "方塊圖是常見家電 MCU 的共同結構示意，不是某一顆晶片；點方塊可以跳到那個組件。"
    )
  );
  mountPropagation(host, c.id, {
    onBlock: id => {
      const target = componentOfBlock(id);
      if (target && target.id !== state.componentId) selectComponent(target.id);
    },
  });
  return card;
}

function renderMcu() {
  const info = h("div", { id: "mcuInfo", class: "card" });
  const showBlock = id => {
    const b = MCU.block(id);
    const related = components.filter(c =>
      MCU.components[c.id].blocks.includes(id)
    );
    info.replaceChildren(
      h("h3", {}, b.name),
      h("p", {}, b.role),
      related.length
        ? h(
            "div",
            { class: "actions" },
            h("span", { class: "muted small" }, "Table H.1 相關組件："),
            related.map(c =>
              h(
                "button",
                {
                  class: "secondary",
                  type: "button",
                  "data-component": c.id,
                  onclick: () => selectComponent(c.id),
                },
                `${c.id} ${c.name}`
              )
            )
          )
        : h(
            "p",
            { class: "muted small" },
            "這是 MCU 外部的元件，故障最後的後果通常在這裡發生。"
          )
    );
    draw(id);
  };
  const diagram = h("div");
  const draw = id =>
    diagram.replaceChildren(
      drawMcu({ highlight: id ? [id] : [], onBlock: showBlock })
    );
  $("#tab-mcu").replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h2", {}, "常見 MCU 架構"),
      h(
        "p",
        { class: "hint" },
        "標準只列出組件和故障模型；這張圖說明每個組件在 MCU 裡是什麼、跟誰相連。點任何一個方塊看介紹。"
      ),
      diagram
    ),
    info
  );
  draw(null);
  info.replaceChildren(
    h(
      "p",
      { class: "muted" },
      "點上面的方塊，看它在 MCU 裡做什麼，以及對應的 Table H.1 組件。"
    )
  );
}

// ---------- 組件故障：覆蓋矩陣＋詳細結果 ----------
function renderFaults() {
  const c = component();
  stopPlayer();
  const list = classFaults(c);
  if (!list.length) {
    $("#tab-faults").replaceChildren(
      componentHeader(c),
      mcuCard(c),
      h(
        "div",
        { class: "card" },
        h(
          "p",
          {},
          `Table H.1 對「${c.name}」在 Class ${state.cls} 沒有要求。`,
          state.cls === "B" ? "切到 Class C 看它要涵蓋的故障。" : ""
        )
      )
    );
    return;
  }
  if (!state.faultId) state.faultId = list[0].id;
  const params = { ...defaultParams(c), ...state.params };
  const field = (label, value, onValue, key) =>
    h(
      "label",
      { class: "field" },
      label,
      h("input", {
        type: "number",
        min: "1",
        value,
        "data-param": key,
        onchange: e => {
          onValue(Number(e.target.value));
          refresh();
        },
      })
    );
  const paramBox = h(
    "details",
    { class: "card params-box" },
    h("summary", {}, "調整參數（改了會自動重算）"),
    h(
      "div",
      { class: "params" },
      (c.params ?? []).map(p =>
        field(p.label, params[p.key], v => (state.params[p.key] = v), p.key)
      ),
      field("故障反應時間 ms", state.frtMs, v => (state.frtMs = v), "frtMs"),
      field("隨機試驗次數", state.trials, v => (state.trials = v), "trials"),
      field("亂數種子", state.seed, v => (state.seed = v), "seed")
    )
  );
  const matrixBox = h("div", { class: "card", id: "matrixBox" });
  const anim = h("div", { class: "card", id: "anim" });
  const results = h("div", { id: "results" });
  $("#tab-faults").replaceChildren(
    componentHeader(c),
    mcuCard(c),
    matrixBox,
    anim,
    results,
    paramBox
  );
  refresh();
}

function refresh() {
  fillMatrix();
  fillAnim();
  fillResults();
}

function cellClass(r) {
  if (!r.applicable) return "cell cell-na";
  if (r.detectionRate === 1) return "cell cell-good";
  if (r.detectionRate === 0) return "cell cell-bad";
  return "cell cell-warn";
}

function pickFault(faultId, solutionId = null) {
  state.faultId = faultId;
  state.pickedSolution = solutionId;
  if (solutionId) state.animSolution = solutionId;
  refresh();
  $("#anim").scrollIntoView?.({ behavior: "smooth", block: "start" });
}

// 動畫比較小的參數，讓畫面放得下（Flash 只畫 32 位元組）
const ANIM_PARAMS = { 4.1: { flashBytes: 32, sliceBytes: 8 } };

function fillAnim() {
  const c = component();
  const fault = c.faults.find(f => f.id === state.faultId);
  if (!c.solutions.some(s => s.id === state.animSolution))
    state.animSolution = (c.solutions.find(accepted) ?? c.solutions[0]).id;
  const sol = c.solutions.find(s => s.id === state.animSolution);
  const run = simulate(c.id, fault.id, sol.id, {
    seed: state.seed,
    params: { ...state.params, ...(ANIM_PARAMS[c.id] ?? {}) },
    trace: true,
  });
  const host = h("div");
  $("#anim").replaceChildren(
    h("h3", {}, `動畫：「${fault.name}」遇上「${sol.name}」`),
    h(
      "p",
      { class: "hint" },
      "點下面換解法，看同一個故障被不同手法抓到或漏掉。"
    ),
    h(
      "div",
      { class: "pills" },
      c.solutions.map(s =>
        h(
          "button",
          {
            type: "button",
            "data-solution": s.id,
            "aria-pressed": s.id === sol.id ? "true" : "false",
            title: accepted(s)
              ? `Class ${state.cls} 可接受的手法`
              : `不在 Class ${state.cls} 可接受的手法內`,
            onclick: () => {
              state.animSolution = s.id;
              state.pickedSolution = s.id;
              fillAnim();
              fillResults();
            },
          },
          accepted(s) ? s.name : `${s.name}（非 ${state.cls} 級）`
        )
      )
    ),
    host
  );
  mountPlayer(host, run.events);
}

function fillMatrix() {
  const c = component();
  const m = coverageMatrix(c.id, {
    trials: 100,
    seed: state.seed,
    params: state.params,
  });
  $("#matrixBox").replaceChildren(
    h("h3", {}, `Class ${state.cls} 要求的故障 × 各解法的偵測率`),
    h(
      "p",
      { class: "hint" },
      "點左邊的故障名稱看每個解法的詳細結果；點一格則只看那個解法的過程。"
    ),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "matrix" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", {}, "故障 ＼ 解法"),
            m.solutions.map(s => {
              const ok = accepted(c.solutions.find(x => x.id === s.id));
              return h(
                "th",
                {
                  class: ok ? "" : "sol-off",
                  title: ok ? "" : `不在 Class ${state.cls} 可接受的手法內`,
                },
                s.name,
                ok
                  ? null
                  : h("div", { class: "muted small" }, `非 ${state.cls} 級手法`)
              );
            })
          )
        ),
        h(
          "tbody",
          {},
          m.faults
            .filter(f => classFaults(c).some(x => x.id === f.id))
            .map(f =>
              h(
                "tr",
                { class: f.id === state.faultId ? "current" : "" },
                h(
                  "th",
                  { onclick: () => pickFault(f.id) },
                  f.name,
                  f.kind === "transient"
                    ? h("span", { class: "chip chip-t" }, "暫時性")
                    : null
                ),
                m.solutions.map(s => {
                  const r = m.cells[f.id][s.id];
                  const ok = accepted(c.solutions.find(x => x.id === s.id));
                  return h(
                    "td",
                    {
                      class: cellClass(r) + (ok ? "" : " cell-off"),
                      onclick: () => pickFault(f.id, s.id),
                    },
                    r.applicable ? pct(r.detectionRate) : "不適用"
                  );
                })
              )
            )
        )
      )
    )
  );
}

function verdict(r, frtMs) {
  if (!r.applicable) return h("span", { class: "verdict v-na" }, "不適用");
  if (r.detectionRate === 0)
    return h("span", { class: "verdict v-bad" }, "✘ 抓不到");
  if (r.detectionRate < 1)
    return h("span", { class: "verdict v-warn" }, "△ 部分抓到");
  if (frtMs && r.withinFrtRate < 1)
    return h("span", { class: "verdict v-warn" }, "△ 抓得到但可能太慢");
  return h("span", { class: "verdict v-good" }, "✔ 抓得到");
}

function fillResults() {
  const c = component();
  const fault = c.faults.find(f => f.id === state.faultId);
  const rows = c.solutions.map(s => {
    const r = evaluate(c.id, fault.id, s.id, {
      trials: state.trials,
      seed: state.seed,
      params: state.params,
      frtMs: state.frtMs,
    });
    const one = simulate(c.id, fault.id, s.id, {
      seed: state.seed,
      params: state.params,
    });
    const picked = s.id === state.pickedSolution;
    return h(
      "tr",
      { class: picked ? "picked" : "" },
      h(
        "td",
        {},
        h("div", { class: "title" }, s.name),
        h(
          "div",
          { class: "teach" },
          h("b", {}, "抓得到："),
          s.catches,
          h("br"),
          h("b", {}, "抓不到："),
          s.misses
        ),
        h(
          "details",
          { class: "log", open: picked },
          h("summary", {}, "這次試驗的過程"),
          h(
            "ol",
            {},
            one.log.map(line => h("li", {}, line))
          )
        )
      ),
      h(
        "td",
        {},
        r.applicable ? pct(r.detectionRate) : "—",
        r.applicable ? bar(r.detectionRate) : null
      ),
      h(
        "td",
        {},
        r.latency
          ? `${r.latency.min} / ${r.latency.avg} / ${r.latency.max}`
          : "—"
      ),
      h("td", {}, r.applicable ? pct(r.withinFrtRate) : "—"),
      h(
        "td",
        {},
        s.classes.length ? `Class ${s.classes.join("、")}` : "都不算",
        accepted(s)
          ? null
          : h(
              "div",
              { class: "muted small" },
              `不是 Class ${state.cls} 可接受的手法`
            )
      ),
      h("td", {}, verdict(r, state.frtMs))
    );
  });
  $("#results").replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h3", {}, `${fault.name}：各解法的結果（${state.trials} 次隨機試驗）`),
      h(
        "div",
        { class: "chips" },
        h(
          "span",
          { class: fault.kind === "transient" ? "chip chip-t" : "chip" },
          fault.kind === "transient" ? "暫時性" : "永久性"
        ),
        h("span", { class: "chip" }, `Class ${fault.classes.join("/")}`)
      ),
      h("p", { class: "muted small" }, fault.desc),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          {},
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, "解法"),
              h("th", {}, "偵測率"),
              h("th", {}, "偵測時間 ms（最短/平均/最長）"),
              h("th", {}, `${state.frtMs} ms 內偵測`),
              h("th", {}, "可接受等級"),
              h("th", {}, "判讀")
            )
          ),
          h("tbody", {}, rows)
        )
      )
    )
  );
}

// ---------- RAM March 實驗室 ----------
const marchState = {
  name: "March C−",
  notation: MARCH_LIBRARY["March C−"],
  n: 8,
  cls: "SAF",
  faultIndex: 0,
};
let playTimer = null;

function renderMarch() {
  const notation = h("input", {
    type: "text",
    value: marchState.notation,
    id: "marchNotation",
    oninput: e => {
      marchState.notation = e.target.value;
      clearTimeout(notation.timer);
      notation.timer = setTimeout(updateMarch, 400);
    },
  });
  const algo = h(
    "select",
    {
      id: "marchAlgo",
      onchange: e => {
        marchState.name = e.target.value;
        marchState.notation = MARCH_LIBRARY[e.target.value];
        notation.value = marchState.notation;
        updateMarch();
      },
    },
    Object.keys(MARCH_LIBRARY).map(name =>
      h("option", { value: name, selected: name === marchState.name }, name)
    )
  );
  const size = h(
    "select",
    {
      onchange: e => {
        marchState.n = Number(e.target.value);
        marchState.faultIndex = 0;
        updateMarch();
      },
    },
    [4, 8, 16].map(n =>
      h("option", { value: n, selected: n === marchState.n }, `${n} 格`)
    )
  );
  $("#tab-march").replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h2", {}, "RAM March 實驗室"),
      h(
        "p",
        { class: "hint" },
        "選演算法或直接改記號，覆蓋率會自動重算。一次只注入一個故障，第一次讀錯就算偵測。試試把 March C− 最後的 ⇕(r0) 拿掉。"
      ),
      h(
        "div",
        { class: "params" },
        h("label", { class: "field" }, "演算法", algo),
        h("label", { class: "field" }, "記憶體大小", size)
      ),
      h(
        "label",
        { class: "field" },
        "March 記號（⇑ ⇓ ⇕ 也可寫成 u d b）",
        notation
      )
    ),
    h("div", { id: "marchCoverage" }),
    h("div", { class: "card", id: "stepCard" })
  );
  updateMarch();
}

function updateMarch() {
  const out = $("#marchCoverage");
  let cov;
  try {
    parseMarch(marchState.notation);
    cov = ramCoverage(marchState.notation, { n: marchState.n });
  } catch (err) {
    out.replaceChildren(
      h("p", { class: "notice" }, `記號有誤：${err.message}`)
    );
    return;
  }
  const k = marchOpsPerCell(marchState.notation);
  out.replaceChildren(
    h(
      "div",
      { class: "card" },
      h(
        "h3",
        {},
        `每格 ${k} 次操作（${k}N），${marchState.n} 格共 ${cov.totalOps} 次`
      ),
      h(
        "div",
        { class: "table-wrap" },
        h(
          "table",
          {},
          h(
            "thead",
            {},
            h(
              "tr",
              {},
              h("th", {}, "故障類別"),
              h("th", {}, "抓到 / 全部"),
              h("th", {}, "覆蓋率"),
              h("th", {}, "沒抓到的例子（點一下逐步觀察）")
            )
          ),
          h(
            "tbody",
            {},
            RAM_FAULT_CLASSES.map(cls => {
              const missed = cov[cls].missed;
              const universe = faultUniverse(cls, marchState.n);
              const key = f => JSON.stringify(f);
              const index = f => universe.findIndex(u => key(u) === key(f));
              return h(
                "tr",
                {},
                h("td", {}, RAM_FAULT_LABELS[cls]),
                h("td", {}, `${cov[cls].detected} / ${cov[cls].total}`),
                h("td", {}, pct(cov[cls].rate), bar(cov[cls].rate)),
                h(
                  "td",
                  { class: "small" },
                  missed.length === 0
                    ? h("span", { class: "muted" }, "全部抓到")
                    : missed.slice(0, 3).map(f =>
                        h(
                          "div",
                          {},
                          h(
                            "a",
                            {
                              href: "#step",
                              onclick: e => {
                                e.preventDefault();
                                marchState.cls = cls;
                                marchState.faultIndex = index(f);
                                renderStepCard();
                                $("#stepCard").scrollIntoView?.({
                                  behavior: "smooth",
                                });
                              },
                            },
                            describeRamFault(f)
                          )
                        )
                      ),
                  missed.length > 3
                    ? h("span", { class: "muted" }, `……共 ${missed.length} 個`)
                    : null
                )
              );
            })
          )
        )
      )
    )
  );
  renderStepCard();
}

function renderStepCard() {
  const card = $("#stepCard");
  const universe = faultUniverse(marchState.cls, marchState.n);
  if (marchState.faultIndex >= universe.length) marchState.faultIndex = 0;
  const clsSel = h(
    "select",
    {
      onchange: e => {
        marchState.cls = e.target.value;
        marchState.faultIndex = 0;
        renderStepCard();
      },
    },
    RAM_FAULT_CLASSES.map(c =>
      h(
        "option",
        { value: c, selected: c === marchState.cls },
        RAM_FAULT_LABELS[c]
      )
    )
  );
  const faultSel = h(
    "select",
    {
      id: "stepFault",
      onchange: e => {
        marchState.faultIndex = Number(e.target.value);
        renderStepCard();
      },
    },
    universe.map((f, i) =>
      h(
        "option",
        { value: i, selected: i === marchState.faultIndex },
        describeRamFault(f)
      )
    )
  );
  const view = h("div");
  card.replaceChildren(
    h("h3", {}, "逐步觀察一個故障"),
    h(
      "div",
      { class: "params" },
      h("label", { class: "field" }, "故障類別", clsSel),
      h("label", { class: "field" }, "故障", faultSel)
    ),
    view
  );
  startStepper(view, universe[marchState.faultIndex]);
}

function faultCells(f) {
  if (f.type === "SAF" || f.type === "TF") return [f.cell];
  if (f.type === "AF") return [f.address, f.cell].filter(x => x !== undefined);
  return [f.aggressor, f.victim];
}

function startStepper(view, fault) {
  clearInterval(playTimer);
  let elements;
  try {
    elements = parseMarch(marchState.notation);
  } catch {
    view.replaceChildren(
      h("p", { class: "muted small" }, "記號修正後才能逐步觀察。")
    );
    return;
  }
  const ram = createRam(marchState.n, fault);
  const steps = [];
  elements.forEach((el, e) => {
    for (let i = 0; i < ram.size; i++) {
      const addr = el.order === "down" ? ram.size - 1 - i : i;
      for (const { op, value } of el.ops) {
        let actual;
        if (op === "w") ram.write(addr, value);
        else actual = ram.read(addr);
        steps.push({
          e,
          addr,
          op,
          value,
          actual,
          cells: Array.from(ram.cells),
        });
      }
    }
  });
  const firstError = steps.findIndex(s => s.op === "r" && s.actual !== s.value);
  let k = firstError < 0 ? 0 : firstError;
  const marked = faultCells(fault);
  const body = h("div");
  const playBtn = h("button", { class: "secondary" }, "▶ 自動播放");
  const stop = () => {
    clearInterval(playTimer);
    playTimer = null;
    playBtn.textContent = "▶ 自動播放";
  };
  const draw = () => {
    const s = steps[k];
    const opText =
      s.op === "w"
        ? `寫 ${s.value} 到位址 ${s.addr}`
        : `讀位址 ${s.addr}：期望 ${s.value}、讀到 ${s.actual}${s.actual === s.value ? "" : " ← 偵測！"}`;
    body.replaceChildren(
      h(
        "p",
        {},
        firstError < 0
          ? "這個演算法從頭到尾都沒讀錯，抓不到這個故障。"
          : `第一次讀錯在第 ${firstError + 1} 步（下面先停在這一步）。`
      ),
      h(
        "p",
        { class: "small" },
        `第 ${k + 1} / ${steps.length} 步，元素 ${s.e + 1}：${opText}`
      ),
      h(
        "div",
        { class: "mem-grid" },
        s.cells.map((v, i) =>
          h(
            "div",
            {
              class: [
                "mem-cell",
                i === s.addr ? "mem-active" : "",
                marked.includes(i) ? "mem-fault" : "",
                k === firstError && i === s.addr ? "mem-error" : "",
              ].join(" "),
            },
            h("small", {}, `#${i}`),
            v
          )
        )
      ),
      h(
        "p",
        { class: "muted small" },
        "橘色是故障牽涉的格子，藍框是正在存取的位址。"
      )
    );
  };
  const go = d => {
    k = Math.max(0, Math.min(steps.length - 1, k + d));
    draw();
  };
  playBtn.addEventListener("click", () => {
    if (playTimer) return stop();
    if (k >= steps.length - 1) k = 0;
    playBtn.textContent = "⏸ 暫停";
    playTimer = setInterval(() => {
      if (k >= steps.length - 1) return stop();
      go(1);
    }, 300);
  });
  view.replaceChildren(
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "secondary", onclick: () => (stop(), go(-1)) },
        "上一步"
      ),
      h(
        "button",
        { class: "secondary", onclick: () => (stop(), go(1)) },
        "下一步"
      ),
      playBtn
    ),
    body
  );
  draw();
}

// ---------- 行為規格 ----------
function highlightGherkin(text) {
  const esc = s =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .split("\n")
    .map(line => {
      const t = esc(line);
      if (/^\s*#/.test(line)) return `<span class="cm">${t}</span>`;
      if (/^\s*\|/.test(line)) return `<span class="tbl">${t}</span>`;
      return t
        .replace(
          /^(\s*)(功能|背景|場景大綱|場景|劇本大綱|劇本|例子|假設|當|那麼|而且|並且|但是)(:|\s)/,
          '$1<span class="kw">$2</span>$3'
        )
        .replace(/「([^」]*)」/g, '「<span class="str">$1</span>」');
    })
    .join("\n");
}

async function renderSpec() {
  const panel = $("#tab-spec");
  panel.replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h2", {}, "怎麼用"),
      h(
        "ol",
        {},
        h(
          "li",
          {},
          "選一個 Table H.1 組件（手機在上方的下拉選單），再選 Class B 或 Class C。"
        ),
        h(
          "li",
          {},
          "矩陣只列出那一級要求的故障；不是那一級可接受的手法會變淡，但仍可比較。"
        ),
        h(
          "li",
          {},
          "點故障或格子，動畫會演出故障在記憶體、時脈、封包或訊號上的樣子，以及檢查手法一步步怎麼抓到它、或為什麼漏掉。動畫的每一步都來自同一次模擬。"
        ),
        h(
          "li",
          {},
          "矩陣馬上列出每個故障被每個解法抓到的比例；點故障名稱看各解法的偵測時間、故障反應時間內抓到的比例和一次試驗的過程。"
        ),
        h(
          "li",
          {},
          "每個組件上方的 MCU 方塊圖會標出它的位置，並演出單點失效怎麼一路傳到負載、對安全功能造成什麼後果；「MCU 架構」分頁可以點每個方塊看介紹。"
        ),
        h(
          "li",
          {},
          "「RAM March 實驗室」選演算法或改記號，覆蓋率和逐步觀察會自動更新。"
        ),
        h("li", {}, "網址會記住目前的組件，可以直接把連結傳給學員。")
      )
    ),
    h(
      "div",
      { class: "card" },
      h("h2", {}, "模擬的範圍與簡化"),
      h(
        "ul",
        { class: "small" },
        h(
          "li",
          {},
          "Class B／C 故障模型欄位，以及每個解法屬於哪一級可接受的手法，是依我對 H.11.12 Table H.1 的理解整理，請以你手上的 IEC/UL 60730-1 版本核對。"
        ),
        h(
          "li",
          {},
          "每個組件是小型但有實際行為的模型：記憶體真的存放位元、檢查碼真的重算、時脈真的計數。數字用來說明原理，不是某一顆晶片的實測值。"
        ),
        h(
          "li",
          {},
          "RAM 覆蓋率用位元導向的單故障模擬，結果和 van de Goor 的理論一致；字組導向的資料背景與連結故障還沒有做。"
        ),
        h(
          "li",
          {},
          "偵測時間假設解法照設定週期執行、故障在隨機時間發生；分段 March 假設耦合的兩格在同一段。"
        )
      )
    ),
    h(
      "div",
      { class: "card" },
      h("h2", {}, "行為規格（Gherkin feature files）"),
      h(
        "p",
        { class: "small" },
        "這個模擬器用測試驅動開發（TDD）寫成：先寫下面這些情境，再寫程式讓它們通過。每一個情境同時是自動測試，GitHub Actions 每次修改都會重跑。"
      )
    )
  );
  for (const file of FEATURES) {
    try {
      const res = await fetch(`features/${file}`);
      if (!res.ok) throw new Error(res.status);
      const text = await res.text();
      panel.append(
        h(
          "details",
          { class: "card" },
          h("summary", {}, h("b", {}, file)),
          h("pre", { class: "gherkin", html: highlightGherkin(text) })
        )
      );
    } catch {
      panel.append(h("p", { class: "notice" }, `${file} 讀取失敗。`));
    }
  }
}

// ---------- 分頁 ----------
function switchTab(tab) {
  state.tab = tab;
  clearInterval(playTimer);
  stopPlayer();
  stopPropagation();
  for (const b of document.querySelectorAll(".tabs button"))
    b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false");
  for (const p of document.querySelectorAll(".panel"))
    p.hidden = p.id !== `tab-${tab}`;
  const noSidebar = tab !== "faults";
  document.querySelector(".sidebar").hidden = noSidebar;
  document.querySelector(".layout").classList.toggle("no-sidebar", noSidebar);
  renderSidebar();
  if (tab === "faults") renderFaults();
  if (tab === "mcu") renderMcu();
  if (tab === "march") renderMarch();
  if (tab === "spec") renderSpec();
  writeHash();
}

readHash();
for (const b of document.querySelectorAll(".tabs button"))
  b.addEventListener("click", () => switchTab(b.dataset.tab));
$("#componentSelect").addEventListener("change", e =>
  selectComponent(e.target.value)
);
switchTab(state.tab);
