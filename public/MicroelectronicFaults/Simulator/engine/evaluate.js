// 執行單次模擬、多次隨機試驗的統計，以及整個組件的覆蓋矩陣。
import { createRng } from "./rng.js";
import {
  getComponent,
  findFault,
  findSolution,
  defaultParams,
} from "./catalog.js";

function requireComponent(ref) {
  const c = getComponent(ref);
  if (!c) throw new Error(`找不到組件「${ref}」`);
  return c;
}

export function simulate(componentRef, faultRef, solutionRef, options = {}) {
  const component = requireComponent(componentRef);
  const fault = findFault(component, faultRef);
  const solution = findSolution(component, solutionRef);
  const rng = createRng(options.seed ?? 1);
  const onsetMs = options.onsetMs ?? rng.int(1, 1000);
  const params = { ...defaultParams(component), ...(options.params ?? {}) };
  const log = [
    `t=${onsetMs} ms 注入${fault.kind === "transient" ? "暫時性" : "永久性"}故障「${fault.name}」，解法「${solution.name}」。`,
  ];
  // 動畫腳本：只有要求 trace 時才收集，平常不花額外時間
  const events = options.trace ? [] : null;
  const out = component.simulate({
    component,
    fault,
    solution,
    rng,
    onsetMs,
    params,
    log: line => log.push(line),
    emit: events ? e => events.push(e) : null,
  });
  const applicable = out.applicable !== false;
  const result = {
    applicable,
    detected: applicable && out.detected === true,
    latencyMs: applicable && out.detected ? out.latencyMs : null,
    corrected: out.corrected === true,
    onsetMs,
    log,
  };
  if (events) {
    if (!events.some(e => e.type === "fault"))
      events.unshift({ type: "fault", caption: log[0] });
    if (!events.some(e => e.type === "frame" || e.type === "timeline"))
      events.push({
        type: "frame",
        scene: "grid",
        rows: [],
        caption: log.slice(1).join(" "),
      });
    events.push({
      type: "result",
      applicable,
      detected: result.detected,
      latencyMs: result.latencyMs,
      caption: log.at(-1),
    });
    result.events = compressFrames(events);
  }
  return result;
}

// 動畫格數太多時，保留開頭、結尾與出錯的格，中間略過
function compressFrames(events, head = 30, tail = 40) {
  const frames = events.filter(e => e.type === "frame");
  if (frames.length <= head + tail + 10) return events;
  const keep = new Set([
    ...frames.slice(0, head),
    ...frames.slice(-tail),
    ...frames.filter(f => f.tone === "bad"),
  ]);
  const out = [];
  let skipped = 0;
  for (const e of events) {
    if (e.type === "frame" && !keep.has(e)) {
      skipped++;
      continue;
    }
    if (skipped && e.type === "frame") {
      out.push({
        ...e,
        caption: `（中間略過 ${skipped} 步）${e.caption ?? ""}`,
      });
      skipped = 0;
      continue;
    }
    out.push(e);
  }
  return out;
}

const round1 = x => Math.round(x * 10) / 10;

export function evaluate(componentRef, faultRef, solutionRef, options = {}) {
  const trials = options.trials ?? 200;
  const seed = options.seed ?? 1;
  const frtMs = options.frtMs;
  let detected = 0;
  let within = 0;
  let applicable = true;
  const lat = [];
  for (let i = 0; i < trials; i++) {
    const r = simulate(componentRef, faultRef, solutionRef, {
      seed: seed * 100003 + i * 7919 + 1,
      params: options.params,
    });
    if (!r.applicable) {
      applicable = false;
      break;
    }
    if (r.detected) {
      detected++;
      lat.push(r.latencyMs);
      if (frtMs === undefined || r.latencyMs <= frtMs) within++;
    }
  }
  if (!applicable) {
    return {
      applicable: false,
      trials,
      detected: 0,
      detectionRate: 0,
      latency: null,
      frtMs: frtMs ?? null,
      withinFrtRate: 0,
    };
  }
  return {
    applicable: true,
    trials,
    detected,
    detectionRate: detected / trials,
    latency: lat.length
      ? {
          min: round1(Math.min(...lat)),
          avg: round1(lat.reduce((a, b) => a + b, 0) / lat.length),
          max: round1(Math.max(...lat)),
        }
      : null,
    frtMs: frtMs ?? null,
    withinFrtRate: within / trials,
  };
}

export function coverageMatrix(componentRef, options = {}) {
  const component = requireComponent(componentRef);
  const cells = {};
  for (const f of component.faults) {
    cells[f.id] = {};
    for (const s of component.solutions) {
      cells[f.id][s.id] = evaluate(component, f.id, s.id, {
        trials: options.trials ?? 100,
        seed: options.seed ?? 1,
        params: options.params,
        frtMs: options.frtMs,
      });
    }
  }
  return {
    component: { id: component.id, name: component.name },
    faults: component.faults.map(({ id, name, kind }) => ({ id, name, kind })),
    solutions: component.solutions.map(({ id, name }) => ({ id, name })),
    cells,
  };
}
