// 6.1 外部通訊資料：每 10 ms 一包，錯誤會落在整個框（資料加檢查碼）上。
import { parity8, sum8, crc8, crc16ccitt, crc32 } from "../crc.js";
import { nextRunAt } from "../schedule.js";
import { frame, fault as faultEvent } from "../anim.js";

// 線路上先送最高位元（和 CRC 的位元順序一致）
const toBits = bytes =>
  bytes.flatMap(b => [...Array(8)].map((_, i) => (b >> (7 - i)) & 1));
const toBytes = bits => {
  const out = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let k = 0; k < 8; k++) v |= (bits[i + k] ?? 0) << (7 - k);
    out.push(v);
  }
  return out;
};
const be = (v, n) =>
  [...Array(n)].map((_, i) => (v >>> (8 * (n - 1 - i))) & 0xff);

// 每種解法：encode(payload) → 位元陣列；check(bits) → 是否通過
const SCHEMES = {
  parity: {
    encode: p => p.flatMap(b => [...toBits([b]), parity8(b)]),
    check: bits => {
      for (let i = 0; i < bits.length; i += 9) {
        const b = toBytes(bits.slice(i, i + 8))[0];
        if (parity8(b) !== bits[i + 8]) return false;
      }
      return true;
    },
  },
  sum8: crcScheme(sum8, 1),
  crc8: crcScheme(crc8, 1),
  crc16: crcScheme(crc16ccitt, 2),
  crc32: crcScheme(crc32, 4),
  repeat: {
    encode: p => toBits([...p, ...p]),
    check: bits => {
      const b = toBytes(bits);
      const h = b.length / 2;
      return b.slice(0, h).every((v, i) => v === b[h + i]);
    },
  },
};

function crcScheme(fn, n) {
  return {
    encode: p => toBits([...p, ...be(fn(p), n)]),
    check: bits => {
      const b = toBytes(bits);
      const p = b.slice(0, b.length - n);
      return be(fn(p), n).every((v, i) => v === b[b.length - n + i]);
    },
  };
}

function corrupt(faultId, bits, rng) {
  const out = bits.slice();
  const n = bits.length;
  const burst = len => {
    const s = rng.int(0, n - len);
    out[s] ^= 1;
    out[s + len - 1] ^= 1;
    for (let i = s + 1; i < s + len - 1; i++) if (rng.chance(0.5)) out[i] ^= 1;
    return `從第 ${s} 個位元起 ${len} 位元突發錯誤`;
  };
  switch (faultId) {
    case "bit1": {
      const i = rng.int(0, n - 1);
      out[i] ^= 1;
      return { out, text: `第 ${i} 個位元錯誤` };
    }
    case "bit2": {
      const i = rng.int(0, n - 1);
      let j = rng.int(0, n - 2);
      if (j >= i) j++;
      out[i] ^= 1;
      out[j] ^= 1;
      return { out, text: `第 ${i}、${j} 個位元錯誤` };
    }
    case "burst8":
      return { out, text: burst(8) };
    case "burst24":
      return { out, text: burst(24) };
    case "noise":
      for (let i = 0; i < n; i++) out[i] = rng.int(0, 1);
      return { out, text: "整包變成隨機雜訊" };
  }
}

