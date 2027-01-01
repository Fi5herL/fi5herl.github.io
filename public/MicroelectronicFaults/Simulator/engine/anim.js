// 動畫腳本的小工具。元件在模擬時呼叫 emit 送出畫面：
// - grid：一格一格的快照（記憶體、暫存器、封包位元），播放器依序播放
// - timeline：一條時間軸，播放器用播放線從左掃到右

export const bitsOf = (v, w = 8) =>
  Array.from({ length: w }, (_, i) => (v >>> (w - 1 - i)) & 1);

export function frame(
  emit,
  { rows, marks = {}, side = [], caption, tone = "info" }
) {
  emit?.({ type: "frame", scene: "grid", rows, marks, side, caption, tone });
}

export function fault(emit, caption) {
  emit?.({ type: "fault", caption });
}

export function timeline(
  emit,
  { t0, t1, lanes, marks = [], series = [], onset }
) {
  emit?.({
    type: "timeline",
    scene: "timeline",
    t0,
    t1,
    lanes,
    marks: marks.filter(m => m.t >= t0 && m.t <= t1),
    series: series.map(s => ({
      ...s,
      points: s.points.filter(([t]) => t >= t0 && t <= t1),
    })),
    onset,
  });
}
