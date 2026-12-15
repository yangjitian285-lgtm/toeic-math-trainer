export const W = [
  0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031,
  1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755,
] as const;

export const DECAY = -0.5;
export const FACTOR = 19 / 81;
export const MIN_S = 0.1;
export const MAX_S = 36500.0;

export const AGAIN = 1;
export const HARD = 2;
export const GOOD = 3;
export const EASY = 4;

export type Grade = 1 | 2 | 3 | 4;

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

export function retrievability(elapsedDays: number, stability: number): number {
  return Math.pow(1.0 + (FACTOR * Math.max(elapsedDays, 0.0)) / stability, DECAY);
}

export function intervalDays(stability: number, retention: number): number {
  return (stability / FACTOR) * (Math.pow(retention, 1.0 / DECAY) - 1.0);
}

export function initStability(g: Grade): number {
  return Math.max(W[g - 1], MIN_S);
}

export function initDifficulty(g: Grade): number {
  return clamp(W[4] - (g - 3) * W[5], 1.0, 10.0);
}

export function nextDifficulty(d: number, g: Grade): number {
  let nd = d - W[6] * (g - 3);
  nd = W[7] * W[4] + (1 - W[7]) * nd;
  return clamp(nd, 1.0, 10.0);
}

export function stabilityAfterRecall(d: number, s: number, r: number, g: Grade): number {
  const hardPenalty = g === HARD ? W[15] : 1.0;
  const easyBonus = g === EASY ? W[16] : 1.0;
  const inc =
    Math.exp(W[8]) *
    (11 - d) *
    Math.pow(s, -W[9]) *
    (Math.exp((1 - r) * W[10]) - 1) *
    hardPenalty *
    easyBonus;
  return clamp(s * (1 + inc), MIN_S, MAX_S);
}

export function stabilityAfterForget(d: number, s: number, r: number): number {
  const ns = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
  return clamp(Math.min(ns, s), MIN_S, MAX_S);
}

export interface Card {
  item_id: string;
  stability: number;
  difficulty: number;
  last_review: number;
  due: number;
  reps: number;
  lapses: number;
}

/**
 * scale は個人化した安定度倍率 k（fsrsfit.ts）。実効安定度 k·S で想起確率と間隔を計算する。
 */
export function cardR(card: Card, now: number, scale = 1.0): number {
  return retrievability(now - card.last_review, card.stability * scale);
}

export function newCard(item_id: string, grade: Grade, now: number, retention: number, scale = 1.0): Card {
  const s = initStability(grade);
  const d = initDifficulty(grade);
  return {
    item_id,
    stability: s,
    difficulty: d,
    last_review: now,
    due: now + intervalDays(s * scale, retention),
    reps: 1,
    lapses: grade === AGAIN ? 1 : 0,
  };
}

export function reviewCard(
  card: Card,
  grade: Grade,
  now: number,
  retention: number,
  scale = 1.0
): [Card, number] {
  const elapsed = Math.max(now - card.last_review, 0.0);
  const r = retrievability(elapsed, card.stability * scale);
  if (elapsed < 0.5) return [card, r];
  const d = nextDifficulty(card.difficulty, grade);
  let s: number;
  let lapses = card.lapses;
  if (grade === AGAIN) {
    s = stabilityAfterForget(card.difficulty, card.stability, r);
    lapses += 1;
  } else {
    s = stabilityAfterRecall(card.difficulty, card.stability, r, grade);
  }
  let ivl = intervalDays(s * scale, retention);
  if (grade === AGAIN) ivl = Math.min(ivl, 1.0);
  return [
    {
      item_id: card.item_id,
      stability: s,
      difficulty: d,
      last_review: now,
      due: now + Math.max(ivl, 0.5),
      reps: card.reps + 1,
      lapses,
    },
    r,
  ];
}

export function gradeFromResponse(
  correct: boolean,
  guessed: boolean,
  rtS: number,
  fastS: number,
  slowS: number
): Grade {
  if (!correct || guessed) return AGAIN;
  if (rtS <= fastS) return EASY;
  if (rtS >= slowS) return HARD;
  return GOOD;
}
