import { timeline, fault as faultEvent } from "../anim.js";

// 1.3 程式計數器：主迴圈每 10 ms 一輪，經過檢查點 A→B→C→D 後餵狗。

function events(faultId, onsetMs, horizon) {
  // 回傳 [{t, type: "cp"|"kick", name}]
  const out = [];
  for (let t = 0; t <= horizon; t++) {
    const phase = t % 10;
    const healthy = t < onsetMs;
    if (healthy || faultId === "skip") {
      if (phase === 1) out.push({ t, type: "cp", name: "A" });
      if (phase === 3 && (healthy || faultId !== "skip"))
        out.push({ t, type: "cp", name: "B" });
      if (phase === 5) out.push({ t, type: "cp", name: "C" });
      if (phase === 7) out.push({ t, type: "cp", name: "D" });
      if (phase === 9) out.push({ t, type: "kick" });
      continue;
    }
    if (faultId === "runaway" && phase === 9) out.push({ t, type: "kick" });
    if (faultId === "fast") {
      const k = (t - onsetMs) % 2;
      if (k === 0) {
        out.push({ t, type: "cp", name: "A" });
        out.push({ t, type: "cp", name: "B" });
      } else {
        out.push({ t, type: "cp", name: "C" });
        out.push({ t, type: "cp", name: "D" });
        out.push({ t, type: "kick" });
      }
    }
    // halt：沒有任何事件
  }
  return out;
}

export default {
  id: "1.3",
  name: "程式計數器",
  group: "CPU",
  classB: "stuck at（卡住）",
  classC: "DC fault",
  model:
    "主迴圈每 10 ms 一輪，依序經過檢查點 A、B、C、D，第 9 ms 餵狗。故障發生後程式流程照故障類型改變。",
  params: [
    { key: "timeoutMs", label: "看門狗逾時 ms", default: 50 },
    { key: "windowMinMs", label: "視窗下限 ms", default: 5 },
    { key: "horizonMs", label: "觀察時間 ms", default: 500 },
  ],
  faults: [
    {
      id: "halt",
      name: "程式計數器卡住，程式停住",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "PC 卡在同一個位址，程式不再前進，也不再餵狗。",
    },
    {
      id: "runaway",
      name: "跑飛到會餵狗的迴圈",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "程式跑飛到一個剛好會定時餵狗的地方（例如在計時器中斷裡餵狗），主流程已經不執行。",
    },
    {
      id: "skip",
      name: "跳過一段程式但準時餵狗",
      kind: "permanent",
      classes: ["C"],
      desc: "每輪跳過檢查點 B 那一段（例如安全檢查），但時間上完全正常。",
    },
    {
      id: "fast",
      name: "主迴圈異常變快",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "大部分程式被略過，主迴圈每 2 ms 就跑完一輪並餵狗。",
    },
  ],
  solutions: [
    {
      id: "wdt",
      classes: ["B"],
      name: "一般看門狗",
      desc: "超過逾時時間沒有餵狗就重置。",
      catches: "程式停住、卡在不餵狗的迴圈。",
      misses: "流程錯了但還是準時（或更快）餵狗的情況。",
    },
    {
      id: "window",
      classes: ["B", "C"],
      name: "視窗看門狗",
      desc: "太晚餵（超過逾時）或太早餵（低於視窗下限）都算錯。",
      catches: "程式停住、主迴圈異常變快。",
      misses: "時間正常但流程錯誤，例如跳過一段程式、在中斷裡定時餵狗。",
    },
    {
      id: "flowSig",
      classes: ["B", "C"],
      name: "程式流程簽章",
      desc: "餵狗前檢查這一輪是否依序經過 A→B→C→D，少一站或順序錯就不餵並報錯；另有逾時。",
      catches: "跳過程式段、跑飛、程式停住。",
      misses:
        "檢查點之間的細節錯誤；檢查點太少時，漏掉的區段仍看不到。迴圈變快但每輪順序都正確時，只有故障剛發生、那一輪順序被打斷時才可能抓到。",
    },
  ],
  simulate({ fault, solution, onsetMs, params, log, emit }) {
    const horizon = onsetMs + params.horizonMs;
    const marks = [];
    const all = events(fault.id, onsetMs, horizon);
    for (const e of all)
      marks.push(
        e.type === "cp"
          ? {
              t: e.t,
              lane: 0,
              label: e.name,
              tone: e.t >= onsetMs ? "warn" : "info",
            }
          : {
              t: e.t,
              lane: 1,
              label: "餵",
              tone: e.t >= onsetMs ? "warn" : "info",
              caption: `t=${e.t} ms 餵狗。`,
            }
      );
    faultEvent(emit, `t=${onsetMs} ms ${fault.desc}`);
    const finish = (detectAt, text) => {
      const t0 = Math.max(0, onsetMs - 30);
      const t1 =
        detectAt !== null ? detectAt + 15 : Math.min(horizon, onsetMs + 120);
      if (detectAt !== null)
        marks.push({
          t: detectAt,
          lane: 2,
          label: "抓到",
          tone: "bad",
          caption: text,
        });
      else
        marks.push({
          t: t1,
          lane: 2,
          label: "沒抓到",
          tone: "miss",
          caption: text,
        });
      timeline(emit, {
        t0,
        t1,
        onset: onsetMs,
        lanes: ["主程式檢查點", "餵狗", solution.name],
        marks: [
          {
            t: onsetMs,
            lane: 0,
            label: "故障",
            tone: "bad",
            caption: `t=${onsetMs} ms 故障發生：${fault.desc}`,
          },
          ...marks,
        ],
      });
    };
    let lastKick = 0; // 上電時看門狗從 0 開始計時
    let seq = "";
    for (const e of all) {
      // 逾時檢查（三種解法都有）
      if (e.t - lastKick > params.timeoutMs) break;
      if (e.type === "cp") {
        seq += e.name;
        continue;
      }
      if (e.t >= onsetMs) {
        const gap = e.t - lastKick;
        if (solution.id === "window" && gap < params.windowMinMs) {
          const text = `t=${e.t} ms 距上次餵狗只有 ${gap} ms，早於視窗下限 → 偵測。`;
          log(text);
          finish(e.t, text);
          return { detected: true, latencyMs: e.t - onsetMs };
        }
        if (solution.id === "flowSig" && seq !== "ABCD") {
          const text = `t=${e.t} ms 餵狗時流程簽章是「${seq || "（空）"}」，不是 ABCD → 偵測。`;
          log(text);
          finish(e.t, text);
          return { detected: true, latencyMs: e.t - onsetMs };
        }
      }
      lastKick = e.t;
      seq = "";
    }
    // 檢查逾時
    const expire = lastKick + params.timeoutMs + 1;
    if (expire <= horizon) {
      const text = `t=${expire} ms 超過 ${params.timeoutMs} ms 沒有餵狗 → 看門狗逾時，偵測。`;
      log(text);
      finish(expire, text);
      return { detected: true, latencyMs: expire - onsetMs };
    }
    const text = `觀察到 t=${horizon} ms，餵狗的時間和方式都通過這個解法的檢查 → 沒有偵測。`;
    log(text);
    finish(null, text);
    return { detected: false };
  },
};
