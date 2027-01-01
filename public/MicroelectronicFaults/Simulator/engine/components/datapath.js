// 5 內部資料路徑：8 位元資料匯流排，記憶體每 1 ms 傳一筆資料給 CPU。
import { parity8, crc8, hex } from "../crc.js";
import { nextRunAt } from "../schedule.js";

function sample(faultId, rng) {
  switch (faultId) {
    case "sa": {
      const k = rng.int(0, 7);
      const v = rng.int(0, 1);
      return {
        bus: d => (v ? d | (1 << k) : d & ~(1 << k)),
        text: `資料線 D${k} 卡 ${v}`,
      };
    }
    case "short": {
      const i = rng.int(0, 7);
      let j = rng.int(0, 6);
      if (j >= i) j++;
      return {
        bus: d => {
          const w = (d >> i) & (d >> j) & 1;
          return (d & ~(1 << i) & ~(1 << j)) | (w << i) | (w << j);
        },
        text: `資料線 D${Math.min(i, j)} 與 D${Math.max(i, j)} 短路（wired-AND）`,
      };
    }
    case "noise2": {
      const i = rng.int(0, 7);
      let j = rng.int(0, 6);
      if (j >= i) j++;
      return {
        once: d => d ^ (1 << i) ^ (1 << j),
        text: `一次雜訊讓 D${i}、D${j} 同時翻轉`,
      };
    }
    case "wrongAddr": {
      const k = rng.int(0, 7);
      return {
        addr: a => a & ~(1 << k),
        text: `位址線 A${k} 卡 0，位址有這一位的讀取會讀到別的位置`,
      };
    }
  }
}

export default {
  id: "5",
  name: "內部資料路徑",
  group: "資料路徑",
  classB: "stuck at（卡住）、錯誤定址",
  classC: "DC fault、錯誤定址與多重定址",
  model:
    "256 個位置的記憶體透過 8 位元匯流排傳給 CPU，每 1 ms 傳一筆隨機位址的資料。同位位元走另一條沒壞的線。",
  params: [
    { key: "patternPeriodMs", label: "圖樣測試週期 ms", default: 100 },
    { key: "horizonMs", label: "觀察時間 ms", default: 1000 },
  ],
  faults: [
    {
      id: "sa",
      name: "匯流排位元卡住",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某條資料線卡在 0 或 1。",
    },
    {
      id: "short",
      name: "兩條匯流排線短路",
      kind: "permanent",
      classes: ["C"],
      desc: "兩條資料線短路成 AND。",
    },
    {
      id: "noise2",
      name: "雜訊使兩個位元同時翻轉",
      kind: "transient",
      classes: ["C"],
      desc: "一次干擾讓某一筆傳輸的兩條資料線同時翻轉。",
    },
    {
      id: "wrongAddr",
      name: "讀到錯誤位址的資料",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "位址線故障，CPU 要讀 a 卻拿到另一個位置的資料（資料本身完好）。",
    },
  ],
  solutions: [
    {
      id: "parity",
      name: "單一同位位元",
      desc: "來源端算同位位元一起傳，接收端檢查。",
      catches: "任何單一位元錯誤（卡住或短路在會讓一個位元出錯的資料上）。",
      misses: "兩個位元同時錯；讀到錯誤位址（那筆資料自己的同位是對的）。",
    },
    {
      id: "dup",
      name: "正反相各傳一次比對",
      desc: "同一筆資料先傳原值再傳反相值，接收端比對兩次是否互補。",
      catches: "卡住、短路、一次性的多位元翻轉。",
      misses: "錯誤位址：兩次都讀到同一個錯誤位置，彼此仍然互補。",
    },
    {
      id: "pattern",
      name: "定期匯流排圖樣測試",
      desc: "每隔一段時間傳 0x55、0xAA、0x00、0xFF 和 walking 1 做回讀測試。",
      catches: "永久性的卡住與短路。",
      misses: "暫時性雜訊（測試時不在）；錯誤位址（測試沒有經過位址解碼）。",
    },
    {
      id: "addrCrc",
      name: "位址與資料一起做 CRC",
      desc: "每個位置存 CRC-8(位址, 資料)，接收端用自己要的位址重算。",
      catches: "錯誤位址、1～2 個位元的資料錯誤。",
      misses: "多重定址時同時讀到兩個位置的情況要另外分析；需要額外儲存空間。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log }) {
    const f = sample(fault.id, rng);
    log(`故障：${f.text}。`);
    const mem = rng.bytes(256);
    const bus = f.bus ?? (d => d);
    if (solution.id === "pattern") {
      if (!f.bus) {
        log("圖樣測試只檢查匯流排本身，這個故障在測試時看不到 → 沒有偵測。");
        return { detected: false };
      }
      const at = nextRunAt(onsetMs, params.patternPeriodMs);
      for (const p of [0x55, 0xaa, 0x00, 0xff, 1, 2, 4, 8, 16, 32, 64, 128]) {
        if (bus(p) !== p) {
          log(`t=${at} ms 送出 ${hex(p)} 回讀 ${hex(bus(p))} → 偵測。`);
          return { detected: true, latencyMs: at - onsetMs };
        }
      }
      log("圖樣全部回讀正確 → 沒有偵測。");
      return { detected: false };
    }
    for (let t = onsetMs; t < onsetMs + params.horizonMs; t++) {
      const want = rng.int(0, 255);
      const actual = f.addr ? f.addr(want) : want;
      const d = mem[actual];
      let x = bus(d);
      if (f.once && t === onsetMs) x = f.once(d);
      let bad = false;
      let why = "";
      if (solution.id === "parity") {
        bad = parity8(x) !== parity8(d);
        why = "同位不符";
      } else if (solution.id === "dup") {
        const y = bus(~d & 0xff);
        bad = (x ^ y) !== 0xff;
        why = `第二次收到 ${hex(y)}，和 ${hex(x)} 不互補`;
      } else {
        bad = crc8([want, x]) !== crc8([actual, d]);
        why = "CRC(位址, 資料) 不符";
      }
      if (bad) {
        log(`t=${t} ms 讀位址 ${want}，收到 ${hex(x)}：${why} → 偵測。`);
        return { detected: true, latencyMs: t - onsetMs };
      }
    }
    log(`觀察 ${params.horizonMs} ms，每筆傳輸都通過檢查 → 沒有偵測。`);
    return { detected: false };
  },
};
