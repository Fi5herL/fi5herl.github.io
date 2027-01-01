// 6.2 外部通訊定址：感測節點 1 每 10 ms 送資料給控制器節點 3，節點 2 也在同一條匯流排上。
import { crc8, hex } from "../crc.js";
import { nextRunAt } from "../schedule.js";

const SCENARIO = {
  dstBit: {
    frame: { src: 1, dst: 2 },
    sentDst: 3,
    receiver: 2,
    expectSrc: 1,
    text: "送給節點 3 的框，目的位址欄位第 0 位元出錯變成 2，被節點 2 收下（節點 2 平常也會收節點 1 的資料）",
  },
  wrongSrc: {
    frame: { src: 4, dst: 3 },
    sentDst: 3,
    receiver: 3,
    expectSrc: 1,
    text: "節點 4 設定錯誤，把自己的資料送給節點 3，框本身完整",
  },
  multi: {
    frame: { src: 1, dst: 3 },
    sentDst: 3,
    receiver: 2,
    expectSrc: 1,
    text: "節點 2 的硬體位址過濾失效，把送給節點 3 的框也收下（多重定址）",
  },
};

export default {
  id: "6.2",
  name: "外部通訊：定址",
  group: "外部通訊",
  classB: "錯誤定址",
  classC: "錯誤定址與多重定址",
  model:
    "框格式：來源、目的、4 位元組資料、CRC-8。感測節點 1 送資料給控制器節點 3。",
  params: [{ key: "periodMs", label: "封包週期 ms", default: 10 }],
  faults: [
    {
      id: "dstBit",
      name: "目的位址欄位位元錯誤",
      kind: "transient",
      classes: ["B", "C"],
      desc: "線路雜訊剛好打在目的位址欄位，框被送到別的節點。",
    },
    {
      id: "wrongSrc",
      name: "收到非預期來源的封包",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "別的節點送來的完整封包，被當成預期來源的資料。",
    },
    {
      id: "multi",
      name: "位址過濾失效，多個節點收下",
      kind: "permanent",
      classes: ["C"],
      desc: "接收端位址過濾故障，收下不是給自己的框。",
    },
  ],
  solutions: [
    {
      id: "crcData",
      name: "CRC 只算資料欄位",
      desc: "CRC 只保護資料，不含來源與目的。",
      catches: "資料欄位的錯誤。",
      misses: "任何位址欄位的錯誤與送錯對象，框看起來完全正常。",
    },
    {
      id: "crcAll",
      name: "CRC 含位址欄位",
      desc: "CRC 把來源、目的和資料一起算。",
      catches: "位址欄位在傳輸中被改掉。",
      misses: "別的節點送出的合法框（CRC 是對的）；接收端沒核對來源時的冒名。",
    },
    {
      id: "idCheck",
      name: "接收端核對來源與目的",
      desc: "軟體檢查目的是不是自己、來源是不是這種訊息應有的節點。",
      catches: "送錯對象、位址過濾失效、來源不對。",
      misses: "目的欄位剛好被改成自己的位址、來源又合法時。",
    },
    {
      id: "idCrc",
      name: "核對來源目的＋CRC 含位址",
      desc: "兩者一起用。",
      catches: "本模型所有定址故障。",
      misses: "已經通過 CRC 的合法框若內容過時，要靠 6.3 的序號與逾時。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log }) {
    const s = SCENARIO[fault.id];
    const data = rng.bytes(4);
    const sent = { src: s.frame.src, dst: s.sentDst };
    const crcSent =
      solution.id === "crcData"
        ? crc8(data)
        : crc8([sent.src, sent.dst, ...data]);
    const rx = s.frame;
    const at = nextRunAt(onsetMs, params.periodMs);
    log(`t=${at} ms ${s.text}。`);
    const reasons = [];
    if (solution.id === "crcAll" || solution.id === "idCrc") {
      const c = crc8([rx.src, rx.dst, ...data]);
      if (c !== crcSent)
        reasons.push(`CRC 重算 ${hex(c)} ≠ 框內 ${hex(crcSent)}`);
    }
    if (solution.id === "idCheck" || solution.id === "idCrc") {
      if (rx.dst !== s.receiver)
        reasons.push(`目的 ${rx.dst} 不是自己（節點 ${s.receiver}）`);
      if (rx.src !== s.expectSrc)
        reasons.push(`來源 ${rx.src} 不是預期的節點 ${s.expectSrc}`);
    }
    if (reasons.length) {
      log(`節點 ${s.receiver} 檢查：${reasons.join("；")} → 偵測並丟棄。`);
      return { detected: true, latencyMs: at - onsetMs };
    }
    log(
      `節點 ${s.receiver} 的檢查全部通過，把這個框當成給自己的正確資料 → 沒有偵測。`
    );
    return { detected: false };
  },
};
