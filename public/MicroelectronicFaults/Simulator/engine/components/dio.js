import { timeline, fault as faultEvent } from "../anim.js";

// 7.1 數位 I/O：輸出腳位經驅動器推動繼電器線圈；門開關由兩個輸入腳位讀取。

export default {
  id: "7.1",
  name: "數位輸入輸出",
  group: "輸入輸出",
  classB: "H.27 所列的故障條件",
  classC: "H.27 所列的故障條件",
  model:
    "輸出：軟體每 100 ms 切換一次繼電器（開／關）。腳位回讀量的是 MCU 腳位；電流偵測量的是驅動器後面的線圈電流。輸入：門開關每 200 ms 改變一次，接到兩個輸入腳位。",
  params: [
    { key: "checkPeriodMs", label: "檢查週期 ms", default: 10 },
    { key: "plausWindowMs", label: "輸入必須變化的時間 ms", default: 500 },
    { key: "horizonMs", label: "觀察時間 ms", default: 1000 },
  ],
  faults: [
    {
      id: "outHigh",
      name: "輸出腳位卡高",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "MCU 輸出腳位卡在高電位。",
    },
    {
      id: "outLow",
      name: "輸出腳位卡低",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "MCU 輸出腳位卡在低電位。",
    },
    {
      id: "loadOpen",
      name: "驅動器或負載開路",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "腳位正常，但驅動電晶體或線圈開路，繼電器不會動作。",
    },
    {
      id: "inStuck",
      name: "輸入卡住",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "其中一個輸入腳位卡在固定值。",
    },
  ],
  solutions: [
    {
      id: "pinReadback",
      classes: ["B"],
      name: "腳位回讀（驅動器前）",
      desc: "讀回 MCU 輸出腳位，和命令比對。",
      appliesTo: ["outHigh", "outLow", "loadOpen"],
      catches: "腳位卡高、卡低。",
      misses: "驅動器之後的開路或短路（腳位看起來完全正常）。",
    },
    {
      id: "loadSense",
      classes: ["B", "C"],
      name: "負載電流偵測",
      desc: "量線圈電流，命令開時要有電流、關時要沒有。",
      appliesTo: ["outHigh", "outLow", "loadOpen"],
      catches: "腳位卡住、驅動器或負載開路。",
      misses: "電流門檻設定不當時的部分短路；需要額外硬體。",
    },
    {
      id: "dualInput",
      classes: ["B", "C"],
      name: "雙輸入比對",
      desc: "同一個開關接兩個輸入，兩者要一致。",
      appliesTo: ["inStuck"],
      catches: "任一輸入卡住（在實際狀態和卡住值不同時）。",
      misses: "開關本身故障讓兩個輸入一起錯（共因）。",
    },
    {
      id: "plausibility",
      classes: ["B"],
      name: "合理性檢查",
      desc: "依運轉階段判斷：門開關在一段時間內必須有變化。",
      appliesTo: ["inStuck"],
      catches: "輸入長時間卡住。",
      misses: "偵測比較慢；在允許不變的階段看不到。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    if (!solution.appliesTo.includes(fault.id)) {
      log(
        `「${solution.name}」只看${fault.id === "inStuck" ? "輸出" : "輸入"}，不適用於這個故障。`
      );
      return { applicable: false };
    }
    const stuck = rng.int(0, 1);
    faultEvent(emit, `t=${onsetMs} ms ${fault.desc}`);
    const signals = t => {
      const on = t >= onsetMs;
      const cmd = Math.floor(t / 100) % 2;
      let pin = cmd;
      if (on && fault.id === "outHigh") pin = 1;
      if (on && fault.id === "outLow") pin = 0;
      const current = on && fault.id === "loadOpen" ? 0 : pin;
      const actual = Math.floor(t / 200) % 2;
      return {
        cmd,
        pin,
        current,
        inA: on && fault.id === "inStuck" ? stuck : actual,
        inB: actual,
      };
    };
    const finish = (detectAt, text) => {
      if (!emit) return;
      const t0 = Math.max(0, onsetMs - 150);
      const t1 = detectAt !== null ? detectAt + 60 : onsetMs + 450;
      const keys =
        fault.id === "inStuck" ? ["inA", "inB"] : ["cmd", "pin", "current"];
      const names = {
        cmd: "軟體命令",
        pin: "MCU 腳位",
        current: "線圈電流",
        inA: "輸入 A",
        inB: "輸入 B",
      };
      const series = keys.map((k, lane) => ({
        lane,
        step: true,
        min: 0,
        max: 1,
        points: Array.from(
          { length: Math.floor((t1 - t0) / 5) + 1 },
          (_, i) => {
            const t = t0 + i * 5;
            return [t, signals(t)[k]];
          }
        ),
      }));
      const lane = keys.length;
      timeline(emit, {
        t0,
        t1,
        onset: onsetMs,
        lanes: [...keys.map(k => names[k]), solution.name],
        series,
        marks: [
          {
            t: onsetMs,
            lane: 0,
            label: "故障",
            tone: "bad",
            caption: `t=${onsetMs} ms 故障發生：${fault.desc}`,
          },
          detectAt !== null
            ? { t: detectAt, lane, label: "抓到", tone: "bad", caption: text }
            : { t: t1, lane, label: "沒抓到", tone: "miss", caption: text },
        ],
      });
    };
    let lastChange = onsetMs;
    let lastSeen = null;
    for (let t = onsetMs; t <= onsetMs + params.horizonMs; t++) {
      if (t % params.checkPeriodMs !== 0) continue;
      const cmd = Math.floor(t / 100) % 2;
      let pin = cmd;
      if (fault.id === "outHigh") pin = 1;
      if (fault.id === "outLow") pin = 0;
      const current = fault.id === "loadOpen" ? 0 : pin;
      const actual = Math.floor(t / 200) % 2;
      const inA = fault.id === "inStuck" ? stuck : actual;
      const inB = actual;
      let msg = null;
      if (solution.id === "pinReadback" && pin !== cmd)
        msg = `命令 ${cmd}，回讀腳位 ${pin}`;
      if (solution.id === "loadSense" && current !== cmd)
        msg = `命令 ${cmd}，線圈${current ? "有" : "沒有"}電流`;
      if (solution.id === "dualInput" && inA !== inB)
        msg = `輸入 A=${inA}、B=${inB} 不一致`;
      if (solution.id === "plausibility") {
        if (lastSeen !== inA) {
          lastSeen = inA;
          lastChange = t;
        } else if (t - lastChange > params.plausWindowMs) {
          msg = `輸入 A 已經 ${t - lastChange} ms 沒有變化`;
        }
      }
      if (msg) {
        log(`t=${t} ms ${msg} → 偵測。`);
        finish(t, `t=${t} ms ${msg} → 偵測。`);
        return { detected: true, latencyMs: t - onsetMs };
      }
    }
    log(
      `觀察 ${params.horizonMs} ms，這個解法量到的訊號都和預期一致 → 沒有偵測。`
    );
    finish(
      null,
      "這個解法量到的訊號都和預期一致：它量的那一點看不到這個故障，沒有偵測。"
    );
    return { detected: false };
  },
};
