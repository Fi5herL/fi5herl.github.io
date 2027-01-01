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
} from "./engine/index.js";

const FEATURES = [
  "01_catalog.feature",
  "02_ram_march.feature",
  "03_memory_components.feature",
  "04_cpu.feature",
  "05_interrupt_clock.feature",
  "06_datapath_comm.feature",
  "07_io_analog_monitor.feature",
  "08_timeline.feature",
];

const state = {
  tab: "experiment",
  componentId: "4.2",
  faultId: null,
  solutionIds: null,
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
  if (p.get("tab")) state.tab = p.get("tab");
  if (p.get("c") && getComponent(p.get("c"))) state.componentId = p.get("c");
}

function writeHash() {
  const p = new URLSearchParams({ tab: state.tab, c: state.componentId });
  history.replaceState(null, "", `#${p}`);
}

function component() {
  return getComponent(state.componentId);
}

function selectComponent(id) {
  state.componentId = id;
  state.faultId = null;
  state.solutionIds = null;
  state.params = {};
  renderSidebar();
  renderTab();
  writeHash();
}

// ---------- 側欄 ----------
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
}

function componentHeader(c) {
  return h(
    "div",
    { class: "card comp-head" },
    h("h2", {}, `${c.id}　${c.name}`),
    h(
      "div",
      { class: "chips" },
      h("span", { class: "chip chip-b" }, `Class B：${c.classB}`),
      h("span", { class: "chip chip-b" }, `Class C：${c.classC}`)
    ),
    h("p", { class: "muted small" }, c.model)
  );
}

// ---------- 故障實驗 ----------
function renderExperiment() {
  const c = component();
  const panel = $("#tab-experiment");
  if (!state.faultId) state.faultId = c.faults[0].id;
  if (!state.solutionIds) state.solutionIds = c.solutions.map(s => s.id);
  const params = { ...defaultParams(c), ...state.params };

  const faultCards = c.faults.map(f =>
    h(
      "label",
      { class: "option" },
      h("input", {
        type: "radio",
        name: "fault",
        value: f.id,
        checked: f.id === state.faultId,
        onchange: () => (state.faultId = f.id),
      }),
      h(
        "div",
        {},
        h("div", { class: "title" }, f.name),
        h(
          "div",
          { class: "chips" },
          h(
            "span",
            { class: f.kind === "transient" ? "chip chip-t" : "chip" },
            f.kind === "transient" ? "暫時性" : "永久性"
          ),
          h("span", { class: "chip" }, `Class ${f.classes.join("/")}`)
        ),
        h("div", { class: "desc" }, f.desc)
      )
    )
  );

  const solutionCards = c.solutions.map(s =>
    h(
      "label",
      { class: "option" },
      h("input", {
        type: "checkbox",
        value: s.id,
        checked: state.solutionIds.includes(s.id),
        onchange: e => {
          const set = new Set(state.solutionIds);
          if (e.target.checked) set.add(s.id);
          else set.delete(s.id);
          state.solutionIds = c.solutions
            .map(x => x.id)
            .filter(id => set.has(id));
        },
      }),
      h(
        "div",
        {},
        h("div", { class: "title" }, s.name),
        h("div", { class: "desc" }, s.desc)
      )
    )
  );

  const paramFields = (c.params ?? []).map(p =>
    h(
      "label",
      { class: "field" },
      p.label,
      h("input", {
        type: "number",
        min: "1",
        value: params[p.key],
        onchange: e => (state.params[p.key] = Number(e.target.value)),
      })
    )
  );
  const commonFields = [
    ["故障反應時間 ms", "frtMs"],
    ["隨機試驗次數", "trials"],
    ["亂數種子", "seed"],
  ].map(([label, key]) =>
    h(
      "label",
      { class: "field" },
      label,
      h("input", {
        type: "number",
        min: "1",
        value: state[key],
        onchange: e => (state[key] = Number(e.target.value)),
      })
    )
  );

  const results = h("div", { id: "results" });
  panel.replaceChildren(
    componentHeader(c),
    h(
      "div",
      { class: "grid-2" },
      h("div", { class: "card" }, h("h3", {}, "1. 注入哪一種故障"), faultCards),
      h(
        "div",
        { class: "card" },
        h("h3", {}, "2. 用哪些解法偵測"),
        solutionCards
      )
    ),
    h(
      "div",
      { class: "card" },
      h("h3", {}, "3. 參數"),
      h("div", { class: "params" }, paramFields, commonFields),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "primary", onclick: () => runExperiment(results) },
          "執行模擬"
        ),
        h(
          "span",
          { class: "muted small" },
          "故障在隨機時間、隨機位置發生，每個解法照週期執行；統計多次試驗的偵測率與偵測時間。"
        )
      )
    ),
    results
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

