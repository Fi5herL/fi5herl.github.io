// 動畫播放器：把模擬器送出的動畫腳本（grid 快照或 timeline 時間軸）播出來。

const SVG = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat())
    if (c !== null && c !== undefined && c !== false)
      e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return e;
}

function svg(tag, attrs = {}, text) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const has = (list, r, c) => (list ?? []).some(([a, b]) => a === r && b === c);

// ---------- 把腳本轉成一格一格 ----------
function buildFrames(events) {
  const result = events.at(-1);
  const tl = events.find(e => e.type === "timeline");
  if (tl) {
    const steps = 70;
    const frames = [];
    const span = tl.t1 - tl.t0 || 1;
    for (let i = 0; i <= steps; i++) {
      const t = tl.t0 + (span * i) / steps;
      const passed = tl.marks.filter(m => m.caption && m.t <= t);
      const last = passed.at(-1);
      frames.push({
        kind: "timeline",
        t,
        caption:
          last?.caption ??
          "時間軸從左往右跑，注意紅色虛線（故障發生）之後的變化。",
        tone:
          last?.tone === "bad"
            ? "bad"
            : last?.tone === "miss"
              ? "miss"
              : "info",
      });
    }
    frames.push({
      kind: "timeline",
      t: tl.t1,
      caption: result.caption,
      tone: result.detected ? "bad" : "miss",
      end: true,
    });
    return { frames, tl, result };
  }
  const frames = [];
  let pendingFault = null;
  for (const e of events) {
    if (e.type === "fault") pendingFault = e.caption;
    if (e.type !== "frame") continue;
    frames.push({ kind: "grid", ...e, faultNote: pendingFault });
    pendingFault = null;
  }
  const last = frames.at(-1) ?? { kind: "grid", rows: [] };
  frames.push({
    ...last,
    caption: result.caption,
    tone:
      result.applicable === false ? "info" : result.detected ? "bad" : "miss",
    end: true,
  });
  return { frames, result };
}

// ---------- grid 畫面 ----------
function drawGrid(f) {
  const m = f.marks ?? {};
  const rows = (f.rows ?? []).map((row, r) =>
    el(
      "div",
      {
        class: `g-row${(m.activeRows ?? []).includes(r) ? " g-active-row" : ""}`,
      },
      el("div", { class: "g-label" }, row.label),
      el(
        "div",
        { class: "g-cells" },
        row.cells.map((v, c) =>
          el(
            "div",
            {
              class: [
                "g-cell",
                v === 1 ? "g-one" : v === 0 ? "g-zero" : "g-text",
                has(m.fault, r, c) ? "g-fault" : "",
                has(m.active, r, c) ? "g-active" : "",
                has(m.bad, r, c) ? "g-bad" : "",
              ].join(" "),
            },
            String(v)
          )
        )
      )
    )
  );
  const side = (f.side ?? []).map(s =>
    el(
      "div",
      { class: "g-side-item" },
      el("span", {}, s.label),
      el("b", {}, String(s.value))
    )
  );
  return el(
    "div",
    { class: "scene grid-scene" },
    el("div", { class: "g-rows" }, rows),
    side.length ? el("div", { class: "g-side" }, side) : null
  );
}

