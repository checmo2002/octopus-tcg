/**
 * RNG có seed (mulberry32). Trạng thái được lưu trong GameState.rng
 * để cùng seed + cùng chuỗi hành động luôn cho cùng kết quả (replay chính xác).
 */
export function nextRandom(stateHolder: { rng: number }): number {
  let t = (stateHolder.rng = (stateHolder.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomInt(stateHolder: { rng: number }, maxExclusive: number): number {
  return Math.floor(nextRandom(stateHolder) * maxExclusive);
}

export function shuffle<T>(stateHolder: { rng: number }, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(stateHolder, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** RNG độc lập cho bot / mô phỏng (không đụng vào RNG của trận). */
export function makeRng(seed: number): { rng: number } {
  return { rng: seed | 0 };
}
