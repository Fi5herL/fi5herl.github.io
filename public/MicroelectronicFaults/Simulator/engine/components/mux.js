import { frame, fault as faultEvent } from "../anim.js";

// 7.2.2 類比多工器：8 個通道，通道 7 保留接 2.5 V 已知電壓。

const VOLTS = [0.5, 1.0, 1.2, 1.8, 2.2, 2.9, 2.45, 2.5];

function sample(faultId, rng) {
  if (faultId === "wrongCh") {
    const k = rng.int(0, 2);
    const v = rng.int(0, 1);
    return {
      sel: ch => (v ? ch | (1 << k) : ch & ~(1 << k)),
      text: `通道位址線 S${k} 卡 ${v}`,
    };
  }
  const k = rng.int(0, 7);
  return { sel: () => k, text: `多工器卡在通道 ${k}` };
}

export default {
  id: "7.2.2",
  name: "類比多工器",
  group: "輸入輸出",
  classB: "錯誤定址",
  classC: "錯誤定址",
  model: `8 個通道的正常電壓為 ${VOLTS.join("、")} V，通道 7 是保留的 2.5 V 已知電壓。每 10 ms 掃描全部通道一次。`,
  params: [
    { key: "scanMs", label: "掃描週期 ms", default: 10 },
    { key: "tolPct", label: "容差 %", default: 5 },
  ],
  faults: [
    {
      id: "wrongCh",
      name: "通道位址線卡住選錯通道",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "多工器的一條選擇線卡住，部分通道會讀到別的通道。",
    },
    {
      id: "stuckCh",
      name: "多工器卡在同一通道",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "不管選哪一個通道都接到同一個輸入。",
    },
  ],
  solutions: [
    {
      id: "refCh",
      classes: ["B", "C"],
      name: "保留已知電壓通道輪流讀",
      desc: "每次掃描都讀通道 7，應為 2.5 V ±5%。",
      catches: "讓通道 7 讀到別的電壓的定址錯誤。",
      misses:
        "錯選到的通道電壓剛好接近 2.5 V（例如通道 6 的 2.45 V）；不影響通道 7 的定址錯誤。",
    },
    {
      id: "uniqueRange",
      classes: ["B", "C"],
      name: "每通道不同電壓範圍檢查",
      desc: "設計上讓每個通道的正常範圍不同，每個通道都檢查是否在自己的範圍內。",
      catches: "大部分的選錯通道與卡在同一通道。",
      misses:
        "兩個通道的正常範圍重疊時，彼此對調看不出來；需要在電路設計階段就規劃。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const f = sample(fault.id, rng);
    log(`故障：${f.text}。`);
    faultEvent(emit, `故障：${f.text}。`);
    const rows = sel =>
      VOLTS.map((v, ch) => ({
        label: `通道 ${ch}${ch === 7 ? "（2.5 V 參考）" : ""}`,
        cells: [`應 ${v} V`, `讀 ${VOLTS[sel(ch)]} V`],
      }));
    frame(emit, {
      rows: rows(ch => ch),
      caption: "正常時每個通道讀到自己的電壓。",
    });
    const tolOf = ch =>
      Math.abs(VOLTS[f.sel(ch)] - VOLTS[ch]) / VOLTS[ch] > params.tolPct / 100;
    const checked = solution.id === "refCh" ? [7] : [0, 1, 2, 3, 4, 5, 6, 7];
    frame(emit, {
      rows: rows(f.sel),
      marks: {
        fault: VOLTS.map((_, ch) => (f.sel(ch) !== ch ? [ch, 1] : null)).filter(
          Boolean
        ),
        activeRows: checked,
        bad: checked.filter(tolOf).map(ch => [ch, 1]),
      },
      caption: `故障：${f.text}。橘框是讀錯通道的格；藍色是這個解法有檢查的通道。`,
      tone: checked.some(tolOf) ? "bad" : "miss",
    });
    const tol = params.tolPct / 100;
    const at = Math.ceil(onsetMs / params.scanMs) * params.scanMs;
    const chans = solution.id === "refCh" ? [7] : [0, 1, 2, 3, 4, 5, 6, 7];
    for (const ch of chans) {
      const got = VOLTS[f.sel(ch)];
      if (Math.abs(got - VOLTS[ch]) / VOLTS[ch] > tol) {
        log(
          `t=${at} ms 讀通道 ${ch} 得到 ${got} V，應為 ${VOLTS[ch]} V ±${params.tolPct}% → 偵測。`
        );
        return { detected: true, latencyMs: at - onsetMs };
      }
    }
    const shown = chans
      .map(ch => `通道 ${ch}→${VOLTS[f.sel(ch)]} V`)
      .join("、");
    log(`t=${at} ms ${shown}，都在容差內 → 沒有偵測。`);
    return { detected: false };
  },
};
