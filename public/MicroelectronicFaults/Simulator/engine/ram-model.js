// 位元導向的 RAM 模型與功能故障基元（van de Goor 的分類）。
// 一次只注入一個故障，讓覆蓋率可以明確歸因。
import { runMarch, marchOpsPerCell, resolveMarch } from "./march.js";

export const RAM_FAULT_CLASSES = ["SAF", "TF", "AF", "CFin", "CFid", "CFst"];

export const RAM_FAULT_LABELS = {
  SAF: "單元卡住 SAF",
  TF: "轉態故障 TF",
  AF: "位址解碼故障 AF",
  CFin: "反相耦合 CFin",
  CFid: "冪等耦合 CFid",
  CFst: "狀態耦合 CFst",
};

// fault 範例：
// { type: "SAF", cell, value }
// { type: "TF", cell, dir: "up" | "down" }        // up：0→1 寫不進去
// { type: "CFin", aggressor, victim, trigger: "up" | "down" }
// { type: "CFid", aggressor, victim, trigger, value }
// { type: "CFst", aggressor, victim, state, value }
// { type: "AF", kind: "none", address, read: "bus" | 0 }
// { type: "AF", kind: "map", address, cell }       // 位址 a 存取到 b 格
// { type: "AF", kind: "multi", address, cell }     // 位址 a 同時存取 a、b 格
export function createRam(size, fault = null, { initial } = {}) {
  const cells = new Uint8Array(size);
  if (initial) initial.forEach((v, i) => (cells[i] = v & 1));
  let bus = 0;

  const decode = addr => {
    if (fault?.type === "AF" && fault.address === addr) {
      if (fault.kind === "none") return [];
      if (fault.kind === "map") return [fault.cell];
      if (fault.kind === "multi") return [addr, fault.cell];
    }
    return [addr];
  };

  const enforceState = () => {
    if (fault?.type === "CFst" && cells[fault.aggressor] === fault.state) {
      cells[fault.victim] = fault.value;
    }
  };

  const writeCell = (c, v) => {
    const old = cells[c];
    let next = v & 1;
    if (fault?.type === "SAF" && fault.cell === c) next = fault.value;
    if (fault?.type === "TF" && fault.cell === c) {
      if (fault.dir === "up" && old === 0 && next === 1) next = 0;
      if (fault.dir === "down" && old === 1 && next === 0) next = 1;
    }
    cells[c] = next;
    if (
      (fault?.type === "CFin" || fault?.type === "CFid") &&
      fault.aggressor === c &&
      old !== next
    ) {
      const dir = next === 1 ? "up" : "down";
      if (dir === fault.trigger) {
        cells[fault.victim] =
          fault.type === "CFin" ? cells[fault.victim] ^ 1 : fault.value;
      }
    }
    enforceState();
  };

  if (fault?.type === "SAF") cells[fault.cell] = fault.value;
  enforceState();

  return {
    size,
    cells,
    fault,
    write(addr, v) {
      bus = v & 1;
      for (const c of decode(addr)) writeCell(c, v);
    },
    read(addr) {
      const list = decode(addr);
      let value;
      if (list.length === 0) {
        value = fault.read === "bus" ? bus : fault.read;
      } else {
        value = 1;
        for (const c of list) value &= cells[c];
      }
      bus = value;
      return value;
    },
  };
}

// 產生某一類故障的全集（N 格記憶體）。
export function faultUniverse(cls, n) {
  const out = [];
  const pairs = [];
  for (let a = 0; a < n; a++)
    for (let v = 0; v < n; v++) if (a !== v) pairs.push([a, v]);
  switch (cls) {
    case "SAF":
      for (let c = 0; c < n; c++)
        for (const value of [0, 1]) out.push({ type: "SAF", cell: c, value });
      break;
    case "TF":
      for (let c = 0; c < n; c++)
        for (const dir of ["up", "down"])
          out.push({ type: "TF", cell: c, dir });
      break;
    case "AF":
      for (let a = 0; a < n; a++)
        for (const read of ["bus", 0])
          out.push({ type: "AF", kind: "none", address: a, read });
      for (const [a, b] of pairs) {
        out.push({ type: "AF", kind: "map", address: a, cell: b });
        out.push({ type: "AF", kind: "multi", address: a, cell: b });
      }
      break;
    case "CFin":
      for (const [aggressor, victim] of pairs)
        for (const trigger of ["up", "down"])
          out.push({ type: "CFin", aggressor, victim, trigger });
      break;
    case "CFid":
      for (const [aggressor, victim] of pairs)
        for (const trigger of ["up", "down"])
          for (const value of [0, 1])
            out.push({ type: "CFid", aggressor, victim, trigger, value });
      break;
    case "CFst":
      for (const [aggressor, victim] of pairs)
        for (const state of [0, 1])
          for (const value of [0, 1])
            out.push({ type: "CFst", aggressor, victim, state, value });
      break;
    default:
      throw new Error(`未知的故障類別 ${cls}`);
  }
  return out;
}

export function describeRamFault(f) {
  const arrow = d => (d === "up" ? "↑" : "↓");
  switch (f.type) {
    case "SAF":
      return `第 ${f.cell} 格卡 ${f.value}`;
    case "TF":
      return `第 ${f.cell} 格 ${f.dir === "up" ? "0→1" : "1→0"} 寫不進去`;
    case "CFin":
      return `第 ${f.aggressor} 格${arrow(f.trigger)}時，第 ${f.victim} 格反相`;
    case "CFid":
      return `第 ${f.aggressor} 格${arrow(f.trigger)}時，第 ${f.victim} 格被設成 ${f.value}`;
    case "CFst":
      return `第 ${f.aggressor} 格為 ${f.state} 時，第 ${f.victim} 格被固定成 ${f.value}`;
    case "AF":
      if (f.kind === "none")
        return `位址 ${f.address} 沒有對到任何格（讀到${f.read === "bus" ? "匯流排殘值" : "下拉的 0"}）`;
      if (f.kind === "map") return `位址 ${f.address} 存取到第 ${f.cell} 格`;
      return `位址 ${f.address} 同時存取第 ${f.address}、${f.cell} 格`;
    default:
      return JSON.stringify(f);
  }
}

// 單故障模擬：每類故障逐一注入，第一次讀錯就算偵測。
export function ramCoverage(nameOrNotation, { n = 8, classes } = {}) {
  const notation = resolveMarch(nameOrNotation);
  const result = {
    notation,
    n,
    opsPerCell: marchOpsPerCell(notation),
    totalOps: marchOpsPerCell(notation) * n,
  };
  const clean = runMarch(createRam(n), notation, { stopAtFirst: false });
  result.faultFreeErrors = clean.mismatch ? 1 : 0;
  for (const cls of classes ?? RAM_FAULT_CLASSES) {
    const universe = faultUniverse(cls, n);
    const missed = [];
    let detected = 0;
    for (const f of universe) {
      if (runMarch(createRam(n, f), notation).mismatch) detected++;
      else missed.push(f);
    }
    result[cls] = {
      detected,
      total: universe.length,
      rate: detected / universe.length,
      missed,
    };
  }
  return result;
}
