// 4.3 記憶體定址：16 格記憶體，位址解碼或位址線故障。
import { createRam, describeRamFault } from "../ram-model.js";
import { runMarch, MARCH_LIBRARY } from "../march.js";
import { nextRunAt } from "../schedule.js";

const N = 16;
const LINES = 4;

function mappedRam(map) {
  const base = createRam(N);
  return {
    size: N,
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
      return { mem: createRam(N, f), text: describeRamFault(f) };
    }
    case "lineSa0": {
      const k = rng.int(0, LINES - 1);
      return { mem: mappedRam(x => x & ~(1 << k)), text: `位址線 A${k} 卡 0` };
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
      name: "全寫 0 讀 0 再全寫 1 讀 1",
      desc: "{⇑(w0);⇑(r0);⇑(w1);⇑(r1)}：整區填同一個值再讀回。",
      catches: "單元卡住；讀到下拉 0 這類「沒有對到格」的情況。",
      misses: "幾乎所有位址故障：整區都是同一個值，讀到別格也分不出來。",
    },
    {
      id: "checker",
      name: "棋盤格",
      desc: "偶數位址寫 0、奇數位址寫 1，讀回後再反相一次。",
      catches: "最低位址線 A0 的故障；相鄰格短路。",
      misses: "較高位址線的故障：重疊的兩個位址奇偶相同、值也相同，看不出來。",
    },
    {
      id: "matsPlus",
      name: "MATS+",
      desc: "{⇕(w0);⇑(r0,w1);⇓(r1,w0)}。",
      catches: "所有位址解碼故障（升序和降序各走一次）。",
      misses: "本身對耦合故障的覆蓋不足。",
    },
    {
      id: "marchCminus",
      name: "March C−",
      desc: "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇓(r0,w1);⇓(r1,w0);⇕(r0)}。",
      catches: "所有位址解碼與位址線故障，也涵蓋耦合故障。",
      misses: "測試期間以外的暫時性問題；只在測試涵蓋的範圍內有效。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log }) {
    const { mem, text } = sample(fault.id, rng);
    log(`故障：${text}。`);
    const m = PROCEDURES[solution.id](mem);
    const at = nextRunAt(onsetMs, params.periodMs);
    if (m) {
      log(
        `t=${at} ms 測試在位址 ${m.address} 讀到 ${m.actual}、應為 ${m.expected} → 偵測。`
      );
      return { detected: true, latencyMs: at - onsetMs };
    }
    log(`t=${at} ms 測試跑完，每次讀回都和預期相同 → 沒有偵測。`);
    return { detected: false };
  },
};
