import { G0_MEAN, G0_SD, Q_G_PER_HOUR, Q_S_PER_DAY, Q_S_PER_HOUR, S0_SD } from './config';
import { normCdf } from './stats';

const S_MIN = 10.0;
const S_RANGE = 980.0;

export function toU(score: number): number {
  const p = Math.min(Math.max((score - S_MIN) / S_RANGE, 1e-4), 1 - 1e-4);
  return Math.log(p / (1 - p));
}

export function toScore(u: number): number {
  return S_MIN + S_RANGE / (1.0 + Math.exp(-u));
}

export function dscoreDu(u: number): number {
  const p = 1.0 / (1.0 + Math.exp(-u));
  return S_RANGE * p * (1 - p);
}

export class ScoreKalman {
  initialScore: number;
  u: number;
  g: number;
  P: [[number, number], [number, number]];
  qu: number;
  qd: number;
  qg: number;

  constructor(initialScore: number) {
    this.initialScore = initialScore;
    this.u = toU(initialScore);
    const k = 1.0 / dscoreDu(this.u);
    this.g = G0_MEAN * k;
    this.P = [
      [(S0_SD * k) ** 2, 0.0],
      [0.0, (G0_SD * k) ** 2],
    ];
    this.qu = Q_S_PER_HOUR * k * k;
    this.qd = Q_S_PER_DAY * k * k;
    this.qg = Q_G_PER_HOUR * k * k;
  }

  clone(): ScoreKalman {
    const c = new ScoreKalman(this.initialScore);
    c.u = this.u;
    c.g = this.g;
    c.P = [
      [this.P[0][0], this.P[0][1]],
      [this.P[1][0], this.P[1][1]],
    ];
    c.qu = this.qu;
    c.qd = this.qd;
    c.qg = this.qg;
    return c;
  }

  predict(dh: number, dd: number): void {
    if (dh <= 0 && dd <= 0) return;
    const [[p00, p01], [, p11]] = this.P;
    const n00 = p00 + 2 * dh * p01 + dh * dh * p11 + this.qu * dh + this.qd * dd;
    const n01 = p01 + dh * p11;
    const n11 = p11 + this.qg * dh;
    this.u += this.g * dh;
    this.P = [
      [n00, n01],
      [n01, n11],
    ];
  }

  update(score: number, rPoints: number): void {
    const z = toU(score);
    const r = rPoints / dscoreDu(z);
    const [[p00, p01], [, p11]] = this.P;
    const sk = p00 + r * r;
    const k0 = p00 / sk;
    const k1 = p01 / sk;
    const innov = z - this.u;
    this.u += k0 * innov;
    this.g += k1 * innov;
    this.P = [
      [(1 - k0) * p00, (1 - k0) * p01],
      [(1 - k0) * p01, p11 - k1 * p01],
    ];
  }

  get s(): number {
    return toScore(this.u);
  }

  sd(): number {
    return Math.sqrt(Math.max(this.P[0][0], 0.0)) * dscoreDu(this.u);
  }

  gPoints(): [number, number] {
    const k = dscoreDu(this.u);
    return [this.g * k, Math.sqrt(Math.max(this.P[1][1], 0.0)) * k];
  }

  forecastU(dh: number, dd: number): [number, number] {
    const [[p00, p01], [, p11]] = this.P;
    const mean = this.u + this.g * dh;
    const v =
      p00 + 2 * dh * p01 + dh * dh * p11 + this.qu * dh + this.qd * dd + (this.qg * dh ** 3) / 3;
    return [mean, Math.sqrt(Math.max(v, 0.0))];
  }

  forecast(dh: number, dd: number, z = 1.2816): { median: number; lo: number; hi: number } {
    const [m, s] = this.forecastU(dh, dd);
    return { median: toScore(m), lo: toScore(m - z * s), hi: toScore(m + z * s) };
  }

  probReach(target: number, dh: number, dd: number): number {
    const [m, s] = this.forecastU(dh, dd);
    return 1.0 - normCdf((toU(target) - m) / Math.max(s, 1e-9));
  }

  hoursToTarget(target: number): number | null {
    const du = toU(target) - this.u;
    if (du <= 0) return 0.0;
    if (this.g <= 0) return null;
    return du / this.g;
  }

  requiredMinutesPerDay(target: number, days: number, prob: number): number | null {
    if (days <= 0) return null;
    if (this.probReach(target, 0.0, days) >= prob) return 0.0;
    let hi = 600.0;
    if (this.probReach(target, (hi / 60) * days, days) < prob) return null;
    let lo = 0.0;
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2;
      if (this.probReach(target, (mid / 60) * days, days) >= prob) hi = mid;
      else lo = mid;
    }
    return hi;
  }
}
