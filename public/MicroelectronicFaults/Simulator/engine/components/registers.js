// 1.1 CPU 暫存器：8 個 8 位元通用暫存器（R0–R7）。
import { nextRunAt } from "../schedule.js";
import { hex } from "../crc.js";
import { bitsOf, frame, fault as faultEvent } from "../anim.js";

const REGS = 8;

function createRegisterFile(fault, initial) {
  const store = Uint8Array.from(initial);
  const bit = (v, b) => (v >> b) & 1;
  const force = (r, v) => {
    if ((fault.type === "sa0" || fault.type === "sa1") && fault.reg === r) {
      return fault.type === "sa1"
        ? v | (1 << fault.bit)
        : v & ~(1 << fault.bit);
    }
    return v;
  };
  return {
    write(r, v) {
      store[r] = force(r, v & 0xff);
    },
    read(r) {
      let v = store[r];
      if (fault.type === "bridge") {
        const { a, b } = fault;
        const wired = bit(store[a.reg], a.bit) & bit(store[b.reg], b.bit);
        if (r === a.reg) v = (v & ~(1 << a.bit)) | (wired << a.bit);
        if (r === b.reg) v = (v & ~(1 << b.bit)) | (wired << b.bit);
      }
      return v & 0xff;
    },
  };
}

function sampleFault(id, rng) {
  if (id === "sa0" || id === "sa1")
    return { type: id, reg: rng.int(0, REGS - 1), bit: rng.int(0, 7) };
  const ra = rng.int(0, REGS - 1);
  let rb = rng.int(0, REGS - 2);
  if (rb >= ra) rb++;
  return {
    type: "bridge",
    a: { reg: ra, bit: rng.int(0, 7) },
    b: { reg: rb, bit: rng.int(0, 7) },
  };
}

function describe(f) {
  if (f.type === "bridge")
    return `R${f.a.reg}.b${f.a.bit} 與 R${f.b.reg}.b${f.b.bit} 橋接（wired-AND）`;
  return `R${f.reg}.b${f.bit} 卡 ${f.type === "sa1" ? 1 : 0}`;
}

const TESTS = {
  fillEach(rf, check, setNote) {
    for (let r = 0; r < REGS; r++) {
      for (const p of [0x55, 0xaa]) {
        rf.write(r, p);
        setNote(`R${r} 寫 ${hex(p)} 後馬上`);
        if (check(r, p)) return true;
      }
    }
    return false;
  },
  fillAll(rf, check, setNote) {
    for (const p of [0x55, 0xaa]) {
      for (let r = 0; r < REGS; r++) rf.write(r, p);
      setNote(`全部寫 ${hex(p)} 後，`);
      for (let r = 0; r < REGS; r++) if (check(r, p)) return true;
    }
    return false;
  },
  walk(rf, check) {
    for (let r = 0; r < REGS; r++) {
      for (let k = 0; k < 8; k++) {
        for (const [bg, p] of [
          [0x00, 1 << k],
          [0xff, ~(1 << k) & 0xff],
        ]) {
          for (let x = 0; x < REGS; x++) rf.write(x, bg);
          rf.write(r, p);
          for (let x = 0; x < REGS; x++)
            if (check(x, x === r ? p : bg)) return true;
        }
      }
    }
    return false;
  },
};

