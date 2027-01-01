// 3 時脈：主時脈 8 MHz，用獨立的參考時基交叉計數。
import { nextRunAt } from "../schedule.js";
import { timeline, fault as faultEvent } from "../anim.js";

const F_MAIN = 8_000_000;

export default {
  id: "3",
  name: "時脈",
  group: "時脈",
  classB: "頻率錯誤（石英振盪器只需考慮諧波與次諧波）",
  classC: "頻率錯誤（石英振盪器只需考慮諧波與次諧波）",
  model:
    "主時脈 8 MHz。內部 RC 參考的個體誤差 ±3%（每台不同），市電 50 Hz 的偏差 ±0.4%。在參考時基的一個時間窗內數主時脈的脈波數，和期望值比較。",
  params: [
    { key: "rcTolPct", label: "RC 比對容差 %", default: 10 },
    { key: "mainsTolPct", label: "市電比對容差 %", default: 2 },
  ],
  faults: [
    {
      id: "stop",
      name: "時脈停止",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "振盪器停振。",
    },
    {
      id: "double",
      name: "頻率變兩倍",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "石英振在諧波上，頻率變成兩倍。",
    },
    {
      id: "half",
      name: "頻率變一半",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "次諧波或分頻設定錯誤，頻率變一半。",
    },
    {
      id: "drift5",
      name: "頻率漂移 +5%",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "RC 或陶瓷振盪器老化、溫度造成 +5% 偏移。",
    },
    {
      id: "drift20",
      name: "頻率漂移 +20%",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "大幅偏移 +20%。",
    },
    {
      id: "jitter",
      name: "時脈抖動",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "每個週期長短不一（±20%），但平均頻率不變。",
    },
    {
      id: "common",
      name: "參考與主時脈同源一起變兩倍",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "內部 RC 參考其實和主時脈來自同一個 PLL，PLL 出錯時兩者一起變兩倍（共因故障）。",
    },
  ],
  solutions: [
    {
      id: "rc",
      classes: ["B", "C"],
      name: "與內部 RC 交叉計數",
      desc: "用內部 RC 計時 10 ms，期間數主時脈脈波，容差 ±10%（要吃下 RC 本身的誤差）。",
      catches: "停止、倍頻、減半、超過容差的大幅漂移。",
      misses: "容差內的漂移；抖動（平均值不變）；參考與被測同源時的共因故障。",
    },
    {
      id: "mains",
      classes: ["B", "C"],
      name: "與市電頻率交叉計數",
      desc: "用市電一個週期（20 ms）計時，市電很準，容差可設 ±2%。",
      catches: "停止、倍頻、減半、超過 2% 的漂移，也不受內部共因影響。",
      misses: "抖動；沒有接市電的產品用不了；市電本身頻率異常時要另外處理。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const rcErr = 1 + (rng.next() * 2 - 1) * 0.03;
    const mainsErr = 1 + (rng.next() * 2 - 1) * 0.004;
    let fMain = F_MAIN;
    let refScale = solution.id === "rc" ? rcErr : mainsErr;
    switch (fault.id) {
      case "stop":
        fMain = 0;
        break;
      case "double":
        fMain *= 2;
        break;
      case "half":
        fMain /= 2;
        break;
      case "drift5":
        fMain *= 1.05;
        break;
      case "drift20":
        fMain *= 1.2;
        break;
      case "common":
        fMain *= 2;
        if (solution.id === "rc") refScale *= 2;
        break;
    }
    const windowMs = solution.id === "rc" ? 10 : 20;
    const tol =
      (solution.id === "rc" ? params.rcTolPct : params.mainsTolPct) / 100;
    const expected = (F_MAIN * windowMs) / 1000;
    // 參考跑得快，時間窗就變短
    const realWindowS = windowMs / 1000 / refScale;
    let counted = fMain * realWindowS;
    if (fault.id === "jitter") {
      // 抖動：週期長短不一，但整個窗內的平均幾乎不變
      counted *= 1 + (rng.next() * 2 - 1) * 0.0005;
    }
    counted = Math.round(counted);
    const dev = (counted - expected) / expected;
    const at = nextRunAt(onsetMs, windowMs) + windowMs;
    const pct = (dev * 100).toFixed(2);
    faultEvent(emit, `t=${onsetMs} ms ${fault.desc}`);
    const draw = text => {
      if (!emit) return;
      // 畫面上每個時間窗畫 16 個脈波（實際是幾萬個），疏密代表頻率
      const t0 = at - 3 * windowMs;
      const marks = [
        {
          t: onsetMs,
          lane: 0,
          label: "故障",
          tone: "bad",
          caption: `t=${onsetMs} ms 故障發生：${fault.desc}`,
        },
      ];
      const base = windowMs / 16;
      let t = t0;
      while (t < at) {
        const after = t >= onsetMs;
        let step = base;
        if (after) {
          if (fMain === 0) break;
          step = base * (F_MAIN / fMain);
          if (fault.id === "jitter") step *= 1 + (rng.next() * 2 - 1) * 0.4;
        }
        marks.push({
          t: Math.round(t * 10) / 10,
          lane: 0,
          label: "",
          tone: after ? "warn" : "info",
        });
        t += step;
      }
      for (let k = t0; k <= at; k += windowMs) {
        const len = k >= onsetMs ? windowMs / refScale : windowMs;
        marks.push({ t: k, lane: 1, label: "開始", tone: "info" });
        if (k + len <= at + 0.01)
          marks.push({ t: k + len, lane: 1, label: "結束", tone: "info" });
      }
      marks.push({
        t: at,
        lane: 2,
        label: Math.abs(dev) > tol ? "抓到" : "沒抓到",
        tone: Math.abs(dev) > tol ? "bad" : "miss",
        caption: text,
      });
      timeline(emit, {
        t0,
        t1: at + 1,
        onset: onsetMs,
        lanes: [
          "主時脈（示意疏密）",
          solution.id === "rc" ? "內部 RC 時間窗" : "市電週期時間窗",
          "計數比對",
        ],
        marks,
      });
    };
    if (fault.id === "stop")
      log(
        "主時脈停止時程式也會停；實務上要靠獨立 RC 驅動的看門狗或硬體時脈監控把它攔下來。"
      );
    if (Math.abs(dev) > tol) {
      const text = `t=${at} ms 數到 ${counted} 個脈波，期望 ${expected}（偏差 ${pct}%，容差 ±${tol * 100}%）→ 偵測。`;
      log(text);
      draw(text);
      return { detected: true, latencyMs: at - onsetMs };
    }
    const text = `t=${at} ms 數到 ${counted} 個脈波，期望 ${expected}（偏差 ${pct}%），在容差 ±${tol * 100}% 內 → 沒有偵測。`;
    log(text);
    draw(text);
    return { detected: false };
  },
};
