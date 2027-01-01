// 4.1 不變記憶體（Flash/ROM）：分段計算檢查碼，一整輪算完再和參考值比對。
import { sum8, xor8, crc16ccitt, crc32, hex } from "../crc.js";
import { scanDetectTime } from "../schedule.js";
import { frame, fault as faultEvent } from "../anim.js";

const CHECKS = {
  sum8: { fn: sum8, digits: 2 },
  xor8: { fn: xor8, digits: 2 },
  crc16: { fn: crc16ccitt, digits: 4 },
  crc32: { fn: crc32, digits: 8 },
};

function corrupt(faultId, img, rng) {
  const n = img.length;
  const bad = img.slice();
  const flip = (bitIndex, list) => {
    const byte = Math.floor(bitIndex / 8);
    bad[byte] ^= 1 << (bitIndex % 8);
    list.add(byte);
  };
  const touched = new Set();
  const twoBytes = () => {
    const i = rng.int(0, n - 1);
    let j = rng.int(0, n - 2);
    if (j >= i) j++;
    return [i, j];
  };
  let text;
  switch (faultId) {
    case "bit1": {
      const b = rng.int(0, n * 8 - 1);
      flip(b, touched);
      text = `第 ${b >> 3} 位元組第 ${b & 7} 位元翻轉`;
      break;
    }
    case "bit2": {
      const [i, j] = twoBytes();
      flip(i * 8 + rng.int(0, 7), touched);
      flip(j * 8 + rng.int(0, 7), touched);
      text = `第 ${i}、${j} 位元組各翻一個位元`;
      break;
    }
    case "bit2same": {
      const [i, j] = twoBytes();
      const k = rng.int(0, 7);
      flip(i * 8 + k, touched);
      flip(j * 8 + k, touched);
      text = `第 ${i}、${j} 位元組的第 ${k} 位元都翻轉`;
      break;
    }
    case "burst16": {
      const start = rng.int(0, n * 8 - 16);
      flip(start, touched);
      flip(start + 15, touched);
      for (let b = start + 1; b < start + 15; b++)
        if (rng.chance(0.5)) flip(b, touched);
      text = `從第 ${start} 個位元起 16 位元突發錯誤`;
      break;
    }
    case "swap": {
      let i;
      let j;
      do [i, j] = twoBytes();
      while (img[i] === img[j]);
      bad[i] = img[j];
      bad[j] = img[i];
      touched.add(i).add(j);
      text = `第 ${i}、${j} 位元組互換（${hex(img[i])} ↔ ${hex(img[j])}）`;
      break;
    }
    case "compensate": {
      const [i, j] = twoBytes();
      bad[i] = (img[i] + 1) & 0xff;
      bad[j] = (img[j] - 1) & 0xff;
      touched.add(i).add(j);
      text = `第 ${i} 位元組 +1、第 ${j} 位元組 −1`;
      break;
    }
  }
  return { bad, touched: [...touched], text };
}

