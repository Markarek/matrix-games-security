/** Numerical Recipes 32-bit LCG; reproducible experiments only, not cryptographic. */
export function createSeededRandom(seed: number): () => number {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed: целое от 0 до 4294967295.');
  let state = seed >>> 0;
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
}

export function sampleDistribution(weights: number[], rng: () => number): number {
  if (!weights.length || weights.some((w) => !Number.isFinite(w) || w < 0)) throw new Error('Некорректное распределение.');
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (!Number.isFinite(total) || total <= 0) throw new Error('Сумма весов должна быть положительной и конечной.');
  const r = rng();
  if (!Number.isFinite(r) || r < 0 || r >= 1) throw new Error('Генератор должен вернуть число из [0, 1).');
  let cumulative = 0;
  let last = -1;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] === 0) continue;
    last = i;
    cumulative += weights[i] / total;
    if (r < cumulative) return i;
  }
  return last;
}

/** Hidden manual gameplay uses browser CSPRNG, independently of experiment seeds. */
export function secureRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
}
