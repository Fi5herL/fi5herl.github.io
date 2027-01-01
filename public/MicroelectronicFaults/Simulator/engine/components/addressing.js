// 4.3 記憶體定址：16 格記憶體，位址解碼或位址線故障。
import { createRam, describeRamFault } from "../ram-model.js";
import { runMarch, MARCH_LIBRARY } from "../march.js";
import { nextRunAt } from "../schedule.js";
import { frame, fault as faultEvent } from "../anim.js";

const N = 16;
const LINES = 4;

function mappedRam(map) {
  const base = createRam(N);
  return {
    size: N,
    cells: base.cells,
    map,
    read: a => base.read(map(a)),
    write: (a, v) => base.write(map(a), v),
  };
}

function sample(faultId, rng) {
  const a = rng.int(0, N - 1);
  let b = rng.int(0, N - 2);
  if (b >= a) b++;
  switch (faultId) {
    case "afMap":
      return {
        mem: createRam(N, { type: "AF", kind: "map", address: a, cell: b }),
        text: describeRamFault({
          type: "AF",
          kind: "map",
          address: a,
          cell: b,
        }),
      };
    case "afMulti":
      return {
        mem: createRam(N, { type: "AF", kind: "multi", address: a, cell: b }),
        text: describeRamFault({
          type: "AF",
          kind: "multi",
          address: a,
          cell: b,
        }),
      };
    case "afNone": {
      const f = { type: "AF", kind: "none", address: a, read: "bus" };
      return { mem: createRam(N, f), text: describeRamFault(f), cells: [a] };
    }
    case "lineSa0": {
      const k = rng.int(0, LINES - 1);
      return {
        mem: mappedRam(x => x & ~(1 << k)),
        text: `位址線 A${k} 卡 0`,
        cells: [...Array(N).keys()].filter(x => x & (1 << k)),
      };
    }
    case "lineShort": {
      const i = rng.int(0, LINES - 1);
      let j = rng.int(0, LINES - 2);
      if (j >= i) j++;
      const map = x => {
        const w = (x >> i) & (x >> j) & 1;
        return (x & ~(1 << i) & ~(1 << j)) | (w << i) | (w << j);
      };
      return {
        mem: mappedRam(map),
        text: `位址線 A${Math.min(i, j)} 與 A${Math.max(i, j)} 短路（wired-AND）`,
      };
    }
  }
}

// 把每一次讀寫做成動畫格，兩列各 8 格，看位址重疊怎麼讓內容互相覆蓋
function traced(mem, emit, marks) {
  const rows = () => [
    { label: "格 0–7", cells: Array.from(mem.cells.slice(0, 8)) },
    { label: "格 8–15", cells: Array.from(mem.cells.slice(8, 16)) },
  ];
  const pos = a => [Math.floor(a / 8), a % 8];
  const where = a => (mem.map ? mem.map(a) : a);
  return {
    size: mem.size,
    write(a, v) {
      mem.write(a, v);
      frame(emit, {
        rows: rows(),
        marks: { fault: marks, active: [pos(a)] },
        side: [
          { label: "CPU 要寫的位址", value: a },
          { label: "實際寫到的格", value: where(a) },
        ],
        caption: `寫 ${v} 到位址 ${a}${where(a) !== a ? `（實際寫到第 ${where(a)} 格！）` : ""}`,
      });
    },
    read(a) {
      const v = mem.read(a);
      frame(emit, {
        rows: rows(),
        marks: { fault: marks, active: [pos(a)] },
        side: [
          { label: "CPU 要讀的位址", value: a },
          { label: "讀到", value: v },
        ],
        caption: `讀位址 ${a}，讀到 ${v}`,
      });
      return v;
    },
  };
}

function checkerboard(mem) {
  for (const inv of [0, 1]) {
    for (let a = 0; a < N; a++) mem.write(a, (a & 1) ^ inv);
    for (let a = 0; a < N; a++) {
      const expected = (a & 1) ^ inv;
      const actual = mem.read(a);
      if (actual !== expected) return { address: a, expected, actual };
    }
  }
  return null;
}

const PROCEDURES = {
  fill: mem =>
    runMarch(mem, MARCH_LIBRARY["全寫 0 讀 0 再全寫 1 讀 1"]).mismatch,
  checker: checkerboard,
  matsPlus: mem => runMarch(mem, MARCH_LIBRARY["MATS+"]).mismatch,
  marchCminus: mem => runMarch(mem, MARCH_LIBRARY["March C−"]).mismatch,
};