function runExperiment(target) {
  const c = component();
  const fault = c.faults.find(f => f.id === state.faultId);
  if (!state.solutionIds.length) {
    target.replaceChildren(h("p", { class: "notice" }, "請至少選一個解法。"));
    return;
  }
  const rows = state.solutionIds.map(sid => {
    const s = c.solutions.find(x => x.id === sid);
    const r = evaluate(c.id, fault.id, sid, {
      trials: state.trials,
      seed: state.seed,
      params: state.params,
      frtMs: state.frtMs,
    });
    const one = simulate(c.id, fault.id, sid, {
      seed: state.seed,
      params: state.params,
    });
    return h(
      "tr",
      {},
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
          { class: "log" },
          h("summary", {}, "看一次試驗的過程"),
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
      h("td", {}, verdict(r, state.frtMs))
    );
  });
  target.replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h3", {}, `結果：${fault.name}（${state.trials} 次隨機試驗）`),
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
              h("th", {}, "判讀")
            )
          ),
          h("tbody", {}, rows)
        )
      )
    )
  );
}

// ---------- 覆蓋矩陣 ----------
function renderMatrix() {
  const c = component();
  const panel = $("#tab-matrix");
  const out = h("div");
  panel.replaceChildren(
    componentHeader(c),
    h(
      "div",
      { class: "card" },
      h("h3", {}, "這個組件所有故障 × 所有解法"),
      h(
        "p",
        { class: "muted small" },
        "每一格是偵測率（100 次隨機試驗，參數用預設值）。點一格會跳到故障實驗，看詳細過程。"
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "primary", onclick: () => fillMatrix(c, out) },
          "產生覆蓋矩陣"
        )
      ),
      out
    )
  );
  fillMatrix(c, out);
}

function fillMatrix(c, out) {
  const m = coverageMatrix(c.id, { trials: 100, seed: state.seed });
  const cls = r =>
    !r.applicable
      ? "cell cell-na"
      : r.detectionRate === 1
        ? "cell cell-good"
        : r.detectionRate === 0
          ? "cell cell-bad"
          : "cell cell-warn";
  out.replaceChildren(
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
            m.solutions.map(s => h("th", {}, s.name))
          )
        ),
        h(
          "tbody",
          {},
          m.faults.map(f =>
            h(
              "tr",
              {},
              h(
                "th",
                {},
                f.name,
                f.kind === "transient"
                  ? h("span", { class: "chip chip-t" }, "暫時性")
                  : null
              ),
              m.solutions.map(s => {
                const r = m.cells[f.id][s.id];
                return h(
                  "td",
                  {
                    class: cls(r),
                    title: "看詳細過程",
                    onclick: () => {
                      state.faultId = f.id;
                      state.solutionIds = [s.id];
                      switchTab("experiment");
                      runExperiment($("#results"));
                    },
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

// ---------- RAM March 實驗室 ----------
const marchState = {
  name: "March C−",
  notation: MARCH_LIBRARY["March C−"],
  n: 8,
};

function renderMarch() {
  const panel = $("#tab-march");
  const notation = h("input", {
    type: "text",
    value: marchState.notation,
    size: "60",
    onchange: e => (marchState.notation = e.target.value),
  });
  const select = h(
    "select",
    {
      onchange: e => {
        marchState.name = e.target.value;
        marchState.notation = MARCH_LIBRARY[e.target.value];
        notation.value = marchState.notation;
      },
    },
    Object.keys(MARCH_LIBRARY).map(name =>
      h("option", { value: name, selected: name === marchState.name }, name)
    )
  );
  const size = h(
    "select",
    { onchange: e => (marchState.n = Number(e.target.value)) },
    [4, 8, 16].map(n =>
      h("option", { value: n, selected: n === marchState.n }, `${n} 格`)
    )
  );
  const out = h("div");
  panel.replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h2", {}, "RAM March 實驗室"),
      h(
        "p",
        { class: "muted small" },
        "一次只注入一個故障，跑完整個 March 演算法，第一次讀錯就算偵測。故障全集包含 SAF、TF、AF（沒對到、對到別格、對到兩格）與 CFin、CFid、CFst 的每一種組合。可以直接修改記號測試自己寫的演算法，例如把 March C− 最後的 ⇕(r0) 拿掉看看。"
      ),
      h(
        "div",
        { class: "params" },
        h("label", { class: "field" }, "演算法", select),
        h("label", { class: "field" }, "記憶體大小", size)
      ),
      h(
        "label",
        { class: "field" },
        "March 記號（⇑ ⇓ ⇕ 也可寫成 u d b）",
        notation
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "primary", onclick: () => runMarchLab(out) },
          "計算覆蓋率"
        )
      )
    ),
    out
  );
  runMarchLab(out);
}

function runMarchLab(out) {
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
  const rows = RAM_FAULT_CLASSES.map(cls =>
    h(
      "tr",
      {},
      h("td", {}, RAM_FAULT_LABELS[cls]),
      h("td", {}, `${cov[cls].detected} / ${cov[cls].total}`),
      h("td", {}, pct(cov[cls].rate), bar(cov[cls].rate)),
      h(
        "td",
        { class: "small muted" },
        cov[cls].missed.slice(0, 4).map(describeRamFault).join("；") +
          (cov[cls].missed.length > 4
            ? `……等 ${cov[cls].missed.length} 個`
            : "")
      )
    )
  );
  const stepper = h("div");
  out.replaceChildren(
    h(
      "div",
      { class: "card" },
      h(
        "h3",
        {},
        `每格 ${marchOpsPerCell(marchState.notation)} 次操作（${marchOpsPerCell(marchState.notation)}N），${marchState.n} 格共 ${cov.totalOps} 次`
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
              h("th", {}, "沒抓到的例子")
            )
          ),
          h("tbody", {}, rows)
        )
      )
    ),
    h(
      "div",
      { class: "card" },
      h("h3", {}, "逐步觀察一個故障"),
      faultPicker(stepper),
      stepper
    )
  );
}