export default {
  id: "4.1",
  name: "不變記憶體（Flash/ROM）",
  group: "記憶體",
  classB: "所有單一位元錯誤",
  classC: "99.6% 的資訊錯誤",
  model:
    "程式區內容隨機產生。解法把整區分段計算檢查碼（每隔一段時間算一段），一整輪算完才和出廠時存的參考值比對。",
  params: [
    { key: "flashBytes", label: "Flash 位元組", default: 1024 },
    { key: "sliceBytes", label: "每段位元組", default: 64 },
    { key: "slicePeriodMs", label: "每段間隔 ms", default: 10 },
  ],
  faults: [
    {
      id: "bit1",
      name: "單一位元翻轉",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "一個位元損毀（電荷流失、寫入干擾）。",
    },
    {
      id: "bit2",
      name: "兩個位元翻轉",
      kind: "permanent",
      classes: ["C"],
      desc: "兩個不同位元組各壞一個位元。",
    },
    {
      id: "bit2same",
      name: "同一位元位置的兩個翻轉",
      kind: "permanent",
      classes: ["C"],
      desc: "兩個位元組的同一個位元位置都壞掉（例如同一條位元線）。",
    },
    {
      id: "burst16",
      name: "16 位元突發錯誤",
      kind: "permanent",
      classes: ["C"],
      desc: "連續 16 個位元範圍內的多個位元損毀。",
    },
    {
      id: "swap",
      name: "兩個位元組互換",
      kind: "permanent",
      classes: ["C"],
      desc: "位址解碼問題造成兩個位置的內容對調。",
    },
    {
      id: "compensate",
      name: "一加一減互相抵銷",
      kind: "permanent",
      classes: ["C"],
      desc: "一個位元組數值加 1、另一個減 1。",
    },
  ],
  solutions: [
    {
      id: "sum8",
      classes: ["B"],
      name: "8 位元加總檢查碼",
      desc: "所有位元組相加取低 8 位。",
      catches: "所有單一位元錯誤（Class B 的要求）。",
      misses: "位元組互換、數值互相抵銷的錯誤；同一位元位置的兩個反向翻轉。",
    },
    {
      id: "xor8",
      classes: ["B"],
      name: "8 位元 XOR 檢查碼",
      desc: "所有位元組做 XOR。",
      catches: "所有單一位元錯誤。",
      misses: "位元組互換；同一位元位置出現偶數個翻轉。",
    },
    {
      id: "crc16",
      classes: ["B", "C"],
      name: "CRC-16",
      desc: "CRC-16/CCITT。",
      catches: "所有單一、兩個位元錯誤、16 位元以內的突發錯誤、位元組互換。",
      misses: "極少數較長的多位元錯誤（約 1/65536）。",
    },
    {
      id: "crc32",
      classes: ["B", "C"],
      name: "CRC-32",
      desc: "IEEE 802.3 CRC-32。",
      catches:
        "所有單一、兩個位元錯誤、32 位元以內的突發錯誤、位元組互換；適合 Class C。",
      misses:
        "參考值本身和程式一起損毀、或參考值存放位置錯誤時；檢查碼不能取代寫入保護。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const img = rng.bytes(params.flashBytes);
    const check = CHECKS[solution.id];
    const ref = check.fn(img);
    const { bad, touched, text } = corrupt(fault.id, img, rng);
    const got = check.fn(bad);
    log(`損毀內容：${text}。`);
    if (emit) {
      const per = 8;
      const nRows = Math.ceil(params.flashBytes / per);
      const touchedRows = new Set(touched.map(i => Math.floor(i / per)));
      const shown = [...Array(nRows).keys()].filter(
        r => nRows <= 16 || r < 2 || touchedRows.has(r)
      );
      const hx = v => v.toString(16).toUpperCase().padStart(2, "0");
      const rowsOf = data =>
        shown.map(r => ({
          label: `0x${(r * per).toString(16).toUpperCase().padStart(3, "0")}`,
          cells: data.slice(r * per, r * per + per).map(hx),
        }));
      const badMarks = touched.map(i => [
        shown.indexOf(Math.floor(i / per)),
        i % per,
      ]);
      const refSide = {
        label: "出廠時存的參考值",
        value: hex(ref, check.digits),
      };
      frame(emit, {
        rows: rowsOf(img),
        side: [refSide],
        caption: `Flash 程式區（${params.flashBytes} 位元組${nRows > 16 ? "，只顯示部分列" : ""}）。出廠時算好 ${solution.name} 參考值存起來。`,
      });
      faultEvent(emit, `損毀：${text}`);
      frame(emit, {
        rows: rowsOf(bad),
        marks: { bad: badMarks },
        side: [refSide],
        caption: `故障發生：${text}（紅色）。程式照樣在跑，檢查碼要等掃完一整輪才比對。`,
        tone: "warn",
      });
      const slices = Math.ceil(params.flashBytes / params.sliceBytes);
      for (let k = 0; k < slices; k++) {
        const end = Math.min(params.flashBytes, (k + 1) * params.sliceBytes);
        const activeRows = shown
          .map((r, i) =>
            r * per >= k * params.sliceBytes && r * per < end ? i : -1
          )
          .filter(i => i >= 0);
        frame(emit, {
          rows: rowsOf(bad),
          marks: { bad: badMarks, activeRows },
          side: [
            refSide,
            {
              label: `算到第 ${k + 1}/${slices} 段`,
              value: hex(check.fn(bad.slice(0, end)), check.digits),
            },
          ],
          caption: `每 ${params.slicePeriodMs} ms 算一段（${params.sliceBytes} 位元組），累加到目前的檢查碼。`,
        });
      }
      frame(emit, {
        rows: rowsOf(bad),
        marks: { bad: badMarks },
        side: [refSide, { label: "這一輪算出", value: hex(got, check.digits) }],
        caption:
          got === ref
            ? `一整輪算完：${hex(got, check.digits)} 和參考值 ${hex(ref, check.digits)} 一樣！損毀被這種檢查碼抵銷掉了，沒有偵測。`
            : `一整輪算完：${hex(got, check.digits)} 和參考值 ${hex(ref, check.digits)} 不同 → 偵測！`,
        tone: got === ref ? "miss" : "bad",
      });
    }
    if (got === ref) {
      log(
        `重新計算得到 ${hex(got, check.digits)}，和參考值 ${hex(ref, check.digits)} 相同 → 沒有偵測。`
      );
      return { detected: false };
    }
    const at = Math.min(
      ...touched.map(unitIndex =>
        scanDetectTime(onsetMs, {
          unitIndex,
          units: params.flashBytes,
          unitsPerSlice: params.sliceBytes,
          slicePeriodMs: params.slicePeriodMs,
          verifyAt: "pass",
        })
      )
    );
    log(
      `t=${at} ms 一整輪算完得到 ${hex(got, check.digits)}，參考值 ${hex(ref, check.digits)} → 偵測。`
    );
    return { detected: true, latencyMs: at - onsetMs };
  },
};
