// 4.2 可變記憶體（RAM）：週期性 March（分段、備份還原）與讀取時的資料保護。
import { createRam, faultUniverse, describeRamFault } from "../ram-model.js";
import { runMarch, parseMarch, MARCH_LIBRARY } from "../march.js";
import { bitsOf, frame, fault as faultEvent } from "../anim.js";
import { scanDetectTime } from "../schedule.js";
import { parity8 } from "../crc.js";

const MARCH = {
  matsPlus: "MATS+",
  marchX: "March X",
  marchCminus: "March C−",
};

function samplePermanent(faultId, rng, n, { victimMax, aggressorMin } = {}) {
  if (faultId === "saf")
    return rng.pick(
      faultUniverse("SAF", n).filter(f => f.cell < (victimMax ?? n))
    );
  if (faultId === "tf")
    return rng.pick(
      faultUniverse("TF", n).filter(f => f.cell < (victimMax ?? n))
    );
  const cls = rng.pick(["CFin", "CFid", "CFst"]);
  let list = faultUniverse(cls, n);
  if (victimMax !== undefined)
    list = list.filter(
      f => f.victim < victimMax && f.aggressor >= aggressorMin
    );
  return rng.pick(list);
}

// 受保護變數：16 個位元格，0–7 是變數 V，8–15 是另一個變數 A。
// 冗餘資訊（同位、反相副本、ECC）放在另一塊沒有故障的記憶體。
function ecc(v) {
  // Hamming(12,8) 的 4 個檢查位元，加 1 個總同位位元（SEC-DED）
  const d = bitsOf(v).reverse();
  const p1 = d[0] ^ d[1] ^ d[3] ^ d[4] ^ d[6];
  const p2 = d[0] ^ d[2] ^ d[3] ^ d[5] ^ d[6];
  const p4 = d[1] ^ d[2] ^ d[3] ^ d[7];
  const p8 = d[4] ^ d[5] ^ d[6] ^ d[7];
  const all = d.reduce((a, b) => a ^ b, 0) ^ p1 ^ p2 ^ p4 ^ p8;
  return [p1, p2, p4, p8, all];
}

