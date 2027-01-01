import { timeline, fault as faultEvent } from "../anim.js";

// 6.3 外部通訊時序：每 10 ms 一包，帶 4 位元序號（0–15 循環）。

function arrivals(faultId, onsetMs, horizon, period) {
  const list = [];
  const first = Math.ceil(onsetMs / period);
  let lastArrival = -1;
  for (let k = 0; k * period <= horizon; k++) {
    const t = k * period;
    const seq = k % 16;
    if (k < first) {
      list.push({ t, seq });
      continue;
    }
    switch (faultId) {
      case "lost":
        if (k !== first) list.push({ t, seq });
        break;
      case "dup":
        list.push({ t, seq });
        if (k === first) list.push({ t: t + 1, seq });
        break;
      case "delay":
        // 傳送端被卡住 30 ms，期間的封包排隊，之後依序補送
        lastArrival =
          t < onsetMs + 30
            ? onsetMs + 30 + (k - first)
            : Math.max(t, lastArrival + 1);
        list.push({ t: lastArrival, seq });
        break;
      case "reorder":
        if (k === first) list.push({ t: t + period + 1, seq });
        else list.push({ t, seq });
        break;
      case "stop":
        break;
    }
  }
  return list.sort((a, b) => a.t - b.t);
}

export default {
  id: "6.3",
  name: "外部通訊：時序",
  group: "外部通訊",
  classB: "傳送時間點錯誤、順序錯誤",
  classC: "傳送時間點錯誤、順序錯誤",
  model: "傳送端每 10 ms 送一包，序號 0–15 循環。接收端監控收包間隔與序號。",
  params: [
    { key: "periodMs", label: "封包週期 ms", default: 10 },
    { key: "timeoutMs", label: "逾時 ms", default: 25 },
    { key: "horizonMs", label: "觀察時間 ms", default: 300 },
  ],
  faults: [
    {
      id: "lost",
      name: "遺失一包",
      kind: "transient",
      classes: ["B", "C"],
      desc: "其中一包沒有送到。",
    },
    {
      id: "dup",
      name: "同一包收到兩次",
      kind: "transient",
      classes: ["B", "C"],
      desc: "重送機制或閘道造成同一包重複。",
    },
    {
      id: "delay",
      name: "延遲 30 ms",
      kind: "transient",
      classes: ["B", "C"],
      desc: "傳送端被卡住 30 ms，之後依序補送。",
    },
    {
      id: "reorder",
      name: "兩包順序顛倒",
      kind: "transient",
      classes: ["B", "C"],
      desc: "經過閘道時兩包順序互換。",
    },
    {
      id: "stop",
      name: "傳送端停止",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "傳送端當機或斷線，不再送任何封包。",
    },
  ],
  solutions: [
    {
      id: "timeout",
      classes: ["B"],
      name: "逾時監控",
      desc: "超過逾時時間沒有收到新封包就判定異常。",
      catches: "傳送端停止、長時間延遲。",
      misses: "遺失單一包（間隔只有 20 ms，小於逾時）、重複、亂序。",
    },
    {
      id: "seq",
      classes: ["B"],
      name: "序號檢查",
      desc: "每包序號必須是上一包加 1。",
      catches: "遺失、重複、亂序。",
      misses:
        "延遲但順序正確；傳送端完全停止（沒有封包就沒有序號可比）；序號回繞太快時的整輪遺失。",
    },
    {
      id: "both",
      classes: ["B", "C"],
      name: "逾時＋序號",
      desc: "兩者一起用。",
      catches: "本模型所有時序故障。",
      misses:
        "逾時設太長時偵測變慢；序號位元太少時，遺失剛好 16 的倍數包會看不出來。",
    },
  ],
  simulate({ fault, solution, onsetMs, params, log, emit }) {
    const horizon = onsetMs + params.horizonMs;
    const list = arrivals(fault.id, onsetMs, horizon, params.periodMs);
    const useTimeout = solution.id !== "seq";
    const useSeq = solution.id !== "timeout";
    faultEvent(emit, `t=${onsetMs} ms ${fault.desc}`);
    const finish = (detectAt, text) => {
      if (!emit) return;
      const t0 = Math.max(0, onsetMs - 30);
      const t1 = detectAt !== null ? detectAt + 10 : onsetMs + 90;
      const marks = [
        {
          t: onsetMs,
          lane: 0,
          label: "故障",
          tone: "bad",
          caption: `t=${onsetMs} ms 故障發生：${fault.desc}`,
        },
      ];
      for (let k = 0; k * params.periodMs <= t1; k++) {
        const t = k * params.periodMs;
        const stopped = fault.id === "stop" && t >= onsetMs;
        if (!stopped)
          marks.push({ t, lane: 0, label: `#${k % 16}`, tone: "info" });
      }
      for (const p of list)
        marks.push({
          t: p.t,
          lane: 1,
          label: `#${p.seq}`,
          tone: p.t >= onsetMs ? "warn" : "info",
          caption: `t=${p.t} ms 收到序號 ${p.seq}`,
        });
      marks.push(
        detectAt !== null
          ? { t: detectAt, lane: 2, label: "抓到", tone: "bad", caption: text }
          : { t: t1, lane: 2, label: "沒抓到", tone: "miss", caption: text }
      );
      timeline(emit, {
        t0,
        t1,
        onset: onsetMs,
        lanes: ["傳送端（序號）", "接收端（序號）", solution.name],
        marks,
      });
    };
    let last = null;
    for (const p of list) {
      if (last && useTimeout && p.t - last.t > params.timeoutMs) {
        const at = last.t + params.timeoutMs + 1;
        if (at >= onsetMs) {
          const text = `t=${at} ms 超過 ${params.timeoutMs} ms 沒有收到封包 → 逾時偵測。`;
          log(text);
          finish(at, text);
          return { detected: true, latencyMs: at - onsetMs };
        }
      }
      if (last && useSeq && p.seq !== (last.seq + 1) % 16) {
        const text = `t=${p.t} ms 收到序號 ${p.seq}，上一包是 ${last.seq} → 序號錯誤偵測。`;
        log(text);
        finish(p.t, text);
        return { detected: true, latencyMs: p.t - onsetMs };
      }
      last = p;
    }
    if (last && useTimeout && horizon - last.t > params.timeoutMs) {
      const at = last.t + params.timeoutMs + 1;
      const text = `t=${at} ms 超過 ${params.timeoutMs} ms 沒有收到封包 → 逾時偵測。`;
      log(text);
      finish(at, text);
      return { detected: true, latencyMs: at - onsetMs };
    }
    const text = "收包間隔都在逾時內、序號也都連續 → 沒有偵測。";
    log(text);
    finish(null, text);
    return { detected: false };
  },
};
