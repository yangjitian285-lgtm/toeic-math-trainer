import { Q_DAY, Q_OBS, SKILLS, THETA_PRIOR_SD, VAR_CAP, type SkillKey } from './config';
import { sigmoid, thetaFromTotal } from './scoring';

export interface Belief {
  mu: number;
  var: number;
  last_day: number;
}

export class AbilityModel {
  beliefs: Record<SkillKey, Belief>;
  n_obs: Record<SkillKey, number>;

  constructor(initialScore: number, startDay: number) {
    const theta0 = thetaFromTotal(initialScore);
    this.beliefs = {} as Record<SkillKey, Belief>;
    this.n_obs = {} as Record<SkillKey, number>;
    for (const k of SKILLS) {
      this.beliefs[k] = { mu: theta0, var: THETA_PRIOR_SD ** 2, last_day: startDay };
      this.n_obs[k] = 0.0;
    }
  }

  mu(): Record<SkillKey, number> {
    const out = {} as Record<SkillKey, number>;
    for (const k of SKILLS) out[k] = this.beliefs[k].mu;
    return out;
  }

  var(): Record<SkillKey, number> {
    const out = {} as Record<SkillKey, number>;
    for (const k of SKILLS) out[k] = this.beliefs[k].var;
    return out;
  }

  composite(weights: Partial<Record<SkillKey, number>>): [number, number] {
    let m = 0;
    let s2 = 0;
    for (const [k, w] of Object.entries(weights) as [SkillKey, number][]) {
      if (w > 0) {
        m += w * this.beliefs[k].mu;
        s2 += w * w * this.beliefs[k].var;
      }
    }
    return [m, s2];
  }

  predict(weights: Partial<Record<SkillKey, number>>, b: number, a: number, c: number): number {
    const [m, s2] = this.composite(weights);
    const scale = Math.sqrt(1.0 + (Math.PI * a * a * s2) / 8.0);
    return c + (1 - c) * sigmoid((a * (m - b)) / scale);
  }

  diffuse(weights: Partial<Record<SkillKey, number>>, day: number): void {
    for (const [k, w] of Object.entries(weights) as [SkillKey, number][]) {
      if (w <= 0) continue;
      const bel = this.beliefs[k];
      const dt = Math.max(day - bel.last_day, 0.0);
      bel.var = Math.min(bel.var + Q_DAY * dt + Q_OBS * w, VAR_CAP);
      bel.last_day = day;
    }
  }

  update(
    weights: Partial<Record<SkillKey, number>>,
    b: number,
    a: number,
    c: number,
    kCorrect: number,
    n: number,
    day: number
  ): number {
    const active: [SkillKey, number][] = (Object.entries(weights) as [SkillKey, number][]).filter(
      ([, w]) => w > 0
    );
    const wObj = Object.fromEntries(active) as Partial<Record<SkillKey, number>>;
    this.diffuse(wObj, day);
    const pPred = this.predict(wObj, b, a, c);
    const [m, s2] = this.composite(wObj);

    let x = m;
    let info = 1.0 / s2;
    for (let iter = 0; iter < 30; iter++) {
      const ps = sigmoid(a * (x - b));
      const p = Math.min(Math.max(c + (1 - c) * ps, 1e-9), 1 - 1e-9);
      const dp = (1 - c) * a * ps * (1 - ps);
      const grad = ((kCorrect - n * p) * dp) / (p * (1 - p)) - (x - m) / s2;
      info = (n * dp * dp) / (p * (1 - p)) + 1.0 / s2;
      const step = Math.max(Math.min(grad / info, 1.0), -1.0);
      x += step;
      if (Math.abs(step) < 1e-7) break;
    }
    const v = 1.0 / info;

    for (const [k, w] of active) {
      const bel = this.beliefs[k];
      const cov = bel.var * w;
      bel.mu += (cov * (x - m)) / s2;
      bel.var = Math.max(bel.var - ((cov * cov) / s2) * (1 - v / s2), 1e-4);
      this.n_obs[k] += n * w;
    }
    return pPred;
  }
}
