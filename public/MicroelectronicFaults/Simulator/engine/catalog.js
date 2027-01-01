// Table H.1 組件目錄（依標準的組件編號排序）。
import registers from "./components/registers.js";
import instruction from "./components/instruction.js";
import pc from "./components/pc.js";
import interrupt from "./components/interrupt.js";
import clock from "./components/clock.js";
import flash from "./components/flash.js";
import ram from "./components/ram.js";
import addressing from "./components/addressing.js";
import datapath from "./components/datapath.js";
import commData from "./components/comm-data.js";
import commAddress from "./components/comm-address.js";
import commTiming from "./components/comm-timing.js";
import dio from "./components/dio.js";
import adc from "./components/adc.js";
import mux from "./components/mux.js";
import monitor from "./components/monitor.js";
import custom from "./components/custom.js";

export const components = [
  registers,
  instruction,
  pc,
  interrupt,
  clock,
  flash,
  ram,
  addressing,
  datapath,
  commData,
  commAddress,
  commTiming,
  dio,
  adc,
  mux,
  monitor,
  custom,
];

const match = (item, ref) => item.id === ref || item.name === ref;

export function getComponent(ref) {
  if (ref && typeof ref === "object") return ref;
  return components.find(c => match(c, ref)) ?? null;
}

export function findFault(component, ref) {
  const f = component.faults.find(x => match(x, ref));
  if (!f) throw new Error(`組件 ${component.id} 沒有故障「${ref}」`);
  return f;
}

export function findSolution(component, ref) {
  const s = component.solutions.find(x => match(x, ref));
  if (!s) throw new Error(`組件 ${component.id} 沒有解法「${ref}」`);
  return s;
}

export function defaultParams(component) {
  return Object.fromEntries(
    (component.params ?? []).map(p => [p.key, p.default])
  );
}
