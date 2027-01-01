// March 記號解析與執行。
// 記號範例：{⇕(w0);⇑(r0,w1);⇓(r1,w0)}，也接受 u/d/b 或 ↑/↓/↕。

const ORDER = {
  "⇑": "up",
  "↑": "up",
  u: "up",
  U: "up",
  "⇓": "down",
  "↓": "down",
  d: "down",
  D: "down",
  "⇕": "any",
  "↕": "any",
  b: "any",
  B: "any",
};

export const MARCH_LIBRARY = {
  "MATS+": "{⇕(w0);⇑(r0,w1);⇓(r1,w0)}",
  "MATS++": "{⇕(w0);⇑(r0,w1);⇓(r1,w0,r0)}",
  "March X": "{⇕(w0);⇑(r0,w1);⇓(r1,w0);⇕(r0)}",
  "March Y": "{⇕(w0);⇑(r0,w1,r1);⇓(r1,w0,r0);⇕(r0)}",
  "March C− 缺最後讀": "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇓(r0,w1);⇓(r1,w0)}",
  "March C−": "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇓(r0,w1);⇓(r1,w0);⇕(r0)}",
  "March C": "{⇕(w0);⇑(r0,w1);⇑(r1,w0);⇕(r0);⇓(r0,w1);⇓(r1,w0);⇕(r0)}",
  "March A": "{⇕(w0);⇑(r0,w1,w0,w1);⇑(r1,w0,w1);⇓(r1,w0,w1,w0);⇓(r0,w1,w0)}",
  "March B":
    "{⇕(w0);⇑(r0,w1,r1,w0,r0,w1);⇑(r1,w0,w1);⇓(r1,w0,w1,w0);⇓(r0,w1,w0)}",
  "March SS":
    "{⇕(w0);⇑(r0,r0,w0,r0,w1);⇑(r1,r1,w1,r1,w0);⇓(r0,r0,w0,r0,w1);⇓(r1,r1,w1,r1,w0);⇕(r0)}",
  "全寫 0 讀 0 再全寫 1 讀 1": "{⇑(w0);⇑(r0);⇑(w1);⇑(r1)}",
};

export function resolveMarch(nameOrNotation) {
  return MARCH_LIBRARY[nameOrNotation] ?? nameOrNotation;
}

export function parseMarch(input) {
  if (Array.isArray(input)) return input;
  let text = resolveMarch(String(input)).replace(/\s+/g, "");
  if (text.startsWith("{")) {
    if (!text.endsWith("}")) throw new Error("March 記號缺少右大括號 }");
    text = text.slice(1, -1);
  }
  if (!text) throw new Error("March 記號是空的");
  return text.split(";").map((raw, i) => {
    const m = raw.match(/^(.)\(([^()]*)\)$/u);
    if (!m) throw new Error(`第 ${i + 1} 個元素格式錯誤：「${raw}」`);
    const order = ORDER[m[1]];
    if (!order) throw new Error(`第 ${i + 1} 個元素的方向「${m[1]}」看不懂`);
    const ops = m[2].split(",").map(tok => {
      const om = tok.match(/^([rw])([01])$/);
      if (!om) throw new Error(`第 ${i + 1} 個元素的操作「${tok}」看不懂`);
      return { op: om[1], value: Number(om[2]) };
    });
    return { order, ops };
  });
}

export function marchOpsPerCell(input) {
  return parseMarch(input).reduce((n, el) => n + el.ops.length, 0);
}

// 在記憶體模型上執行 March。mem 需提供 size、read(a)、write(a, v)。
export function runMarch(mem, input, { stopAtFirst = true, trace } = {}) {
  const elements = parseMarch(input);
  let ops = 0;
  let mismatch = null;
  for (let e = 0; e < elements.length; e++) {
    const { order, ops: list } = elements[e];
    for (let i = 0; i < mem.size; i++) {
      const addr = order === "down" ? mem.size - 1 - i : i;
      for (const { op, value } of list) {
        ops++;
        if (op === "w") {
          mem.write(addr, value);
          if (trace) trace.push({ element: e, addr, op, value });
        } else {
          const actual = mem.read(addr);
          const ok = actual === value;
          if (trace) trace.push({ element: e, addr, op, value, actual, ok });
          if (!ok && !mismatch) {
            mismatch = { element: e, address: addr, expected: value, actual };
            if (stopAtFirst) return { mismatch, ops };
          }
        }
      }
    }
  }
  return { mismatch, ops };
}
