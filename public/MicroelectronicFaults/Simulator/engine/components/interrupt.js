// 2 中斷：計時器中斷每 1 ms 一次、ADC 完成中斷每 2 ms 一次，主迴圈每 10 ms 檢查計數。

function countsAt(faultId, t, onsetMs) {
  // 回傳這 1 ms 內各 ISR 被執行的次數
  let timer = 1;
  let adc = t % 2 === 0 ? 1 : 0;
  if (t >= onsetMs) {
    if (faultId === "lost") timer = 0;
    if (faultId === "storm") timer = 10;
    if (faultId === "confuse") {
      timer += adc; // ADC 中斷被當成計時器中斷處理
      adc = 0;
    }
  }
  return { timer, adc };
}

export default {
  id: "2",
  name: "中斷處理與執行",
  group: "中斷",
  classB: "沒有中斷或中斷太頻繁",
  classC: "沒有中斷或太頻繁，以及不同來源的中斷混淆",
  model:
    "計時器中斷每 1 ms、ADC 完成中斷每 2 ms。主迴圈每 10 ms 看一次這段時間內的中斷次數（正常是計時器 10 次、ADC 5 次）。",
  params: [
    { key: "windowMs", label: "計數時間窗 ms", default: 10 },
    { key: "horizonMs", label: "觀察時間 ms", default: 200 },
  ],
  faults: [
    {
      id: "lost",
      name: "計時器中斷遺失",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "計時器中斷不再觸發。",
    },
    {
      id: "storm",
      name: "中斷風暴",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "計時器中斷旗標清不掉，每 1 ms 觸發 10 次。",
    },
    {
      id: "confuse",
      name: "中斷來源混淆",
      kind: "permanent",
      classes: ["C"],
      desc: "ADC 完成中斷被導到計時器的中斷服務程式（向量或旗標判斷錯誤）。",
    },
  ],
  solutions: [
    {
      id: "total",
      name: "總中斷次數時間窗檢查",
      desc: "每個時間窗內所有中斷的總次數要在 13–17 之間。",
      catches: "中斷消失、中斷風暴。",
      misses: "總數不變但來源錯了（來源混淆）。",
    },
    {
      id: "perSource",
      name: "逐來源計數檢查",
      desc: "每個來源各自計數：計時器 9–11 次、ADC 4–6 次。",
      catches: "中斷消失、中斷風暴、來源混淆。",
      misses: "次數正確但時間點不對（例如中斷延遲）；需要搭配時序監控。",
    },
  ],
  simulate({ fault, solution, onsetMs, params, log }) {
    const w = params.windowMs;
    const start = Math.floor(onsetMs / w) * w;
    for (let end = start + w; end <= onsetMs + params.horizonMs; end += w) {
      let timer = 0;
      let adc = 0;
      for (let t = end - w; t < end; t++) {
        const c = countsAt(fault.id, t, onsetMs);
        timer += c.timer;
        adc += c.adc;
      }
      const total = timer + adc;
      const bad =
        solution.id === "total"
          ? total < 13 || total > 17
          : timer < 9 || timer > 11 || adc < 4 || adc > 6;
      if (bad && end > onsetMs) {
        log(
          `t=${end} ms 計數：計時器 ${timer}、ADC ${adc}、總數 ${total}，超出範圍 → 偵測。`
        );
        return { detected: true, latencyMs: end - onsetMs };
      }
    }
    log(
      solution.id === "total"
        ? "每個時間窗總數都是 15，落在 13–17 → 沒有偵測（來源錯了但總數不變）。"
        : "每個時間窗各來源次數都在範圍內 → 沒有偵測。"
    );
    return { detected: false };
  },
};
