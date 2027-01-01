// 介面行為測試：學員應該點一下就看到結果，不需要另外按「執行」。
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { components } from "../engine/index.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let dom;
let d;

const click = el =>
  el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
const change = (el, value) => {
  el.value = value;
  el.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
};
const buttonTexts = () =>
  [...d.querySelectorAll("button")].map(b => b.textContent.trim());

before(async () => {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  dom = new JSDOM(html, { url: "https://example.test/sim/#c=4.2" });
  for (const k of ["window", "document", "location", "history", "Node"])
    globalThis[k] = dom.window[k];
  globalThis.fetch = async p => ({
    ok: true,
    text: async () => fs.readFileSync(path.join(dir, p), "utf8"),
  });
  d = dom.window.document;
  await import("../app.js");
});

after(() => {
  // 切到沒有動畫的分頁，停掉播放計時器
  click(d.querySelector('.tabs button[data-tab="spec"]'));
});

test("四個分頁：組件故障、MCU 架構、RAM March 實驗室、說明與規格", () => {
  assert.equal(d.querySelectorAll(".tabs button").length, 4);
});

test("組件頁有 MCU 方塊圖，標出這個組件的位置，並演出單點失效怎麼傳到負載", () => {
  assert.ok(d.querySelector('#mcuCard [data-block="sram"].mcu-hl'));
  const cap = () => d.querySelector("#mcuCard .mcu-caption").textContent;
  const first = cap();
  const next = [...d.querySelectorAll("#mcuCard button")].find(b =>
    b.textContent.includes("下一步")
  );
  click(next);
  assert.notEqual(cap(), first);
  assert.match(d.querySelector("#mcuCard").textContent, /常見架構/);
});

test("打開就看到覆蓋矩陣（預設 Class B）和第一個故障的詳細結果，不用按任何按鈕", () => {
  const c = components.find(x => x.id === "4.2");
  const classB = c.faults.filter(f => f.classes.includes("B"));
  assert.equal(
    d.querySelectorAll(".matrix td.cell").length,
    classB.length * c.solutions.length
  );
  assert.equal(
    d.querySelectorAll("#results tbody tr").length,
    c.solutions.length
  );
});

test("沒有「執行」類的按鈕", () => {
  for (const label of [
    "執行模擬",
    "產生覆蓋矩陣",
    "計算覆蓋率",
    "開始逐步執行",
  ])
    assert.ok(!buttonTexts().includes(label), label);
});

test("點矩陣的一列就換成那個故障的詳細結果", () => {
  click(d.querySelector('[data-class="C"]'));
  const rows = d.querySelectorAll(".matrix tbody tr");
  click(rows[3].querySelector("th"));
  assert.match(d.querySelector("#results h3").textContent, /暫時性位元翻轉/);
});

test("點一格只顯示那個故障，並把那個解法標示出來", () => {
  const cell = d
    .querySelectorAll(".matrix tbody tr")[1]
    .querySelectorAll("td")[0];
  click(cell);
  assert.match(d.querySelector("#results h3").textContent, /轉態故障/);
  assert.ok(d.querySelector("#results tr.picked"));
});

test("手機用的下拉選單選組件，馬上換內容", () => {
  change(d.querySelector("#componentSelect"), "3");
  assert.match(d.querySelector(".comp-head h2").textContent, /時脈/);
  assert.equal(d.querySelectorAll("#results tbody tr").length, 2);
});

test("改參數會自動重算", () => {
  const before = d.querySelector("#results").textContent;
  const input = d.querySelector('input[data-param="rcTolPct"]');
  change(input, "4");
  assert.notEqual(d.querySelector("#results").textContent, before);
});

test("March 實驗室：打開就有覆蓋率，換演算法自動重算", () => {
  click(d.querySelector('.tabs button[data-tab="march"]'));
  const table = () => d.querySelector("#marchCoverage").textContent;
  assert.match(table(), /March C−|10N/);
  change(d.querySelector("#marchAlgo"), "MATS+");
  assert.match(d.querySelector("#marchCoverage h3").textContent, /5N/);
});

test("March 實驗室：選一個故障就直接顯示記憶體格子", () => {
  change(d.querySelector("#stepFault"), "0");
  assert.equal(d.querySelectorAll(".mem-cell").length, 8);
});

test("MCU 架構分頁：點方塊看介紹，再點組件就跳過去", () => {
  click(d.querySelector('.tabs button[data-tab="mcu"]'));
  click(d.querySelector('#tab-mcu [data-block="clock"]'));
  assert.match(d.querySelector("#mcuInfo").textContent, /時脈/);
  click(d.querySelector('#mcuInfo [data-component="3"]'));
  assert.match(d.querySelector(".comp-head h2").textContent, /時脈/);
});

test("有 Class B／C 切換，Class B 不列出只有 Class C 要求的故障", () => {
  click(d.querySelector('.tabs button[data-tab="faults"]'));
  change(d.querySelector("#componentSelect"), "4.2");
  click(d.querySelector('[data-class="B"]'));
  const names = [...d.querySelectorAll(".matrix tbody th")].map(
    x => x.textContent
  );
  assert.ok(!names.some(n => n.includes("耦合故障")));
  click(d.querySelector('[data-class="C"]'));
  const namesC = [...d.querySelectorAll(".matrix tbody th")].map(
    x => x.textContent
  );
  assert.ok(namesC.some(n => n.includes("耦合故障")));
});

test("選了故障就出現動畫，可以換解法、跳到結論", () => {
  const rows = d.querySelectorAll(".matrix tbody tr");
  click(rows[0].querySelector("th"));
  assert.ok(d.querySelector("#anim .scene"), "沒有動畫畫面");
  const pills = d.querySelectorAll("#anim [data-solution]");
  assert.ok(pills.length >= 2);
  click(pills[1]);
  assert.ok(pills[1].getAttribute("aria-pressed") !== null);
  click(
    [...d.querySelectorAll("#anim button")].find(b =>
      b.textContent.includes("結論")
    )
  );
  assert.match(d.querySelector("#anim .caption").textContent, /偵測/);
});
