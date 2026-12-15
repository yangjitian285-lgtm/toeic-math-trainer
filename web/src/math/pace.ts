/**
 * リーディングの時間配分モデル。
 *
 * 1. Part 5 / Part 6 の 1 問あたり解答時間（実測の中央値）から、本番で Part 5・6 に使う時間を予測する。
 * 2. 残り時間 T7 = 75 − T5 − T6 分で、読解速度 v [wpm] の受験者が Part 7 のどこまで到達できるかを
 *      f = min(1, T7 · v / (W7 · κ))      （W7: Part 7 の総語数, κ: 探し読みのオーバーヘッド）
 *    で近似する。
 * 3. 到達できた問題は通常の正答率 p7 で、到達できなかった問題は塗り絵（正答率 1/4）で解答すると仮定し、
 *      E[Part 7 正答数] = 54 · ( f · p7 + (1 − f) · 1/4 )
 *    から「時間切れによる期待失点」を求め、R 換算表でスコアに直す。
 */
import { IDEAL_SPLIT_MIN, P7_OVERHEAD, P7_TOTAL_WORDS, PARTS, R_TABLE, READING_MINUTES } from './config';
import { interp } from './scoring';

export interface PaceInputs {
  /** Part 5 の 1 問あたり秒（null なら理想値 20 秒） */
  p5Sec: number | null;
  /** Part 6 の 1 問あたり秒（null なら理想値 37.5 秒） */
  p6Sec: number | null;
  /** 有効読解速度 [wpm]（null なら未計測） */
  wpm: number | null;
  /** Part 別の予測正答率（0〜1） */
  acc: Record<string, number>;
}

export interface PaceResult {
  t5: number;
  t6: number;
  t7: number;
  /** Part 7 を最後まで読むのに必要な時間（分） */
  need7: number | null;
  /** Part 7 の到達率 */
  reach: number | null;
  /** 到達できずに塗り絵になる問題数 */
  unreached: number | null;
  /** 時間切れによる期待失点（問） */
  lostQ: number | null;
  /** 時間切れによる期待失点（R 換算スコア） */
  lostPts: number | null;
  /** Part 7 を完走するのに必要な wpm（現在の Part 5・6 ペース前提） */
  wpmNeeded: number | null;
  advice: string[];
}

const N5 = PARTS.find((p) => p.key === 'P5')!.n;
const N6 = PARTS.find((p) => p.key === 'P6')!.n;
const N7 = PARTS.find((p) => p.key === 'P7')!.n;
const NR = N5 + N6 + N7;

/** wpm と残り時間から Part 7 の到達率を返す。 */
export function part7Reach(wpm: number, minutes: number, words = P7_TOTAL_WORDS, overhead = P7_OVERHEAD): number {
  if (wpm <= 0 || minutes <= 0) return 0;
  return Math.min(1, (minutes * wpm) / (words * overhead));
}

/** Part 7 を完走するのに必要な wpm。 */
export function wpmToFinish(minutes: number, words = P7_TOTAL_WORDS, overhead = P7_OVERHEAD): number {
  return minutes > 0 ? (words * overhead) / minutes : Infinity;
}

/** R 素点（正答数）→ R 換算スコア */
export function rScaled(rawCorrect: number): number {
  return interp(R_TABLE, (100 * rawCorrect) / NR);
}

export function paceModel(inp: PaceInputs): PaceResult {
  const p5 = inp.p5Sec ?? (IDEAL_SPLIT_MIN.P5 * 60) / N5;
  const p6 = inp.p6Sec ?? (IDEAL_SPLIT_MIN.P6 * 60) / N6;
  const t5 = (p5 * N5) / 60;
  const t6 = (p6 * N6) / 60;
  const t7 = Math.max(READING_MINUTES - t5 - t6, 0);
  const advice: string[] = [];

  if (p5 > 25) {
    advice.push(
      `Part 5 が 1 問 ${p5.toFixed(0)} 秒 → 本番で ${t5.toFixed(0)} 分かかる見込み。20 秒/問にできれば Part 7 に ${(t5 - 10).toFixed(0)} 分上乗せできます。`
    );
  }
  const wpmNeeded = wpmToFinish(t7);
  if (inp.wpm === null) {
    advice.push('読解速度（wpm）が未計測です。「トレーニング → 速読」で一度測りましょう。');
    return { t5, t6, t7, need7: null, reach: null, unreached: null, lostQ: null, lostPts: null, wpmNeeded, advice };
  }
  const need7 = (P7_TOTAL_WORDS * P7_OVERHEAD) / inp.wpm;
  const reach = part7Reach(inp.wpm, t7);
  const p7 = inp.acc.P7 ?? 0.5;
  const unreached = N7 * (1 - reach);
  const lostQ = unreached * Math.max(p7 - 0.25, 0);

  // 期待 R 素点（全問到達 vs 現実）
  const baseRaw = N5 * (inp.acc.P5 ?? 0.5) + N6 * (inp.acc.P6 ?? 0.5);
  const fullRaw = baseRaw + N7 * p7;
  const realRaw = fullRaw - lostQ;
  const lostPts = rScaled(fullRaw) - rScaled(realRaw);

  if (reach < 1) {
    advice.push(
      `現在の ${inp.wpm.toFixed(0)} wpm では Part 7 の約 ${Math.round(reach * 100)}% にしか到達できず、${unreached.toFixed(0)} 問が塗り絵になります（期待失点 約 ${Math.round(lostPts)} 点）。完走には ${wpmNeeded.toFixed(0)} wpm が必要です。`
    );
    advice.push('塗り絵になる問題も必ず同じ記号でマークしましょう（誤答の減点はありません）。');
  } else {
    advice.push(`現在のペースなら Part 7 を完走でき、約 ${(t7 - need7).toFixed(0)} 分の見直し時間が残ります。`);
  }
  return { t5, t6, t7, need7, reach, unreached, lostQ, lostPts, wpmNeeded, advice };
}

/** 中央値（空なら null）。 */
export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