function faultPicker(stepper) {
  const clsSel = h(
    "select",
    {},
    RAM_FAULT_CLASSES.map(c => h("option", { value: c }, RAM_FAULT_LABELS[c]))
  );
  const faultSel = h("select");
  const fill = () => {
    const list = faultUniverse(clsSel.value, marchState.n);
    faultSel.replaceChildren(
      ...list.map((f, i) => h("option", { value: i }, describeRamFault(f)))
    );
  };
  clsSel.addEventListener("change", fill);
  fill();
  return h(
    "div",
    { class: "params" },
    h("label", { class: "field" }, "故障類別", clsSel),
    h("label", { class: "field" }, "故障", faultSel),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          class: "secondary",
          onclick: () => {
            const f = faultUniverse(clsSel.value, marchState.n)[
              Number(faultSel.value)
            ];
            startStepper(stepper, f);
          },
        },
        "開始逐步執行"
      )
    )
  );
}

function faultCells(f) {
  if (!f) return [];
  if (f.type === "SAF" || f.type === "TF") return [f.cell];
  if (f.type === "AF") return [f.address, f.cell].filter(x => x !== undefined);
  return [f.aggressor, f.victim];
}

function startStepper(stepper, fault) {
  const elements = parseMarch(marchState.notation);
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
  let k = 0;
  const marked = faultCells(fault);
  const view = h("div");
  const draw = () => {
    const s = steps[k];
    const grid = h(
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
    );
    const opText =
      s.op === "w"
        ? `寫 ${s.value} 到位址 ${s.addr}`
        : `讀位址 ${s.addr}：期望 ${s.value}、讀到 ${s.actual}${s.actual === s.value ? "" : " ← 偵測！"}`;
    view.replaceChildren(
      h(
        "p",
        {},
        `故障：${describeRamFault(fault)}。`,
        firstError < 0
          ? "這個演算法從頭到尾都沒讀錯，抓不到這個故障。"
          : `第一次讀錯在第 ${firstError + 1} 步。`
      ),
      h(
        "p",
        { class: "small" },
        `第 ${k + 1} / ${steps.length} 步，元素 ${s.e + 1}：${opText}`
      ),
      grid,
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
  stepper.replaceChildren(
    h(
      "div",
      { class: "actions" },
      h("button", { class: "secondary", onclick: () => go(-1) }, "上一步"),
      h("button", { class: "secondary", onclick: () => go(1) }, "下一步"),
      h(
        "button",
        { class: "secondary", onclick: () => go(marchState.n) },
        `前進 ${marchState.n} 步`
      ),
      h(
        "button",
        {
          class: "secondary",
          onclick: () => {
            k = firstError < 0 ? steps.length - 1 : firstError;
            draw();
          },
        },
        "跳到第一次讀錯"
      )
    ),
    view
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
      h("h2", {}, "行為規格（Gherkin feature files）"),
      h(
        "p",
        { class: "small" },
        "這個模擬器用測試驅動開發（TDD）寫成：先寫下面這些情境，再寫程式讓它們通過。每一個情境同時是自動測試，GitHub Actions 每次修改都會重跑。表格裡的數字就是模擬器必須算出的結果，例如 March C− 缺最後一步讀取時，冪等耦合只剩 87.5%。"
      ),
      h("p", { class: "muted small" }, "載入中……")
    )
  );
  const blocks = [];
  for (const file of FEATURES) {
    try {
      const res = await fetch(`features/${file}`);
      if (!res.ok) throw new Error(res.status);
      const text = await res.text();
      blocks.push(
        h(
          "details",
          { class: "card" },
          h("summary", {}, h("b", {}, file)),
          h("pre", { class: "gherkin", html: highlightGherkin(text) })
        )
      );
    } catch {
      blocks.push(h("p", { class: "notice" }, `${file} 讀取失敗。`));
    }
  }
  panel.lastChild.lastChild.remove();
  panel.append(...blocks);
}

// ---------- 說明 ----------
function renderAbout() {
  $("#tab-about").replaceChildren(
    h(
      "div",
      { class: "card" },
      h("h2", {}, "怎麼用"),
      h(
        "ol",
        {},
        h("li", {}, "左邊選一個 Table H.1 組件。"),
        h(
          "li",
          {},
          "「故障實驗」選一種故障、勾選要比較的解法，按「執行模擬」。"
        ),
        h(
          "li",
          {},
          "看每個解法的偵測率、偵測時間，以及在故障反應時間內抓到的比例；展開「看一次試驗的過程」可以看到故障怎麼發生、解法在哪一刻抓到或為什麼沒抓到。"
        ),
        h("li", {}, "「覆蓋矩陣」一次看完整個組件所有故障與解法的組合。"),
        h(
          "li",
          {},
          "「RAM March 實驗室」可以輸入任何 March 記號，看它對每一類記憶體故障的覆蓋率，並逐步觀察單一故障。"
        )
      ),
      h(
        "p",
        { class: "small" },
        "網址會記住目前的分頁和組件，可以直接把連結傳給學員。"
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
          "Class B／C 故障模型欄位是依標準內容整理的摘要，請以你手上的 IEC/UL 60730-1 版本核對。"
        ),
        h(
          "li",
          {},
          "每個組件用一個小型但有實際行為的模型：記憶體真的存放位元、檢查碼真的重算、時脈真的計數。數字是這個模型算出來的，用來說明原理，不是某一顆晶片的實測值。"
        ),
        h(
          "li",
          {},
          "RAM 的 March 覆蓋率用位元導向的單故障模擬，結果和 van de Goor 的理論一致（MATS+ 抓 SAF 與 AF、March X 再加 TF 與 CFin、March C− 抓全部不連結的耦合故障）。字組導向的資料背景、連結故障（linked faults）還沒有做。"
        ),
        h(
          "li",
          {},
          "偵測時間假設解法照設定的週期執行、故障在隨機時間發生；分段 March 假設耦合的兩格在同一段。"
        )
      )
    )
  );
}

// ---------- 分頁 ----------
function switchTab(tab) {
  state.tab = tab;
  for (const b of document.querySelectorAll(".tabs button"))
    b.setAttribute("aria-selected", b.dataset.tab === tab ? "true" : "false");
  for (const p of document.querySelectorAll(".panel"))
    p.hidden = p.id !== `tab-${tab}`;
  const noSidebar = tab === "march" || tab === "spec" || tab === "about";
  document.querySelector(".sidebar").hidden = noSidebar;
  document.querySelector(".layout").classList.toggle("no-sidebar", noSidebar);
  renderTab();
  writeHash();
}

function renderTab() {
  if (state.tab === "experiment") renderExperiment();
  if (state.tab === "matrix") renderMatrix();
  if (state.tab === "march") renderMarch();
  if (state.tab === "spec") renderSpec();
  if (state.tab === "about") renderAbout();
}

readHash();
for (const b of document.querySelectorAll(".tabs button"))
  b.addEventListener("click", () => switchTab(b.dataset.tab));
renderSidebar();
switchTab(state.tab);
