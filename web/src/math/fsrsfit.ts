/**
 * 忘却曲線の個人化（安定度スケール k の最大事後確率推定）。
 *
 * FSRS 既定パラメータは多数の学習者の平均。個人の記憶の持ちが平均より良い/悪いぶんを
 * 1 つの倍率 k で吸収する:
 *     R_i(k) = (1 + 19/81 · t_i / (k · S_i))^(-0.5)
 * 復習ログ { (t_i, S_i, y_i) } の対数尤度 + 事前分布 log k ~ N(0, 0.5²) を最大化し、
 * 曲率（ラプラス近似）から 95% 信用区間を出す。k > 1 は「既定より忘れにくい」。
 */

export interface ForgetObs {
  elapsed: number;
  s: number;
  y: number;
}

export interface ForgetFit {
  k: number;
  lo: number;
  hi: number;
  n: number;
  /** 既定 (k=1) に対する対数尤度の改善 */
  llGain: number;
  /** 個人化後の平均予測想起率と実際の正答率 */
  meanPred: number;
  meanObs: number;
}

const FACTOR = 19 / 81;
const PRIOR_SD = 0.5;

function logPost(logk: number, obs: ForgetObs[]): number {
  const k = Math.exp(logk);
  let ll = -0.5 * (logk / PRIOR_SD) ** 2;
  for (const o of obs) {
    const r = Math.pow(1 + (FACTOR * Math.max(o.elapsed, 0)) / (k * Math.max(o.s, 0.1)), -0.5);
    const rc = Math.min(Math.max(r, 1e-6), 1 - 1e-6);
    ll += o.y ? Math.log(rc) : Math.log(1 - rc);
  }
  return ll;
}

export function fitForgettingScale(obs: ForgetObs[]): ForgetFit | null {
  const data = obs.filter((o) => o.elapsed >= 0.5);
  if (data.length < 10) return null;
  // 粗い格子 → 黄金分割で精密化
  let best = 0;
  let bestV = -Infinity;
  for (let x = -2; x <= 2.0001; x += 0.05) {
    const v = logPost(x, data);
    if (v > bestV) {
      bestV = v;
      best = x;
    }
  }
  let a = best - 0.05;
  let b = best + 0.05;
  const g = (Math.sqrt(5) - 1) / 2;
  for (let it = 0; it < 40; it++) {
    const c = b - g * (b - a);
    const d = a + g * (b - a);
    if (logPost(c, data) > logPost(d, data)) b = d;
    else a = c;
  }
  const xh = (a + b) / 2;
  const h = 1e-3;
  const curv = -(logPost(xh + h, data) - 2 * logPost(xh, data) + logPost(xh - h, data)) / (h * h);
  const sd = curv > 0 ? 1 / Math.sqrt(curv) : PRIOR_SD;
  const k = Math.exp(xh);
  let sumPred = 0;
  let sumObs = 0;
  for (const o of data) {
    sumPred += Math.pow(1 + (FACTOR * o.elapsed) / (k * Math.max(o.s, 0.1)), -0.5);
    sumObs += o.y;
  }
  const prior0 = -0.5 * 0; // log k = 0 の事前項は 0
  return {
    k,
    lo: Math.exp(xh - 1.96 * sd),
    hi: Math.exp(xh + 1.96 * sd),
    n: data.length,
    llGain: logPost(xh, data) + 0.5 * (xh / PRIOR_SD) ** 2 - (logPost(0, data) - prior0),
    meanPred: sumPred / data.length,
    meanObs: sumObs / data.length,
  };
}