// ---------- timeline 畫面 ----------
function drawTimeline(tl, t, width) {
  const W = Math.max(320, width);
  const left = 118;
  const laneH = 46;
  const H = tl.lanes.length * laneH + 26;
  const x = v => left + ((v - tl.t0) / (tl.t1 - tl.t0 || 1)) * (W - left - 10);
  const root = svg("svg", {
    class: "scene timeline-scene",
    viewBox: `0 0 ${W} ${H}`,
    width: "100%",
    role: "img",
  });
  tl.lanes.forEach((name, i) => {
    const y = i * laneH;
    root.append(
      svg("rect", {
        x: 0,
        y,
        width: W,
        height: laneH,
        class: i % 2 ? "tl-band2" : "tl-band",
      })
    );
    root.append(
      svg("text", { x: 6, y: y + laneH / 2 + 4, class: "tl-lane" }, name)
    );
  });
  for (const s of tl.series) {
    const y0 = s.lane * laneH;
    const yv = v =>
      y0 + laneH - 8 - ((v - s.min) / (s.max - s.min || 1)) * (laneH - 16);
    let d = "";
    let prev = null;
    for (const [pt, v] of s.points) {
      if (pt > t) break;
      const px = x(pt).toFixed(1);
      const py = yv(v).toFixed(1);
      if (!d) d = `M${px},${py}`;
      else if (s.step) d += `H${px}V${py}`;
      else d += `L${px},${py}`;
      prev = [px, py];
    }
    if (d)
      root.append(
        svg("path", {
          d,
          class: `tl-series${s.lane === 1 || s.lane === 2 ? " tl-series2" : ""}`,
        })
      );
    if (prev)
      root.append(
        svg("circle", { cx: prev[0], cy: prev[1], r: 3, class: "tl-dot" })
      );
  }
  if (tl.onset !== undefined && tl.onset >= tl.t0 && tl.onset <= t)
    root.append(
      svg("line", {
        x1: x(tl.onset),
        x2: x(tl.onset),
        y1: 0,
        y2: H - 20,
        class: "tl-onset",
      })
    );
  for (const m of tl.marks) {
    if (m.t > t) continue;
    const y = m.lane * laneH;
    const cx = x(m.t);
    const cls = `tl-mark tl-${m.tone ?? "info"}`;
    if (m.label === "")
      root.append(
        svg("line", {
          x1: cx,
          x2: cx,
          y1: y + 14,
          y2: y + laneH - 10,
          class: cls,
        })
      );
    else {
      root.append(
        svg("line", {
          x1: cx,
          x2: cx,
          y1: y + 8,
          y2: y + laneH - 8,
          class: cls,
        })
      );
      root.append(
        svg(
          "text",
          { x: cx + 2, y: y + 16, class: `tl-label tl-${m.tone ?? "info"}` },
          m.label
        )
      );
    }
  }
  root.append(
    svg("line", { x1: x(t), x2: x(t), y1: 0, y2: H - 20, class: "tl-playhead" })
  );
  root.append(
    svg(
      "text",
      { x: left, y: H - 6, class: "tl-axis" },
      `${Math.round(tl.t0)} ms`
    )
  );
  root.append(
    svg(
      "text",
      { x: W - 10, y: H - 6, class: "tl-axis", "text-anchor": "end" },
      `${Math.round(tl.t1)} ms`
    )
  );
  root.append(
    svg(
      "text",
      { x: x(t), y: H - 6, class: "tl-axis tl-now", "text-anchor": "middle" },
      `t=${Math.round(t)}`
    )
  );
  return root;
}

// ---------- 播放器 ----------
let current = null;

export function mountPlayer(host, events) {
  current?.destroy();
  const { frames, tl, result } = buildFrames(events);
  let k = 0;
  let timer = null;
  let speed = 1;
  const stage = el("div", { class: "stage" });
  const caption = el("div", { class: "caption" });
  const note = el("div", { class: "fault-note" });
  const scrub = el("input", {
    type: "range",
    min: 0,
    max: frames.length - 1,
    value: 0,
    "aria-label": "動畫進度",
  });
  const playBtn = el(
    "button",
    { class: "secondary", type: "button" },
    "⏸ 暫停"
  );
  const reduce =
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;

  const draw = () => {
    const f = frames[k];
    stage.replaceChildren(
      f.kind === "timeline"
        ? drawTimeline(tl, f.t, stage.clientWidth || 640)
        : drawGrid(f)
    );
    caption.className = `caption tone-${f.tone ?? "info"}${f.end ? " caption-end" : ""}`;
    caption.textContent = f.end
      ? `${result.applicable === false ? "不適用：" : result.detected ? "結論：偵測到。" : "結論：沒有偵測。"}${f.caption ?? ""}`
      : (f.caption ?? "");
    note.textContent = f.faultNote ? `⚡ ${f.faultNote}` : "";
    scrub.value = k;
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
    playBtn.textContent = "▶ 播放";
  };
  const play = () => {
    if (k >= frames.length - 1) k = 0;
    clearInterval(timer);
    playBtn.textContent = "⏸ 暫停";
    const base = tl ? 110 : 650;
    timer = setInterval(() => {
      if (k >= frames.length - 1) return stop();
      k++;
      draw();
    }, base / speed);
  };
  const go = i => {
    stop();
    k = Math.max(0, Math.min(frames.length - 1, i));
    draw();
  };
  playBtn.addEventListener("click", () => (timer ? stop() : play()));
  scrub.addEventListener("input", e => go(Number(e.target.value)));
  const speedSel = el(
    "select",
    {
      "aria-label": "播放速度",
      onchange: e => {
        speed = Number(e.target.value);
        if (timer) play();
      },
    },
    [0.5, 1, 2, 4].map(v =>
      el("option", { value: v, selected: v === 1 ? "" : null }, `${v}×`)
    )
  );
  const controls = el(
    "div",
    { class: "player-controls" },
    el(
      "button",
      { class: "secondary", type: "button", onclick: () => go(k - 1) },
      "◀ 上一步"
    ),
    playBtn,
    el(
      "button",
      { class: "secondary", type: "button", onclick: () => go(k + 1) },
      "下一步 ▶"
    ),
    el(
      "button",
      {
        class: "secondary",
        type: "button",
        onclick: () => go(frames.length - 1),
      },
      "⏭ 跳到結論"
    ),
    speedSel
  );
  host.replaceChildren(note, stage, caption, scrub, controls);
  draw();
  if (reduce) stop();
  else play();
  current = { destroy: stop };
  return current;
}

export function stopPlayer() {
  current?.destroy();
}
