// MCU 方塊圖與單點失效傳播動畫。
import { MCU } from "./engine/index.js";

const NS = "http://www.w3.org/2000/svg";
const W = 780;
const H = 480;

function s(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const center = b => [b.x + b.w / 2, b.y + b.h / 2];
const busY = () => {
  const b = MCU.block("bus");
  return b.y + b.h / 2;
};

// 兩個方塊之間的走線：經過匯流排的就沿著匯流排走
function route(a, b) {
  const A = MCU.block(a);
  const B = MCU.block(b);
  const [ax, ay] = center(A);
  const [bx, by] = center(B);
  if (a === "bus")
    return [
      [bx, busY()],
      [bx, by],
    ];
  if (b === "bus")
    return [
      [ax, ay],
      [ax, busY()],
    ];
  return [
    [ax, ay],
    [bx, by],
  ];
}

export function drawMcu({
  highlight = [],
  active = null,
  done = [],
  onBlock,
} = {}) {
  const svg = s("svg", {
    viewBox: `0 0 ${W} ${H}`,
    class: "mcu-svg",
    role: "img",
    "aria-label": "常見 MCU 方塊圖",
  });
  svg.append(
    s("rect", {
      x: 10,
      y: 10,
      width: 600,
      height: 460,
      rx: 14,
      class: "mcu-chip",
    })
  );
  svg.append(
    s(
      "text",
      { x: 22, y: 470 - 8, class: "mcu-chip-label" },
      "MCU（示意：常見家電 MCU 的共同結構）"
    )
  );
  svg.append(
    s("rect", {
      x: 205,
      y: 38,
      width: 230,
      height: 112,
      rx: 10,
      class: "mcu-core",
    })
  );
  svg.append(s("text", { x: 212, y: 34, class: "mcu-small" }, "CPU 核心"));
  for (const [a, b] of MCU.edges) {
    const pts = route(a, b);
    svg.append(
      s("polyline", {
        points: pts.map(p => p.join(",")).join(" "),
        class: "mcu-edge",
      })
    );
  }
  for (const b of MCU.blocks) {
    const cls = [
      "mcu-block",
      b.ext ? "mcu-ext" : "",
      highlight.includes(b.id) ? "mcu-hl" : "",
      active === b.id ? "mcu-active" : "",
      done.includes(b.id) ? "mcu-done" : "",
    ].join(" ");
    const g = s("g", {
      class: cls,
      "data-block": b.id,
      tabindex: "0",
      role: "button",
    });
    g.append(s("rect", { x: b.x, y: b.y, width: b.w, height: b.h, rx: 8 }));
    const words = b.name.split("（");
    g.append(
      s(
        "text",
        {
          x: b.x + b.w / 2,
          y: b.y + b.h / 2 + (words[1] ? -2 : 4),
          "text-anchor": "middle",
        },
        words[0]
      )
    );
    if (words[1])
      g.append(
        s(
          "text",
          {
            x: b.x + b.w / 2,
            y: b.y + b.h / 2 + 13,
            "text-anchor": "middle",
            class: "mcu-small",
          },
          `（${words[1]}`
        )
      );
    if (onBlock) {
      g.addEventListener("click", () => onBlock(b.id));
      g.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onBlock(b.id);
        }
      });
    }
    svg.append(g);
  }
  return svg;
}

// 單點失效傳播：一步一步點亮方塊，紅點沿著走線移動
let timer = null;

export function stopPropagation() {
  clearInterval(timer);
  timer = null;
}

export function mountPropagation(host, componentId, { onBlock } = {}) {
  stopPropagation();
  const info = MCU.components[componentId];
  const steps = info.path;
  let k = 0;
  const stage = document.createElement("div");
  stage.className = "mcu-stage";
  const caption = document.createElement("div");
  caption.className = "mcu-caption";
  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = "secondary";
  const draw = () => {
    const done = steps.slice(0, k).map(p => p.block);
    const svg = drawMcu({
      highlight: info.blocks,
      active: steps[k].block,
      done,
      onBlock,
    });
    if (k > 0) {
      const pts = route(steps[k - 1].block, steps[k].block);
      svg.append(
        s("polyline", {
          points: pts.map(p => p.join(",")).join(" "),
          class: "mcu-flow",
        })
      );
      const [x, y] = pts.at(-1);
      svg.append(s("circle", { cx: x, cy: y, r: 7, class: "mcu-pulse" }));
    }
    stage.replaceChildren(svg);
    const last = k === steps.length - 1;
    caption.className = `mcu-caption${last ? " tone-bad" : ""}`;
    caption.textContent = `${k + 1}/${steps.length}　${MCU.block(steps[k].block).name}：${steps[k].text}${last ? `　後果：${info.impact}` : ""}`;
  };
  const stop = () => {
    stopPropagation();
    playBtn.textContent = "▶ 播放";
  };
  const play = () => {
    if (k >= steps.length - 1) k = 0;
    stopPropagation();
    playBtn.textContent = "⏸ 暫停";
    draw();
    timer = setInterval(() => {
      if (k >= steps.length - 1) return stop();
      k++;
      draw();
    }, 1800);
  };
  const go = d => {
    stop();
    k = Math.max(0, Math.min(steps.length - 1, k + d));
    draw();
  };
  playBtn.addEventListener("click", () => (timer ? stop() : play()));
  const btn = (label, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "secondary";
    b.textContent = label;
    b.addEventListener("click", fn);
    return b;
  };
  const controls = document.createElement("div");
  controls.className = "player-controls";
  controls.append(
    btn("◀ 上一步", () => go(-1)),
    playBtn,
    btn("下一步 ▶", () => go(1))
  );
  host.replaceChildren(stage, caption, controls);
  draw();
  const reduce =
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) stop();
  else play();
}
