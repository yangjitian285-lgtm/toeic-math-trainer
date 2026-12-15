import { ITEM_A, ITEM_SD, L_TABLE, LEVEL_OFFSET, PARTS, R_TABLE, SKILLS, type PartKey, type SkillKey } from './config';

export function sigmoid(x: number): number {
  if (x >= 0) return 1.0 / (1.0 + Math.exp(-x));
  const e = Math.exp(x);
  return e / (1.0 + e);
}

export function logit(p: number): number {
  const clamped = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  return Math.log(clamped / (1 - clamped));
}

export function marginalP(
  theta: number,
  mu: number,
  c: number,
  a: number = ITEM_A,
  sd: number = ITEM_SD,
  extraVar: number = 0.0
): number {
  const scale = Math.sqrt(1.0 + (Math.PI * a * a * (sd * sd + extraVar)) / 8.0);
  return c + (1.0 - c) * sigmoid((a * (theta - mu)) / scale);
}

export function partTheta(
  theta: Record<SkillKey, number>,
  weights: Partial<Record<SkillKey, number>>
): number {
  let sum = 0;
  for (const [k, w] of Object.entries(weights) as [SkillKey, number][]) {
    sum += w * theta[k];
  }
  return sum;
}

export function partAccuracy(theta: Record<SkillKey, number>): Record<PartKey, number> {
  const out = {} as Record<PartKey, number>;
  for (const p of PARTS) {
    out[p.key] = marginalP(partTheta(theta, p.weights), p.mu, p.c);
  }
  return out;
}

export function interp(table: readonly [number, number][], x: number): number {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 0; i < table.length - 1; i++) {
    const [x0, y0] = table[i];
    const [x1, y1] = table[i + 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table[table.length - 1][1];
}

export function predictScores(theta: Record<SkillKey, number>): {
  L: number;
  R: number;
  total: number;
  L_raw: number;
  R_raw: number;
} {
  const acc = partAccuracy(theta);
  let lRaw = 0;
  let rRaw = 0;
  for (const p of PARTS) {
    if (p.section === 'L') lRaw += p.n * acc[p.key];
    else rRaw += p.n * acc[p.key];
  }
  const L = interp(L_TABLE, lRaw);
  const R = interp(R_TABLE, rRaw);
  return { L, R, total: L + R, L_raw: lRaw, R_raw: rRaw };
}

export function scoreGradient(theta: Record<SkillKey, number>, h = 0.02): Record<SkillKey, number> {
  const grad = {} as Record<SkillKey, number>;
  for (const k of SKILLS) {
    const up = { ...theta, [k]: theta[k] + h };
    const dn = { ...theta, [k]: theta[k] - h };
    grad[k] = (predictScores(up).total - predictScores(dn).total) / (2 * h);
  }
  return grad;
}

export function predictWithUncertainty(
  mu: Record<SkillKey, number>,
  variance: Record<SkillKey, number>
): [number, number] {
  const mean = predictScores(mu).total;
  const grad = scoreGradient(mu);
  let v = 0;
  for (const k of SKILLS) v += grad[k] * grad[k] * variance[k];
  return [mean, Math.sqrt(Math.max(v, 0))];
}

const thetaCache = new Map<number, number>();

export function thetaFromTotal(score: number): number {
  const cached = thetaCache.get(score);
  if (cached !== undefined) return cached;
  let lo = -6.0;
  let hi = 6.0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const th = { vocab: mid, grammar: mid, listen_short: mid, listen_long: mid, reading: mid };
    const s = predictScores(th).total;
    if (s < score) lo = mid;
    else hi = mid;
  }
  const ans = (lo + hi) / 2;
  if (thetaCache.size < 2048) thetaCache.set(score, ans);
  return ans;
}

export function levelToB(level: number): number {
  return thetaFromTotal(level) + LEVEL_OFFSET;
}

export function scoreEquivalent(theta: number): number {
  return predictScores({
    vocab: theta,
    grammar: theta,
    listen_short: theta,
    listen_long: theta,
    reading: theta,
  }).total;
}