export default {
  id: "1.1",
  name: "CPU 暫存器",
  group: "CPU",
  classB: "stuck at（卡住）",
  classC: "DC fault（含暫存器之間的橋接）",
  model:
    "8 個 8 位元通用暫存器 R0–R7。測試時暫存器裡原本放著應用程式的值（隨機）。SP、PC、狀態暫存器有唯讀位，不能用一般寫讀方式測，這裡不含。",
  params: [{ key: "periodMs", label: "暫存器自測週期 ms", default: 10 }],
  faults: [
    {
      id: "sa0",
      name: "暫存器位元卡 0",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某個暫存器的某一位元永遠讀到 0。",
    },
    {
      id: "sa1",
      name: "暫存器位元卡 1",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "某個暫存器的某一位元永遠讀到 1。",
    },
    {
      id: "bridge",
      name: "暫存器間位元橋接",
      kind: "permanent",
      classes: ["C"],
      desc: "兩個不同暫存器的位元短路，讀出為兩者的 AND（Class C 的 DC fault）。",
    },
  ],
  solutions: [
    {
      id: "fillEach",
      classes: ["B"],
      name: "逐一寫讀 0x55/0xAA",
      desc: "每個暫存器寫 0x55 立刻讀回，再寫 0xAA 讀回。",
      catches: "每個位元都寫過 0 和 1，所有單一位元卡住都抓得到。",
      misses:
        "寫完立刻讀自己，橋接的另一端放的是什麼值不受控制，橋接只能碰運氣。",
    },
    {
      id: "fillAll",
      classes: ["B"],
      name: "全部寫 0x55 再全部讀，換 0xAA",
      desc: "所有暫存器同時填同一個圖樣再讀回。",
      catches: "單一位元卡住；不同位元位置（奇偶不同）之間的橋接。",
      misses:
        "所有暫存器圖樣相同，同一位元位置或同奇偶位置之間的橋接兩端永遠同值，抓不到。",
    },
    {
      id: "walk",
      classes: ["B", "C"],
      name: "暫存器檔 Walking 1/0",
      desc: "其他暫存器放 0x00（或 0xFF）背景，目標暫存器走一個 1（或 0），每一步讀回全部暫存器。",
      catches: "單一位元卡住，以及任意兩個暫存器位元之間的橋接。",
      misses: "測試時間較長（8×8×2 步）；唯讀位和特殊暫存器仍要另外處理。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log, emit }) {
    const f = sampleFault(fault.id, rng);
    const rf = createRegisterFile(f, rng.bytes(REGS));
    const marksFault =
      f.type === "bridge"
        ? [
            [f.a.reg, 7 - f.a.bit],
            [f.b.reg, 7 - f.b.bit],
          ]
        : [[f.reg, 7 - f.bit]];
    const view = () =>
      Array.from({ length: REGS }, (_, r) => ({
        label: `R${r}`,
        cells: bitsOf(rf.read(r)),
      }));
    frame(emit, {
      rows: view(),
      caption: "暫存器裡放著應用程式正在用的值（這是 CPU 讀出來看到的內容）。",
    });
    log(`故障位置：${describe(f)}。`);
    faultEvent(emit, `故障位置：${describe(f)}（橘框）。`);
    frame(emit, {
      rows: view(),
      marks: { fault: marksFault },
      caption: `故障發生：${describe(f)}。自測開始。`,
    });
    let first = null;
    let note = "";
    const check = (r, expected, quiet = false) => {
      const actual = rf.read(r);
      const ok = actual === expected;
      if (!ok) first = { r, expected, actual };
      if (emit && (!quiet || !ok)) {
        const bad = bitsOf(actual)
          .map((b, c) => (b !== bitsOf(expected)[c] ? [r, c] : null))
          .filter(Boolean);
        frame(emit, {
          rows: view(),
          marks: { fault: marksFault, activeRows: [r], bad },
          side: [
            { label: "應讀到", value: hex(expected) },
            { label: "實際讀到", value: hex(actual) },
          ],
          caption: `${note}讀 R${r}：應為 ${hex(expected)}，讀到 ${hex(actual)} ${ok ? "✓" : "✗ 不一樣！"}`,
          tone: ok ? "info" : "bad",
        });
      }
      return !ok;
    };
    const runAt = nextRunAt(onsetMs, params.periodMs);
    const detected = TESTS[solution.id](rf, check, n => (note = n));
    if (detected) {
      log(
        `t=${runAt} ms 自測讀 R${first.r} 得到 ${hex(first.actual)}，應為 ${hex(first.expected)} → 偵測。`
      );
      return { detected: true, latencyMs: runAt - onsetMs };
    }
    log(`t=${runAt} ms 自測跑完，每次讀回都和預期相同 → 沒有偵測。`);
    frame(emit, {
      rows: view(),
      marks: { fault: marksFault },
      caption: "自測跑完，每次讀回都和預期相同：故障藏起來了，沒有被抓到。",
      tone: "miss",
    });
    return { detected: false };
  },
};
