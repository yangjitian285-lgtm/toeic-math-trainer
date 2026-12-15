import {
  KAPPA_MIN,
  LAMBDA_MISFIT_SD,
  LAMBDA_NOISE_INFLATE,
  LAMBDA_PRIOR,
  LAMBDA_PRIOR_REL_SD,
  PLAN_BLOCK_MIN,
  SKILLS,
  type SkillKey,
} from './config';
import { SeededRNG } from './stats';

export function bayesLinearSlope(
  points: [number, number, number][],
  alpha0: number,
  alphaSd: number,
  lam0: number,
  lamSd: number
): [number, number] {
  let a11 = 1 / alphaSd ** 2;
  let a12 = 0.0;
  let a22 = 1 / lamSd ** 2;
  let b1 = alpha0 * a11;
  let b2 = lam0 * a22;
  for (const [x, y, v] of points) {
    const prec = 1.0 / (v * LAMBDA_NOISE_INFLATE + LAMBDA_MISFIT_SD ** 2);
    a11 += prec;
    a12 += prec * x;
    a22 += prec * x * x;
    b1 += prec * y;
    b2 += prec * x * y;
  }
  const det = a11 * a22 - a12 * a12;
  const c12 = -a12 / det;
  const c22 = a11 / det;
  const lamMean = c12 * b1 + c22 * b2;
  return [lamMean, Math.sqrt(Math.max(c22, 0))];
}

export function learningRates(
  snapshots: Record<SkillKey, [number, number, number][]>,
  theta0: number
): Record<SkillKey, [number, number]> {
  const out = {} as Record<SkillKey, [number, number]>;
  for (const k of SKILLS) {
    const lam0 = LAMBDA_PRIOR[k];
    out[k] = bayesLinearSlope(snapshots[k] ?? [], theta0, 0.8, lam0, lam0 * LAMBDA_PRIOR_REL_SD);
  }
  return out;
}

export function waterFill<K extends string>(
  values: Record<K, number>,
  totalMin: number,
  kappa = KAPPA_MIN
): Record<K, number> {
  const keys = Object.keys(values) as K[];
  const pos = keys.filter((k) => values[k] > 0);
  const zero = Object.fromEntries(keys.map((k) => [k, 0.0])) as Record<K, number>;
  if (totalMin <= 0 || pos.length === 0) return zero;

  const alloc = (nu: number): Record<string, number> => {
    const res: Record<string, number> = {};
    for (const k of pos) res[k] = kappa * Math.max(0.0, Math.log(values[k] / 60.0 / nu));
    return res;
  };

  let lo = 1e-12;
  let hi = Math.max(...pos.map((k) => values[k])) / 60.0;
  for (let i = 0; i < 100; i++) {
    const mid = Math.sqrt(lo * hi);
    const sum = Object.values(alloc(mid)).reduce((a, b) => a + b, 0);
    if (sum > totalMin) lo = mid;
    else hi = mid;
  }
  const t = alloc(Math.sqrt(lo * hi));
  return Object.fromEntries(keys.map((k) => [k, t[k] ?? 0.0])) as Record<K, number>;
}

export function gain(valuePerHour: number, minutes: number, kappa = KAPPA_MIN): number {
  return ((valuePerHour * kappa) / 60.0) * (1 - Math.exp(-minutes / kappa));
}

export function roundBlocks<K extends string>(
  alloc: Record<K, number>,
  total: number,
  block = PLAN_BLOCK_MIN
): Record<K, number> {
  const keys = Object.keys(alloc) as K[];
  const nBlocks = Math.floor(total / block);
  const raw: Record<string, number> = {};
  const base: Record<string, number> = {};
  let sumBase = 0;
  for (const k of keys) {
    raw[k] = alloc[k] / block;
    base[k] = Math.floor(raw[k]);
    sumBase += base[k];
  }
  const rest = Math.max(nBlocks - sumBase, 0);
  const order = [...keys].sort((a, b) => raw[b] - base[b] - (raw[a] - base[a]));
  for (let i = 0; i < Math.min(rest, order.length); i++) {
    base[order[i]] += 1;
  }
  return Object.fromEntries(keys.map((k) => [k, base[k] * block])) as Record<K, number>;
}

export function thompsonValues(
  grad: Record<SkillKey, number>,
  rates: Record<SkillKey, [number, number]>,
  seed: number
): Record<SkillKey, number> {
  const rng = new SeededRNG(seed);
  const vals = {} as Record<SkillKey, number>;
  for (const k of SKILLS) {
    const [m, s] = rates[k];
    const lam = Math.max(rng.gauss(m, s), 0.3 * LAMBDA_PRIOR[k]);
    vals[k] = Math.max(grad[k], 0.0) * lam;
  }
  return vals;
}
