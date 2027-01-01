// 1.2 指令解碼與執行：8 位元 ALU。
import { nextRunAt } from "../schedule.js";
import { hex } from "../crc.js";
import { bitsOf, frame, fault as faultEvent } from "../anim.js";

const OPS = ["ADD", "SUB", "AND", "OR", "XOR", "SHL", "CMP"];

function add(a, b, brokenCarryBit = -1) {
  let r = 0;
  let c = 0;
  for (let i = 0; i < 8; i++) {
    if (i === brokenCarryBit) c = 0;
    const s = ((a >> i) & 1) + ((b >> i) & 1) + c;
    r |= (s & 1) << i;
    c = s >> 1;
  }
  return { r, c };
}

function exec(op, a, b, fault) {
  let real = op;
  if (fault?.type === "decode" && fault.from === op) real = fault.to;
  let r;
  let c = 0;
  switch (real) {
    case "ADD": {
      const s = add(a, b, fault?.type === "carry" ? fault.bit : -1);
      r = s.r;
      c = s.c;
      break;
    }
    case "SUB":
    case "CMP":
      r = (a - b) & 0xff;
      c = a < b ? 1 : 0;
      break;
    case "AND":
      r = a & b;
      break;
    case "OR":
      r = a | b;
      break;
    case "XOR":
      r = a ^ b;
      break;
    case "SHL":
      r = (a << 1) & 0xff;
      c = (a >> 7) & 1;
      break;
  }
  let z = r === 0 ? 1 : 0;
  if (fault?.type === "flagZ") z = 0;
  // CMP 只更新旗標，不寫回結果（被解碼成別的指令時就會寫回）
  return real === "CMP" ? { r: null, z, c } : { r, z, c };
}

const same = (x, y) => x.r === y.r && x.z === y.z && x.c === y.c;

const SUBSET = [
  ["ADD", 0x12, 0x34],
  ["SUB", 0x50, 0x20],
  ["CMP", 0x05, 0x05],
];
const VECTORS = [
  [0xff, 0x01],
  [0x55, 0xaa],
  [0xaa, 0x55],
  [0x0f, 0xf0],
  [0x80, 0x80],
  [0x00, 0x00],
  [0x12, 0x34],
  [0x01, 0xff],
];
const FULL = OPS.flatMap(op => VECTORS.map(([a, b]) => [op, a, b]));

function sampleFault(id, rng) {
  if (id === "decode") {
    const from = rng.pick(OPS);
    const to = rng.pick(OPS.filter(o => o !== from));
    return { type: "decode", from, to };
  }
  if (id === "carry") return { type: "carry", bit: rng.int(1, 7) };
  return { type: "flagZ" };
}

const describe = f =>
  f.type === "decode"
    ? `${f.from} 被解碼成 ${f.to}`
    : f.type === "carry"
      ? `加法進位進不了第 ${f.bit} 位`
      : "零旗標 Z 永遠是 0";

