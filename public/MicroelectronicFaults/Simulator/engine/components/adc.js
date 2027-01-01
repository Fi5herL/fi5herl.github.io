import { timeline, fault as faultEvent } from "../anim.js";

// 7.2.1 A/D 轉換：12 位元 ADC，VREF 3.3 V，通道 A、B 量同一個感測訊號。

const VREF = 3.3;
const FULL = 4095;

function convert(v, vref, rng) {
  const code = Math.round((v / vref) * FULL + (rng.next() * 2 - 1));
  return Math.max(0, Math.min(FULL, code));
}
const toVolt = code => (code * VREF) / FULL;

export default {
  id: "7.2.1",
  name: "A/D、D/A 轉換",
  group: "輸入輸出",
  classB: "H.27 所列的故障條件",
  classC: "H.27 所列的故障條件",
  model:
    "感測訊號在 1.0–2.0 V 之間緩慢變化，通道 A、B 接同一個訊號。內部帶隙參考 1.2 V 直接進 ADC 核心，不經過通道前端。每 10 ms 取樣一次，含 ±1 LSB 雜訊。",
  params: [
    { key: "sampleMs", label: "取樣週期 ms", default: 10 },
    { key: "dualTolMv", label: "雙通道容許差 mV", default: 50 },
    { key: "bandgapTolPct", label: "參考電壓容差 %", default: 3 },
    { key: "horizonMs", label: "觀察時間 ms", default: 2000 },
  ],
  faults: [
    {
      id: "chStuck",
      name: "單一通道卡值",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "通道 A 的轉換結果卡在故障當下的值。",
    },
    {
      id: "chOpen",
      name: "輸入斷線讀值掉到 0",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "通道 A 的輸入斷線，讀到 0 V。",
    },
    {
      id: "chGain",
      name: "單一通道增益誤差 +8%",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "通道 A 前端放大倍率偏 +8%。",
    },
    {
      id: "chOffsetSmall",
      name: "單一通道偏移 +20 mV",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "通道 A 多了 20 mV 偏移（在容差內）。",
    },
    {
      id: "chOffsetBig",
      name: "單一通道偏移 +300 mV",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "通道 A 多了 300 mV 偏移。",
    },
    {
      id: "vrefDrift",
      name: "VREF 漂移 −10%",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "參考電壓掉到 2.97 V，所有通道一起偏高約 11%（共因）。",
    },
  ],
  solutions: [
    {
      id: "bandgap",
      classes: ["B", "C"],
      name: "量測內部參考電壓",
      desc: "每次取樣也量一次 1.2 V 帶隙，偏差超過 ±3% 判定 ADC 異常。",
      catches: "VREF 漂移、ADC 核心整體失效。",
      misses: "單一通道前端的故障（帶隙不走那條路）。",
    },
    {
      id: "dual",
      classes: ["B", "C"],
      name: "雙通道比對",
      desc: "通道 A、B 量同一個訊號，差超過 50 mV 就判定異常。",
      catches: "單一通道卡值、斷線、明顯的增益與偏移。",
      misses: "兩個通道共用 VREF 一起漂移（共因）；小於容差的偏移。",
    },
    {
      id: "range",
      classes: ["B"],
      name: "合理範圍檢查",
      desc: "讀值必須落在 0.2–3.0 V。",
      catches: "斷線、短路到電源或地這類跑出範圍的故障。",
      misses: "留在合理範圍內的所有錯誤（增益、偏移、VREF 漂移、卡在中間值）。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    let stuckCode = null;
    faultEvent(emit, `t=${onsetMs} ms ${fault.desc}`);
    const trace = [];
    const finish = (detectAt, text) => {
      if (!emit) return;
      const t0 = trace[0]?.t ?? onsetMs;
      const t1 = detectAt !== null ? detectAt + 30 : trace.at(-1).t;
      const lane = k => ({ sig: 0, a: 1, b: 2, bg: 3 })[k];
      const series = ["sig", "a", "b", "bg"].map(k => ({
        lane: lane(k),
        min: k === "bg" ? 1.0 : 0,
        max: k === "bg" ? 1.4 : 2.6,
        points: trace.map(p => [p.t, p[k]]),
      }));
      timeline(emit, {
        t0,
        t1,
        onset: onsetMs,
        lanes: [
          "實際訊號 V",
          "通道 A V",
          "通道 B V",
          "帶隙參考 V（應 1.2）",
          solution.name,
        ],
        series,
        marks: [
          {
            t: onsetMs,
            lane: 1,
            label: "故障",
            tone: "bad",
            caption: `t=${onsetMs} ms 故障發生：${fault.desc}`,
          },
          detectAt !== null
            ? {
                t: detectAt,
                lane: 4,
                label: "抓到",
                tone: "bad",
                caption: text,
              }
            : { t: t1, lane: 4, label: "沒抓到", tone: "miss", caption: text },
        ],
      });
    };
    if (emit)
      for (
        let t = Math.max(0, onsetMs - 200);
        t < onsetMs;
        t += params.sampleMs
      ) {
        const sig = 1.5 + 0.5 * Math.sin((2 * Math.PI * t) / 1000);
        trace.push({ t, sig, a: sig, b: sig, bg: 1.2 });
      }
    for (
      let t = onsetMs;
      t <= onsetMs + params.horizonMs;
      t += params.sampleMs
    ) {
      const sig = 1.5 + 0.5 * Math.sin((2 * Math.PI * t) / 1000);
      const vref = fault.id === "vrefDrift" ? VREF * 0.9 : VREF;
      let vA = sig;
      if (fault.id === "chGain") vA = sig * 1.08;
      if (fault.id === "chOffsetSmall") vA = sig + 0.02;
      if (fault.id === "chOffsetBig") vA = sig + 0.3;
      if (fault.id === "chOpen") vA = 0;
      let codeA = convert(vA, vref, rng);
      if (fault.id === "chStuck") {
        if (stuckCode === null) stuckCode = codeA;
        codeA = stuckCode;
      }
      const a = toVolt(codeA);
      const b = toVolt(convert(sig, vref, rng));
      const bg = toVolt(convert(1.2, vref, rng));
      let msg = null;
      if (
        solution.id === "bandgap" &&
        Math.abs(bg - 1.2) / 1.2 > params.bandgapTolPct / 100
      )
        msg = `帶隙讀到 ${bg.toFixed(3)} V（應為 1.200 V）`;
      if (solution.id === "dual" && Math.abs(a - b) * 1000 > params.dualTolMv)
        msg = `通道 A ${a.toFixed(3)} V、B ${b.toFixed(3)} V，相差 ${(Math.abs(a - b) * 1000).toFixed(0)} mV`;
      if (solution.id === "range" && (a < 0.2 || a > 3.0))
        msg = `讀值 ${a.toFixed(3)} V 超出 0.2–3.0 V`;
      trace.push({ t, sig, a, b, bg });
      if (msg) {
        log(`t=${t} ms ${msg} → 偵測。`);
        finish(t, `t=${t} ms ${msg} → 偵測。`);
        return { detected: true, latencyMs: t - onsetMs };
      }
      if (t === onsetMs)
        log(
          `t=${t} ms 實際訊號 ${sig.toFixed(3)} V，通道 A 讀到 ${a.toFixed(3)} V。`
        );
    }
    log(`觀察 ${params.horizonMs} ms，每次檢查都通過 → 沒有偵測。`);
    if (emit) trace.splice(80);
    finish(
      null,
      `觀察 ${params.horizonMs} ms，每次檢查都通過：這個解法看不到這種偏差，沒有偵測。`
    );
    return { detected: false };
  },
};