export default {
  id: "6.1",
  name: "外部通訊：資料",
  group: "外部通訊",
  classB: "漢明距離 3",
  classC: "漢明距離 4",
  model:
    "每 10 ms 送一包 16 位元組的資料。故障讓其中一包在線路上出錯，錯誤位置可能落在資料或檢查碼上。",
  params: [
    { key: "packetPeriodMs", label: "封包週期 ms", default: 10 },
    { key: "payloadBytes", label: "資料位元組", default: 16 },
  ],
  faults: [
    {
      id: "bit1",
      name: "單一位元錯誤",
      kind: "transient",
      classes: ["B", "C"],
      desc: "線路雜訊讓一個位元出錯。",
    },
    {
      id: "bit2",
      name: "兩個位元錯誤",
      kind: "transient",
      classes: ["B", "C"],
      desc: "同一包裡兩個位元出錯。",
    },
    {
      id: "burst8",
      name: "8 位元突發錯誤",
      kind: "transient",
      classes: ["C"],
      desc: "連續 8 個位元的範圍內多個位元出錯。",
    },
    {
      id: "burst24",
      name: "24 位元突發錯誤",
      kind: "transient",
      classes: ["C"],
      desc: "連續 24 個位元的範圍內多個位元出錯（比 CRC-16 長）。",
    },
    {
      id: "noise",
      name: "整包雜訊",
      kind: "transient",
      classes: ["C"],
      desc: "整包內容都變成亂碼（例如線路斷續）。",
    },
  ],
  solutions: [
    {
      id: "parity",
      classes: [],
      name: "每位元組同位",
      desc: "每個位元組加一個同位位元（漢明距離 2）。",
      catches: "單一位元錯誤；落在不同位元組的多個錯誤。",
      misses: "同一位元組內的偶數個錯誤；達不到 Class B 要求的漢明距離 3。",
    },
    {
      id: "sum8",
      classes: [],
      name: "8 位元加總",
      desc: "資料相加取低 8 位附在後面。",
      catches: "單一位元錯誤。",
      misses:
        "部分兩個位元錯誤（例如同一位元位置反向翻轉）；突發錯誤有一定比例漏掉。",
    },
    {
      id: "crc8",
      classes: ["B"],
      name: "CRC-8",
      desc: "多項式 0x07。",
      catches: "單一位元、8 位元以內突發錯誤。",
      misses: "較長的錯誤約有 1/256 會漏掉。",
    },
    {
      id: "crc16",
      classes: ["B", "C"],
      name: "CRC-16",
      desc: "CRC-16/CCITT，短封包可達漢明距離 4。",
      catches: "單一、兩個位元、16 位元以內突發錯誤。",
      misses: "較長的錯誤約有 1/65536 會漏掉。",
    },
    {
      id: "crc32",
      classes: ["B", "C"],
      name: "CRC-32",
      desc: "IEEE 802.3。",
      catches: "單一、兩個、三個位元、32 位元以內突發錯誤。",
      misses: "合法但過時的資料（要靠序號和逾時）；極少數長錯誤。",
    },
    {
      id: "repeat",
      classes: ["B", "C"],
      name: "同一包傳兩次比對",
      desc: "同一份資料連續送兩次，接收端比對。",
      catches: "只影響其中一份的錯誤。",
      misses: "兩份被同樣改掉（共因，例如傳送端的緩衝區本身就錯）；頻寬加倍。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const scheme = SCHEMES[solution.id];
    const payload = rng.bytes(params.payloadBytes);
    const bits = scheme.encode(payload);
    const { out, text } = corrupt(fault.id, bits, rng);
    const at = nextRunAt(onsetMs, params.packetPeriodMs);
    log(`t=${at} ms 這一包框長 ${bits.length} 位元，${text}。`);
    const passed = out.every((b, i) => b === bits[i]) || scheme.check(out);
    if (emit) {
      const W = solution.id === "parity" ? 18 : 16;
      const rowsOf = arr => {
        const rows = [];
        for (let i = 0; i < arr.length; i += W)
          rows.push({
            label: `位元 ${i}–${Math.min(arr.length, i + W) - 1}`,
            cells: arr.slice(i, i + W),
          });
        return rows;
      };
      const flips = [];
      out.forEach(
        (b, i) => b !== bits[i] && flips.push([Math.floor(i / W), i % W])
      );
      const checkMarks = [];
      if (solution.id !== "parity" && solution.id !== "repeat")
        for (let i = params.payloadBytes * 8; i < bits.length; i++)
          checkMarks.push([Math.floor(i / W), i % W]);
      frame(emit, {
        rows: rowsOf(bits),
        marks: { fault: checkMarks },
        side: [
          { label: "保護方式", value: solution.name },
          { label: "框長", value: `${bits.length} 位元` },
        ],
        caption:
          solution.id === "parity"
            ? "傳送端：每 8 個資料位元後面加 1 個同位位元，整框送上線路。"
            : solution.id === "repeat"
              ? "傳送端：同一份資料連送兩次。"
              : `傳送端：資料後面附上 ${solution.name}（橘框），整框送上線路。`,
      });
      faultEvent(emit, `線路出錯：${text}`);
      frame(emit, {
        rows: rowsOf(out),
        marks: { fault: checkMarks, bad: flips },
        caption: `線路上：${text}（紅色是被改掉的位元）。`,
        tone: "warn",
      });
      frame(emit, {
        rows: rowsOf(out),
        marks: { fault: checkMarks, bad: flips },
        caption: passed
          ? "接收端重新檢查：結果竟然對得上！錯誤資料被當成正確資料使用，沒有偵測。"
          : "接收端重新檢查：對不上 → 偵測，丟掉這一包。",
        tone: passed ? "miss" : "bad",
      });
    }
    if (out.every((b, i) => b === bits[i])) {
      log("錯誤剛好互相抵銷，框內容沒變。");
      return { detected: false };
    }
    if (!scheme.check(out)) {
      log(`接收端檢查不通過 → 偵測並丟棄這一包。`);
      return { detected: true, latencyMs: at - onsetMs };
    }
    log(`接收端檢查通過，錯誤資料被當成正確資料使用 → 沒有偵測。`);
    return { detected: false };
  },
};
