export function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const ax = Math.abs(x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const t = 1.0 / (1.0 + p * ax);
  const y = 1.0 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-ax * ax);
  return sign * y;
}

export function normCdf(x: number): number {
  return 0.5 * (1.0 + erf(x / Math.SQRT2));
}

function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (zm + i);
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-12;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function betaPPF(q: number, a: number, b: number): number {
  if (q <= 0) return 0;
  if (q >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export class SeededRNG {
  private s: number;
  constructor(seed: number) {
    this.s = (seed >>> 0) || 1;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  gauss(mean = 0, sd = 1): number {
    const u1 = Math.max(this.next(), 1e-12);
    const u2 = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

export interface CalibBin {
  pred: number;
  obs: number;
  n: number;
}

export interface CalibMetrics {
  n: number;
  brier: number;
  bss: number;
  logloss: number;
  ece: number;
}

export function calibTable(ps: number[], ys: number[], bins = 10): { bins: CalibBin[]; metrics: CalibMetrics } {
  const n = ps.length;
  if (n === 0) {
    return { bins: [], metrics: { n: 0, brier: 0, bss: 0, logloss: 0, ece: 0 } };
  }
  const clipped = ps.map((p) => Math.min(Math.max(p, 1e-6), 1 - 1e-6));
  const buckets: { pSum: number; ySum: number; count: number }[] = Array.from({ length: bins }, () => ({
    pSum: 0,
    ySum: 0,
    count: 0,
  }));
  let brierSum = 0;
  let llSum = 0;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  let refSum = 0;

  for (let i = 0; i < n; i++) {
    const p = clipped[i];
    const y = ys[i];
    const b = Math.min(Math.floor(p * bins), bins - 1);
    buckets[b].pSum += p;
    buckets[b].ySum += y;
    buckets[b].count += 1;
    brierSum += (p - y) ** 2;
    refSum += (yMean - y) ** 2;
    llSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
  }
  const outBins: CalibBin[] = [];
  let ece = 0;
  for (const bk of buckets) {
    if (bk.count > 0) {
      const pred = bk.pSum / bk.count;
      const obs = bk.ySum / bk.count;
      outBins.push({ pred, obs, n: bk.count });
      ece += (bk.count / n) * Math.abs(pred - obs);
    }
  }
  const brier = brierSum / n;
  const ref = refSum / n || 1e-9;
  return {
    bins: outBins,
    metrics: { n, brier, bss: 1 - brier / ref, logloss: llSum / n, ece },
  };
}