// 受保護變數：16 個位元格，0–7 是變數 V，8–15 是另一個變數 A。
// 冗餘資訊（同位、反相副本、ECC）放在另一塊沒有故障的記憶體。
function protectedVariableRun({
  solution,
  f,
  transient,
  rng,
  onsetMs,
  params,
  log,
  emit,
}) {
  const ram = createRam(16, transient ? null : f);
  const writeByte = (base, v) => {
    for (let i = 0; i < 8; i++) ram.write(base + i, (v >> i) & 1);
  };
  const readByte = base => {
    let v = 0;
    for (let i = 0; i < 8; i++) v |= ram.read(base + i) << i;
    return v;
  };
  const cellsByte = base => {
    let v = 0;
    for (let i = 0; i < 8; i++) v |= ram.cells[base + i] << i;
    return v;
  };
  const redundancy = v =>
    solution.id === "parity"
      ? [parity8(v)]
      : solution.id === "inverse"
        ? bitsOf(~v & 0xff)
        : ecc(v);
  const redLabel =
    solution.id === "parity"
      ? "同位位元"
      : solution.id === "inverse"
        ? "反相副本"
        : "ECC 檢查位元";
  const faultMarks = [];
  if (f) {
    const c =
      f.type === "SAF" || f.type === "TF" ? [f.cell] : [f.victim, f.aggressor];
    for (const x of c) faultMarks.push(x < 8 ? [0, 7 - x] : [2, 15 - x]);
  }
  let V = rng.int(0, 255);
  let A = rng.int(0, 255);
  const show = (caption, tone = "info", extra = {}) =>
    frame(emit, {
      rows: [
        { label: "變數 V（記憶體）", cells: bitsOf(cellsByte(0)) },
        { label: redLabel, cells: redundancy(V) },
        { label: "變數 A（記憶體）", cells: bitsOf(cellsByte(8)) },
      ],
      marks: { fault: faultMarks, ...extra },
      side: [
        { label: "V 應該是", value: `0x${V.toString(16).padStart(2, "0")}` },
      ],
      caption,
      tone,
    });
  writeByte(0, V);
  writeByte(8, A);
  show(`應用程式寫入變數 V，同時把${redLabel}存在另一塊記憶體。`);
  const horizon = onsetMs + 2000;
  let flipped = false;
  let shownReads = 0;
  for (let t = onsetMs; t <= horizon; t++) {
    if (transient && !flipped) {
      const bit = rng.int(0, 7);
      ram.cells[bit] ^= 1;
      flipped = true;
      log(
        `t=${t} ms 宇宙射線造成變數 V 的第 ${bit} 位元翻轉（暫時性，格子本身沒壞）。`
      );
      faultEvent(emit, `t=${t} ms 宇宙射線讓 V 的第 ${bit} 位元翻轉。`);
      show(
        `t=${t} ms 宇宙射線讓 V 的第 ${bit} 位元翻轉（格子本身沒壞）。`,
        "warn",
        {
          bad: [[0, 7 - bit]],
        }
      );
    }
    if (t % params.appReadPeriodMs === 0) {
      const got = readByte(0);
      if (got !== V) {
        const diff = got ^ V;
        if (solution.id === "parity" && parity8(got) === parity8(V)) {
          // 偶數個位元錯，同位抓不到
        } else {
          const what =
            solution.id === "parity"
              ? "同位位元不符"
              : solution.id === "inverse"
                ? "和反相副本比對不符"
                : "ECC 症候群不為 0，單一位元錯誤已更正";
          const bad = bitsOf(diff)
            .map((b, c) => (b ? [0, c] : null))
            .filter(Boolean);
          show(
            `t=${t} ms 讀 V 得到 0x${got.toString(16)}，${what} → 偵測！${solution.id === "ecc" ? "（讀出的值已更正回正確值）" : ""}`,
            "bad",
            { bad, activeRows: [0, 1] }
          );
          log(
            `t=${t} ms 讀變數 V 得到 0x${got.toString(16)}，${what}（錯誤位元遮罩 0x${diff.toString(16)}）→ 偵測。`
          );
          return {
            detected: true,
            latencyMs: t - onsetMs,
            corrected: solution.id === "ecc",
          };
        }
      }
      if (shownReads < 4) {
        shownReads++;
        show(`t=${t} ms 讀 V 並檢查${redLabel}：一致 ✓`, "info", {
          activeRows: [0, 1],
        });
      }
    }
    if (t % params.appWritePeriodMs === 0) {
      V = rng.int(0, 255);
      writeByte(0, V);
      if (shownReads < 8)
        show(`t=${t} ms 應用程式寫入新的 V（${redLabel}一起更新）。`);
    }
    // 另一個變數 A 更新得很頻繁（例如計數器），每次讀取週期都改寫
    if (t % params.appReadPeriodMs === 0) {
      A = rng.int(0, 255);
      writeByte(8, A);
    }
  }
  log(`觀察 2000 ms，讀到的值都和冗餘資訊一致 → 沒有偵測。`);
  show("觀察 2000 ms，讀到的值都和冗餘資訊一致 → 沒有偵測。", "miss");
  return { detected: false };
}