export default {
  id: "1.2",
  name: "指令解碼與執行",
  group: "CPU",
  classB: "—（Class B 不要求）",
  classC: "錯誤的解碼與執行",
  model:
    "8 位元 ALU，指令 ADD、SUB、AND、OR、XOR、SHL、CMP，旗標 Z、C。應用程式每 1 ms 執行一個隨機指令。",
  params: [
    { key: "periodMs", label: "指令自測週期 ms", default: 10 },
    { key: "horizonMs", label: "鎖步觀察時間 ms", default: 1000 },
  ],
  faults: [
    {
      id: "decode",
      name: "指令被解碼成另一個指令",
      kind: "permanent",
      classes: ["C"],
      desc: "某個操作碼被錯誤解碼，執行成另一個指令。",
    },
    {
      id: "carry",
      name: "加法進位鏈斷一位",
      kind: "permanent",
      classes: ["C"],
      desc: "ADD 的進位進不了某一位，只在那一位有進位時才會算錯。",
    },
    {
      id: "flagZ",
      name: "零旗標卡 0",
      kind: "permanent",
      classes: ["C"],
      desc: "結果為 0 時 Z 旗標也不會設起來，條件分支會走錯。",
    },
  ],
  solutions: [
    {
      id: "istSubset",
      classes: ["C"],
      name: "部分指令自測（ADD/SUB/CMP）",
      desc: "只用 3 個指令、各 1 組測試向量跟黃金值比對。",
      catches: "測到的指令整個算錯、被解碼成行為明顯不同的指令。",
      misses: "沒測到的指令；只在特定運算元才出錯的故障（例如某一位的進位）。",
    },
    {
      id: "istFull",
      classes: ["C"],
      name: "全指令自測",
      desc: "每個指令用 8 組向量（含 0xFF+0x01 這類會產生全部進位的值）比對。",
      catches: "這個 ALU 模型裡的所有解碼、執行與旗標故障。",
      misses:
        "只能涵蓋自測程式用到的指令與運算元；真實 CPU 的指令和定址模式多很多。",
    },
    {
      id: "lockstep",
      classes: ["C"],
      name: "雙核鎖步比對",
      desc: "兩個核心同時執行同一段程式，每個指令的結果和旗標都比對。",
      catches:
        "只發生在其中一核的任何執行錯誤，只要應用程式實際用到那個指令與運算元。",
      misses:
        "兩核同時出現的共因故障；應用程式從沒用到的指令要等真的用到才會發現。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const f = sampleFault(fault.id, rng);
    log(`故障內容：${describe(f)}。`);
    faultEvent(emit, `故障內容：${describe(f)}。`);
    const show = (op, a, b, good, bad, caption, tone) => {
      const res = x => (x.r === null ? Array(8).fill("—") : bitsOf(x.r));
      const diff = [];
      if (good.r !== null && bad.r !== null)
        bitsOf(good.r).forEach(
          (v, c) => v !== bitsOf(bad.r)[c] && diff.push([3, c])
        );
      frame(emit, {
        rows: [
          { label: "運算元 A", cells: bitsOf(a) },
          { label: "運算元 B", cells: bitsOf(b) },
          {
            label: solution.id === "lockstep" ? "核心 1" : "黃金值",
            cells: res(good),
          },
          {
            label: solution.id === "lockstep" ? "核心 2" : "實際結果",
            cells: res(bad),
          },
        ],
        marks: { bad: diff },
        side: [
          { label: "指令", value: op },
          { label: "Z / C（應為）", value: `${good.z} / ${good.c}` },
          { label: "Z / C（實際）", value: `${bad.z} / ${bad.c}` },
        ],
        caption,
        tone,
      });
    };
    if (solution.id === "lockstep") {
      let n = 0;
      for (let t = onsetMs; t < onsetMs + params.horizonMs; t++) {
        const op = rng.pick(OPS);
        const a = rng.chance(0.3) ? rng.int(0, 15) : rng.int(0, 255);
        const b = rng.chance(0.3) ? rng.int(0, 15) : rng.int(0, 255);
        const good = exec(op, a, b, null);
        const bad = exec(op, a, b, f);
        n++;
        if (!same(good, bad)) {
          show(
            op,
            a,
            b,
            good,
            bad,
            `第 ${n} 個指令 ${op}：兩個核心的結果不同 → 偵測！`,
            "bad"
          );
          log(
            `t=${t} ms ${op} ${hex(a)},${hex(b)}：兩核結果不同（Z=${good.z}/${bad.z}，值 ${good.r === null ? "—" : hex(good.r)}/${bad.r === null ? "—" : hex(bad.r)}）→ 偵測。`
          );
          return { detected: true, latencyMs: t - onsetMs };
        }
        if (n <= 12)
          show(
            op,
            a,
            b,
            good,
            bad,
            `第 ${n} 個指令 ${op} ${hex(a)},${hex(b)}：兩核一致。這個故障還沒被這組運算元觸發。`
          );
      }
      log(`觀察 ${params.horizonMs} ms 內兩核結果一直相同 → 沒有偵測。`);
      return { detected: false };
    }
    const list = solution.id === "istFull" ? FULL : SUBSET;
    const runAt = nextRunAt(onsetMs, params.periodMs);
    for (const [op, a, b] of list) {
      const good = exec(op, a, b, null);
      const bad = exec(op, a, b, f);
      if (!same(good, bad)) {
        show(
          op,
          a,
          b,
          good,
          bad,
          `自測 ${op} ${hex(a)},${hex(b)}：和黃金值不同 → 偵測！`,
          "bad"
        );
        log(
          `t=${runAt} ms 自測 ${op} ${hex(a)},${hex(b)} 與黃金值不同 → 偵測。`
        );
        return { detected: true, latencyMs: runAt - onsetMs };
      }
      show(
        op,
        a,
        b,
        good,
        bad,
        `自測 ${op} ${hex(a)},${hex(b)}：和黃金值相同 ✓`
      );
    }
    log(`t=${runAt} ms 自測 ${list.length} 組向量全部通過 → 沒有偵測。`);
    return { detected: false };
  },
};