export default {
  id: "4.3",
  name: "記憶體定址",
  group: "記憶體",
  classB: "stuck at（位址線卡住）",
  classC: "DC fault（位址解碼錯誤、位址線短路）",
  model:
    "16 格（4 條位址線）的記憶體。位址解碼故障讓某個位址對到別格、對到兩格或沒有對到；位址線故障會讓一整群位址重疊。",
  params: [{ key: "periodMs", label: "測試週期 ms", default: 100 }],
  faults: [
    {
      id: "afMap",
      name: "位址對到別格",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "位址 a 存取到的是 b 格，a 格本身永遠存取不到。",
    },
    {
      id: "afMulti",
      name: "一個位址同時存取兩格",
      kind: "permanent",
      classes: ["C"],
      desc: "寫位址 a 時 a、b 兩格都被寫入，讀出為兩格的 AND。",
    },
    {
      id: "afNone",
      name: "位址沒有對到任何格",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "位址 a 沒有選到任何格，讀到的是資料匯流排上殘留的上一個值。",
    },
    {
      id: "lineSa0",
      name: "位址線卡 0",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某條位址線卡在 0，一半的位址會和另一半重疊。",
    },
    {
      id: "lineShort",
      name: "兩條位址線短路",
      kind: "permanent",
      classes: ["C"],
      desc: "兩條位址線短路成 AND，部分位址重疊。",
    },
  ],
  solutions: [
    {
      id: "fill",
      classes: ["B"],
      name: "全寫 0 讀 0 再全寫 1 讀 1",
      desc: "{⇑(w0);⇑(r0);⇑(w1);⇑(r1)}：整區填同一個值再讀回。",
      catches: "單元卡住；讀到下拉 0 這類「沒有對到格」的情況。",
      misses: "幾乎所有位址故障：整區都是同一個值，讀到別格也分不出來。",
    },
    {
      id: "checker",
      classes: ["B"],
      name: "棋盤格",
      desc: "偶數位址寫 0、奇數位址寫 1，讀回後再反相一次。",
      catches: "最低位址線 A0 的故障；相鄰格短路。",
      misses: "較高位址線的故障：重疊的兩個位址奇偶相同、值也相同，看不出來。",
    },
    {
      id: "matsPlus",
      classes: ["B", "C"],
      name: "MATS+",
      desc: "{⇕(w0);⇑(r0,w1);⇓(r1,w0)}。",
      catches: "所有位址解碼故障（升序和降序各走一次）。",
      misses: "本身對耦合故障的覆蓋不足。",
    },
    {
      id: "marchCminus",
      classes: ["B", "C"],
      name: "March C−",
      desc: "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇓(r0,w1);⇓(r1,w0);⇕(r0)}。",
      catches: "所有位址解碼與位址線故障，也涵蓋耦合故障。",
      misses: "測試期間以外的暫時性問題；只在測試涵蓋的範圍內有效。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const { mem, text, cells } = sample(fault.id, rng);
    log(`故障：${text}。`);
    faultEvent(emit, `故障：${text}。`);
    const marks = (cells ?? []).map(c => [Math.floor(c / 8), c % 8]);
    if (emit)
      frame(emit, {
        rows: [
          { label: "格 0–7", cells: Array.from(mem.cells.slice(0, 8)) },
          { label: "格 8–15", cells: Array.from(mem.cells.slice(8, 16)) },
        ],
        marks: { fault: marks },
        caption: `故障：${text}${marks.length ? "（橘框是受影響的格）" : ""}。接下來跑「${solution.name}」。`,
        tone: "warn",
      });
    const m = PROCEDURES[solution.id](emit ? traced(mem, emit, marks) : mem);
    const at = nextRunAt(onsetMs, params.periodMs);
    if (m) {
      const t = `t=${at} ms 測試在位址 ${m.address} 讀到 ${m.actual}、應為 ${m.expected} → 偵測。`;
      log(t);
      if (emit)
        frame(emit, {
          rows: [
            { label: "格 0–7", cells: Array.from(mem.cells.slice(0, 8)) },
            { label: "格 8–15", cells: Array.from(mem.cells.slice(8, 16)) },
          ],
          marks: {
            fault: marks,
            bad: [[Math.floor(m.address / 8), m.address % 8]],
          },
          caption: `位址 ${m.address} 應為 ${m.expected}，讀到 ${m.actual} → 偵測！`,
          tone: "bad",
        });
      return { detected: true, latencyMs: at - onsetMs };
    }
    const t = `t=${at} ms 測試跑完，每次讀回都和預期相同 → 沒有偵測。`;
    log(t);
    if (emit)
      frame(emit, {
        rows: [
          { label: "格 0–7", cells: Array.from(mem.cells.slice(0, 8)) },
          { label: "格 8–15", cells: Array.from(mem.cells.slice(8, 16)) },
        ],
        marks: { fault: marks },
        caption:
          "測試跑完，每次讀回都和預期相同：重疊的位址剛好存著一樣的值，看不出來，沒有偵測。",
        tone: "miss",
      });
    return { detected: false };
  },
};
