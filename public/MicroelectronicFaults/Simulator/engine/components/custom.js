import { frame, fault as faultEvent } from "../anim.js";

// 9 客製晶片（ASIC、FPGA、閘陣列）。

export default {
  id: "9",
  name: "客製晶片",
  group: "其他",
  classB: "任何超出靜態與動態功能規格的輸出",
  classC: "任何超出靜態與動態功能規格的輸出",
  model:
    "以馬達驅動 ASIC 為例：輸出電流應該照命令值。客製晶片內部要怎麼診斷，取決於晶片本身的設計與安全文件，模擬器只示範外部看得到的部分。",
  params: [
    { key: "checkPeriodMs", label: "檢查週期 ms", default: 10 },
    { key: "tolPct", label: "合理性容差 %", default: 10 },
  ],
  faults: [
    {
      id: "outOfSpec",
      name: "輸出超出規格",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "晶片輸出偏離命令值 0–30%。",
    },
  ],
  solutions: [
    {
      id: "ownDiag",
      classes: ["B", "C"],
      name: "晶片內建診斷",
      desc: "依該晶片的安全手冊或 FMEDA 宣告的診斷。",
      catches: "依晶片設計而定。",
      misses:
        "依晶片設計而定；稽核時要看晶片商的文件與驗證證據，不能只看宣稱。",
    },
    {
      id: "extPlaus",
      classes: ["B"],
      name: "外部合理性比對",
      desc: "MCU 另外量測晶片輸出，和命令值比較，偏差超過 10% 判定異常。",
      catches: "超過容差的輸出偏差。",
      misses: "容差內的偏差；晶片內部尚未反映到輸出的故障。",
    },
  ],
  simulate({ solution, rng, onsetMs, params, log, emit }) {
    if (solution.id === "ownDiag") {
      log("客製晶片的內部診斷要依該晶片的設計與安全文件評估，模擬器無法代替。");
      return { applicable: false };
    }
    const dev = rng.next() * 0.3;
    const at = Math.ceil(onsetMs / params.checkPeriodMs) * params.checkPeriodMs;
    log(`輸出偏離命令值 ${(dev * 100).toFixed(1)}%。`);
    faultEvent(emit, `輸出偏離命令值 ${(dev * 100).toFixed(1)}%。`);
    const caught = dev > params.tolPct / 100;
    frame(emit, {
      rows: [
        { label: "命令電流", cells: ["100%"] },
        { label: "晶片實際輸出", cells: [`${(100 + dev * 100).toFixed(1)}%`] },
        { label: "容許範圍", cells: [`±${params.tolPct}%`] },
      ],
      marks: { bad: caught ? [[1, 0]] : [] },
      caption: caught
        ? `外部量到偏差 ${(dev * 100).toFixed(1)}%，超過 ±${params.tolPct}% → 偵測。`
        : `偏差 ${(dev * 100).toFixed(1)}% 還在 ±${params.tolPct}% 內，看不出來 → 沒有偵測。`,
      tone: caught ? "bad" : "miss",
    });
    if (dev > params.tolPct / 100) {
      log(`t=${at} ms 外部量測偏差超過 ${params.tolPct}% → 偵測。`);
      return { detected: true, latencyMs: at - onsetMs };
    }
    log(`t=${at} ms 偏差在容差 ${params.tolPct}% 內 → 沒有偵測。`);
    return { detected: false };
  },
};
