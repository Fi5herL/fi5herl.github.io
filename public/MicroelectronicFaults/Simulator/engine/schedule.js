// 時間軸工具：解法照週期執行，算出故障發生後第一次抓到它的時間。

// 週期性工作在 phase + k·period 執行，找出 t 之後（含 t）的第一次。
export function nextRunAt(t, periodMs, phaseMs = 0) {
  if (t <= phaseMs) return phaseMs;
  return phaseMs + Math.ceil((t - phaseMs) / periodMs) * periodMs;
}

// 分段掃描：記憶體切成數段，每隔 slicePeriodMs 掃一段，輪流掃完再從頭。
// verifyAt = "slice"：掃到故障所在那一段時就能判斷（例如分段 March）。
// verifyAt = "pass"：要等一整輪算完才比對（例如整區 CRC），而且故障必須
// 在該段被掃到之前就發生，才會算進這一輪。
export function scanDetectTime(
  onsetMs,
  {
    unitIndex,
    units,
    unitsPerSlice,
    slicePeriodMs,
    phaseMs = 0,
    verifyAt = "slice",
  }
) {
  const slices = Math.ceil(units / unitsPerSlice);
  const seg = Math.floor(unitIndex / unitsPerSlice);
  const k0 = Math.max(0, Math.ceil((onsetMs - phaseMs) / slicePeriodMs));
  const k = k0 + ((((seg - k0) % slices) + slices) % slices);
  if (verifyAt === "slice") return phaseMs + k * slicePeriodMs;
  const kEnd = k + (slices - 1 - seg);
  return phaseMs + kEnd * slicePeriodMs;
}
