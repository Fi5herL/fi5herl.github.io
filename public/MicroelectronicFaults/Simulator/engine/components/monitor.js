// 8 監控與比較器：過溫比較器在 80 °C 跳脫。

function temperature(t, events) {
  return events.some(s => t >= s && t < s + 200) ? 85 : 60;
}

export default {
  id: "8",
  name: "監控裝置與比較器",
  group: "監控",
  classB: "任何超出靜態與動態功能規格的輸出",
  classC: "任何超出靜態與動態功能規格的輸出",
  model:
    "過溫比較器門檻 80 °C。平常 60 °C，偶爾（平均每 4 秒）升到 85 °C 持續 200 ms。故障發生在上電之後。",
  params: [
    { key: "testPeriodMs", label: "定期測試週期 ms", default: 1000 },
    { key: "horizonMs", label: "觀察時間 ms", default: 10000 },
  ],
  faults: [
    {
      id: "stuckOk",
      name: "比較器輸出卡在正常",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "輸出永遠是「正常」，真的過溫也不會跳脫（危險側）。",
    },
    {
      id: "stuckTrip",
      name: "比較器輸出卡在跳脫",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "輸出永遠是「跳脫」（安全側，機器會停）。",
    },
    {
      id: "drift95",
      name: "門檻漂移到 95 °C",
      kind: "permanent",
      classes: ["B", "C"],
      desc: "比較器門檻漂移，要到 95 °C 才跳脫。",
    },
  ],
  solutions: [
    {
      id: "powerOn",
      name: "只在上電時測試",
      desc: "開機時注入測試訊號確認比較器會跳脫，之後不再測。",
      catches: "開機前就已經壞掉的比較器。",
      misses: "運轉中才壞掉的任何監控故障。",
    },
    {
      id: "periodic",
      name: "定期注入測試訊號",
      desc: "每隔一段時間注入相當於 85 °C 的測試訊號，確認會跳脫、撤除後會復歸。",
      catches: "卡在正常、卡在跳脫、門檻漂移超過測試值。",
      misses:
        "兩次測試之間的故障要等到下一次測試；門檻只小幅漂移（仍低於 85 °C）時看不出來。",
    },
    {
      id: "redundant",
      name: "兩個比較器互相比對",
      desc: "兩個獨立比較器看同一個溫度，輸出不一致就報錯。",
      catches: "其中一個的任何故障，只要當時溫度讓兩者輸出應該不同。",
      misses: "要等到溫度真的接近門檻才看得出來；兩個一起壞（共因）時抓不到。",
    },
  ],
  simulate({ fault, solution, rng, onsetMs, params, log }) {
    const events = [];
    for (
      let t = rng.int(500, 4000);
      t < onsetMs + params.horizonMs;
      t += rng.int(2000, 6000)
    )
      events.push(t);
    const healthy = temp => (temp > 80 ? 1 : 0);
    const faulty = temp =>
      fault.id === "stuckOk"
        ? 0
        : fault.id === "stuckTrip"
          ? 1
          : temp > 95
            ? 1
            : 0;
    if (fault.id === "stuckTrip")
      log(
        "這個故障會讓機器一直停在安全狀態，屬於安全側故障；以下看解法能不能主動指出比較器壞了。"
      );
    if (solution.id === "powerOn") {
      log(
        `t=0 ms 上電測試通過（那時比較器還正常）。t=${onsetMs} ms 才發生故障，之後不再測試 → 沒有偵測。`
      );
      return { detected: false };
    }
    if (solution.id === "periodic") {
      const at = Math.ceil(onsetMs / params.testPeriodMs) * params.testPeriodMs;
      const tripAtTest = faulty(85);
      const releasedAfter = faulty(60) === 0;
      if (tripAtTest !== 1 || !releasedAfter) {
        log(
          `t=${at} ms 注入 85 °C 測試訊號：輸出 ${tripAtTest ? "跳脫" : "正常"}；撤除後 ${releasedAfter ? "復歸" : "仍跳脫"} → 偵測。`
        );
        return { detected: true, latencyMs: at - onsetMs };
      }
      log(`t=${at} ms 測試訊號下輸出正確 → 沒有偵測。`);
      return { detected: false };
    }
    for (let t = onsetMs; t <= onsetMs + params.horizonMs; t += 10) {
      const temp = temperature(t, events);
      if (healthy(temp) !== faulty(temp)) {
        log(`t=${t} ms 溫度 ${temp} °C：兩個比較器輸出不一致 → 偵測。`);
        return { detected: true, latencyMs: t - onsetMs };
      }
    }
    log(`觀察 ${params.horizonMs} ms，兩個比較器輸出一直一致 → 沒有偵測。`);
    return { detected: false };
  },
};
