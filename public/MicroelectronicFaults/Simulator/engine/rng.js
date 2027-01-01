// 可重現的亂數產生器（mulberry32）。同一個種子永遠得到同一串數字，
// 讓教學示範和自動測試的結果可以重現。
export function createRng(seed = 1) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min, max) => min + Math.floor(next() * (max - min + 1));
  const pick = arr => arr[Math.floor(next() * arr.length)];
  const chance = p => next() < p;
  const bytes = n => Array.from({ length: n }, () => int(0, 255));
  return { next, int, pick, chance, bytes };
}