export default {
  id: "4.2",
  name: "可變記憶體（RAM）",
  group: "記憶體",
  classB: "DC fault",
  classC: "DC fault 與動態交叉耦合",
  model:
    "March 解法：RAM 分段，每段先備份、跑 March、再還原，每隔一段時間測一段；故障格與耦合的另一格假設在同一段。資料保護解法：應用程式每 50 ms 寫一次受保護變數 V、每 5 ms 讀一次並檢查；另一個變數 A 每 5 ms 改寫一次，耦合故障的另一格在 A 裡。",
  params: [
    { key: "ramBytes", label: "RAM 位元組", default: 1024 },
    { key: "segmentBytes", label: "每段位元組", default: 32 },
    { key: "segmentPeriodMs", label: "每段間隔 ms", default: 10 },
    { key: "appReadPeriodMs", label: "變數讀取週期 ms", default: 5 },
    { key: "appWritePeriodMs", label: "變數寫入週期 ms", default: 50 },
  ],
  faults: [
    {
      id: "saf",
      name: "單元卡住",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某一格永遠是 0 或 1（SAF）。",
    },
    {
      id: "tf",
      name: "轉態故障",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某一格只能從 0 變 1、或只能從 1 變 0 其中一種失效（TF）。",
    },
    {
      id: "cf",
      name: "耦合故障",
      kind: "permanent",
      classes: ["C"],
      desc: "寫某一格（或某一格處在某個狀態）時，另一格被改掉（CFin、CFid、CFst 隨機一種）。",
    },
    {
      id: "seu",
      name: "暫時性位元翻轉",
      kind: "transient",
      classes: ["C"],
      desc: "宇宙射線或雜訊讓一個正在使用中的變數翻一個位元，格子本身沒有壞（soft error）。",
    },
  ],
  solutions: [
    {
      id: "matsPlus",
      classes: ["B"],
      name: "週期性 MATS+",
      desc: "{⇕(w0);⇑(r0,w1);⇓(r1,w0)}，5N。",
      catches: "單元卡住、位址解碼故障。",
      misses:
        "一半的轉態故障（1→0 之後沒有再讀）、大部分耦合故障、暫時性翻轉。",
    },
    {
      id: "marchX",
      classes: ["B"],
      name: "週期性 March X",
      desc: "{⇕(w0);⇑(r0,w1);⇓(r1,w0);⇕(r0)}，6N。",
      catches: "單元卡住、轉態故障、位址解碼、反相耦合。",
      misses: "部分冪等耦合與狀態耦合、暫時性翻轉。",
    },
    {
      id: "marchCminus",
      classes: ["B", "C"],
      name: "週期性 March C−",
      desc: "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇓(r0,w1);⇓(r1,w0);⇕(r0)}，10N。",
      catches:
        "單元卡住、轉態故障、位址解碼、所有不連結的耦合故障（Class C 的動態耦合）。",
      misses:
        "兩次測試之間發生的暫時性翻轉（測試先備份，翻掉的值被原封不動還原）；分段太大時一輪太久。",
    },
    {
      id: "parity",
      classes: ["B"],
      name: "位元組同位檢查",
      desc: "每個受保護位元組多存一個同位位元，讀取時檢查。",
      catches: "讀取時的單一位元錯誤，包括暫時性翻轉。",
      misses: "偶數個位元同時錯；只保護有加同位的資料；不會更正。",
    },
    {
      id: "inverse",
      classes: ["B", "C"],
      name: "反相雙重存放",
      desc: "重要變數另存一份反相副本，讀取時兩份比對。",
      catches: "變數的任何位元錯誤，包括暫時性翻轉。",
      misses:
        "只保護有做雙重存放的變數；兩份放在同一條會一起壞的位址線上時會漏。",
    },
    {
      id: "ecc",
      classes: ["B", "C"],
      name: "ECC（SEC-DED）",
      desc: "硬體 ECC：可更正單一位元、偵測兩個位元錯誤。",
      catches: "單一位元錯誤（並更正）、兩個位元錯誤。",
      misses:
        "三個以上位元錯誤可能被誤更正；要確認 ECC 錯誤有回報到軟體並處理。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const transient = fault.id === "seu";
    if (MARCH[solution.id]) {
      const name = MARCH[solution.id];
      if (transient) {
        if (emit) {
          const app = rng.bytes(1)[0];
          const bit = 3;
          const bad = app ^ (1 << bit);
          const row = (label, v) => ({ label, cells: bitsOf(v) });
          frame(emit, {
            rows: [row("這一段的資料", app)],
            caption: "RAM 裡這一段放著應用程式正在用的資料。",
          });
          faultEvent(emit, `t=${onsetMs} ms 宇宙射線讓資料翻了一個位元。`);
          frame(emit, {
            rows: [row("這一段的資料", bad)],
            marks: { bad: [[0, 7 - bit]] },
            caption: `t=${onsetMs} ms 宇宙射線讓第 ${bit} 位元翻轉，格子本身沒有壞。`,
            tone: "warn",
          });
          frame(emit, {
            rows: [row("這一段的資料", bad), row("備份區", bad)],
            marks: {
              bad: [
                [0, 7 - bit],
                [1, 7 - bit],
              ],
              activeRows: [1],
            },
            caption: `輪到測這一段：先把資料備份起來（錯的值也一起被備份）。`,
          });
          frame(emit, {
            rows: [row("這一段（測試中）", 0), row("備份區", bad)],
            marks: { activeRows: [0], bad: [[1, 7 - bit]] },
            caption: `跑 ${name}：寫 0、讀 0……格子是好的，每次讀都正確 ✓`,
          });
          frame(emit, {
            rows: [row("這一段（測試中）", 0xff), row("備份區", bad)],
            marks: { activeRows: [0], bad: [[1, 7 - bit]] },
            caption: `寫 1、讀 1……還是全部正確 ✓，${name} 判定這一段沒有問題。`,
          });
          frame(emit, {
            rows: [row("這一段的資料", bad), row("備份區", bad)],
            marks: {
              bad: [
                [0, 7 - bit],
                [1, 7 - bit],
              ],
              activeRows: [0],
            },
            caption: `還原：把備份寫回去，錯誤的值被原封不動放回來。March 測的是格子，不是內容，所以沒有偵測。`,
            tone: "miss",
          });
        }
        log(
          `t=${onsetMs} ms 使用中的變數翻了一個位元。下一次測試這一段時先備份（連同錯誤的值）、跑 ${name}（格子正常，通過）、再還原 → 錯誤被原封不動放回去，沒有偵測。`
        );
        return { detected: false };
      }
      const f = samplePermanent(fault.id, rng, 8);
      const res = runMarch(createRam(8, f), MARCH_LIBRARY[name]);
      log(`故障：${describeRamFault(f)}。`);
      if (emit) marchFrames(emit, f, name);
      if (!res.mismatch) {
        log(`${name} 跑完每次讀都和預期相同 → 沒有偵測。`);
        return { detected: false };
      }
      const at = scanDetectTime(onsetMs, {
        unitIndex: rng.int(0, params.ramBytes - 1),
        units: params.ramBytes,
        unitsPerSlice: params.segmentBytes,
        slicePeriodMs: params.segmentPeriodMs,
      });
      const m = res.mismatch;
      log(
        `t=${at} ms 測到這一段：第 ${m.element + 1} 個 March 元素在位址 ${m.address} 讀到 ${m.actual}、應為 ${m.expected} → 偵測。`
      );
      return { detected: true, latencyMs: at - onsetMs };
    }
    const f = transient
      ? null
      : samplePermanent(fault.id, rng, 16, { victimMax: 8, aggressorMin: 8 });
    if (f) {
      log(
        `故障：${describeRamFault(f)}（0–7 格是受保護變數 V，8–15 格是另一個變數 A）。`
      );
      faultEvent(
        emit,
        `故障：${describeRamFault(f)}（0–7 格是 V，8–15 格是 A）。`
      );
    }
    return protectedVariableRun({
      solution,
      f,
      transient,
      rng,
      onsetMs,
      params,
      log,
      emit,
    });
  },
};

// 把 March 的每一步做成動畫格：8 格記憶體，看故障怎麼改變內容、哪一次讀取露出馬腳
function marchFrames(emit, f, name) {
  const ram = createRam(8, f);
  const marked =
    f.type === "SAF" || f.type === "TF"
      ? [f.cell]
      : f.type === "AF"
        ? [f.address, f.cell]
        : [f.aggressor, f.victim];
  const fm = marked.filter(x => x !== undefined).map(x => [0, x]);
  faultEvent(emit, `故障：${describeRamFault(f)}。`);
  frame(emit, {
    rows: [{ label: "記憶體格", cells: Array.from(ram.cells) }],
    marks: { fault: fm },
    caption: `故障：${describeRamFault(f)}（橘框）。接下來一步一步跑 ${name}。`,
    tone: "warn",
  });
  const els = parseMarch(MARCH_LIBRARY[name]);
  const arrow = { up: "⇑", down: "⇓", any: "⇕" };
  for (let e = 0; e < els.length; e++) {
    const el = els[e];
    const label = `${arrow[el.order]}(${el.ops.map(o => o.op + o.value).join(",")})`;
    for (let i = 0; i < 8; i++) {
      const a = el.order === "down" ? 7 - i : i;
      for (const { op, value } of el.ops) {
        let caption;
        let tone = "info";
        let bad = [];
        if (op === "w") {
          ram.write(a, value);
          caption = `元素 ${e + 1} ${label}：寫 ${value} 到位址 ${a}`;
        } else {
          const actual = ram.read(a);
          if (actual !== value) {
            caption = `元素 ${e + 1} ${label}：讀位址 ${a}，應為 ${value}，讀到 ${actual} → 偵測！`;
            tone = "bad";
            bad = [[0, a]];
          } else
            caption = `元素 ${e + 1} ${label}：讀位址 ${a}，讀到 ${actual} ✓`;
        }
        frame(emit, {
          rows: [{ label: "記憶體格", cells: Array.from(ram.cells) }],
          marks: { fault: fm, active: [[0, a]], bad },
          side: [{ label: "March 元素", value: `${e + 1}/${els.length}` }],
          caption,
          tone,
        });
        if (tone === "bad") return;
      }
    }
  }
  frame(emit, {
    rows: [{ label: "記憶體格", cells: Array.from(ram.cells) }],
    marks: { fault: fm },
    caption: `${name} 跑完，每一次讀都和預期相同：這個故障沒有被抓到。`,
    tone: "miss",
  });
}
