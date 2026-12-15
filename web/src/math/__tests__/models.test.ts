import { describe, expect, it } from 'vitest';
import { ITEM_TYPE_ORDER, LAMBDA_PRIOR, SKILLS } from '../config';
import { loadContent, vocabChoices } from '../content';
import { addDaysIso, Engine, todayStr } from '../engine';
import { ScoreKalman, toScore, toU } from '../forecast';
import { AbilityModel } from '../irt';
import { AGAIN, EASY, GOOD, HARD, gradeFromResponse, intervalDays, newCard, retrievability, reviewCard } from '../memory';
import { bayesLinearSlope, gain, roundBlocks, thompsonValues, waterFill } from '../planner';
import { levelToB, logit, predictScores, predictWithUncertainty, scoreGradient, sigmoid, thetaFromTotal } from '../scoring';
import { betaPPF, calibTable, normCdf, SeededRNG } from '../stats';
import { EventStore } from '../storage';

describe('Scoring & Test Characteristic Curve', () => {
  it('inverts thetaFromTotal accurately across range', () => {
    for (const target of [250, 400, 550, 700, 850, 950]) {
      const th = thetaFromTotal(target);
      const est = predictScores({ vocab: th, grammar: th, listen_short: th, listen_long: th, reading: th }).total;
      expect(Math.abs(est - target)).toBeLessThan(0.5);
    }
    expect(Math.abs(sigmoid(logit(0.73)) - 0.73)).toBeLessThan(1e-6);
  });

  it('computes positive gradients and calibrated levelToB', () => {
    const th = thetaFromTotal(450);
    const vec = { vocab: th, grammar: th, listen_short: th, listen_long: th, reading: th };
    const grad = scoreGradient(vec);
    for (const k of SKILLS) expect(grad[k]).toBeGreaterThan(0);
    const [mean, sd] = predictWithUncertainty(vec, { vocab: 0.25, grammar: 0.25, listen_short: 0.25, listen_long: 0.25, reading: 0.25 });
    expect(Math.abs(mean - 450)).toBeLessThan(0.5);
    expect(sd).toBeGreaterThan(0);
    expect(Math.abs(sigmoid(thetaFromTotal(600) - levelToB(600)) - 0.7)).toBeLessThan(0.01);
  });
});

describe('FSRS v4.5 Memory Model', () => {
  it('satisfies R(S, S) = 0.9 and interval inverse', () => {
    for (const s of [1, 5, 30]) {
      expect(retrievability(0, s)).toBeCloseTo(1.0, 8);
      expect(retrievability(s, s)).toBeCloseTo(0.9, 8);
      const ivl = intervalDays(s, 0.85);
      expect(retrievability(ivl, s)).toBeCloseTo(0.85, 6);
    }
  });

  it('exhibits spacing effect and lapse reset', () => {
    const c = newCard('v1', GOOD, 100, 0.9);
    const [sameDay] = reviewCard(c, GOOD, 100.2, 0.9);
    expect(sameDay.stability).toBe(c.stability);

    const [early] = reviewCard(c, GOOD, 101, 0.9);
    const [late] = reviewCard(c, GOOD, 105, 0.9);
    expect(late.stability).toBeGreaterThan(early.stability);
    expect(early.stability).toBeGreaterThan(c.stability);

    const [lapsed] = reviewCard(late, AGAIN, 115, 0.9);
    expect(lapsed.stability).toBeLessThan(late.stability);
    expect(lapsed.lapses).toBe(late.lapses + 1);

    expect(gradeFromResponse(false, false, 1, 2.5, 7)).toBe(AGAIN);
    expect(gradeFromResponse(true, true, 1, 2.5, 7)).toBe(AGAIN);
    expect(gradeFromResponse(true, false, 2, 2.5, 7)).toBe(EASY);
    expect(gradeFromResponse(true, false, 4, 2.5, 7)).toBe(GOOD);
    expect(gradeFromResponse(true, false, 8, 2.5, 7)).toBe(HARD);
  });
});

describe('Dynamic Bayesian IRT', () => {
  it('updates posterior mean and variance consistently', () => {
    const m = new AbilityModel(400, 0);
    const mu0 = m.mu().grammar;
    const v0 = m.var().grammar;
    const p = m.update({ grammar: 0.8, vocab: 0.2 }, mu0, 1.0, 0.25, 1, 1, 0);
    expect(p).toBeGreaterThan(0.25);
    expect(p).toBeLessThan(1.0);
    expect(m.mu().grammar).toBeGreaterThan(mu0);
    expect(m.mu().grammar - mu0).toBeGreaterThan(m.mu().vocab - mu0);
    expect(m.var().grammar).toBeLessThan(v0);
  });

  it('converges toward true theta', () => {
    const rng = new SeededRNG(42);
    const trueTheta = 0.8;
    const m = new AbilityModel(400, 0);
    for (let i = 0; i < 250; i++) {
      const b = -0.5 + rng.next() * 2.5;
      const pTrue = 0.25 + 0.75 * sigmoid(trueTheta - b);
      const y = rng.next() < pTrue ? 1 : 0;
      m.update({ reading: 1.0 }, b, 1.0, 0.25, y, 1, i * 0.01);
    }
    const sd = Math.sqrt(m.var().reading);
    expect(Math.abs(m.mu().reading - trueTheta)).toBeLessThan(Math.min(0.35, 2.5 * sd));
  });
});

describe('Kalman Forecast & Planner & Stats', () => {
  it('inverts logit transforms and solves requiredMinutesPerDay', () => {
    for (const s of [100, 400, 700, 950]) expect(toScore(toU(s))).toBeCloseTo(s, 5);
    const kf = new ScoreKalman(400);
    const req = kf.requiredMinutesPerDay(550, 180, 0.7);
    expect(req).not.toBeNull();
    expect(kf.probReach(550, (req! / 60) * 180, 180)).toBeCloseTo(0.7, 2);
  });

  it('verifies water-filling KKT optimality and Bayesian linear slope', () => {
    const vals = { vocab: 4, grammar: 6, listen_short: 3, listen_long: 2, reading: 1 };
    const alloc = waterFill(vals, 90);
    const sum = Object.values(alloc).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(90, 3);
    expect(alloc.grammar).toBeGreaterThan(alloc.vocab);

    const wfGain = Object.keys(vals).reduce((a, k) => a + gain(vals[k as keyof typeof vals], alloc[k as keyof typeof vals]), 0);
    const eqGain = Object.keys(vals).reduce((a, k) => a + gain(vals[k as keyof typeof vals], 18), 0);
    expect(wfGain).toBeGreaterThan(eqGain);

    const blocks = roundBlocks(alloc, 90, 5);
    expect(Object.values(blocks).reduce((a, b) => a + b, 0)).toBe(90);

    const pts: [number, number, number][] = [];
    for (let h = 0; h <= 100; h += 5) pts.push([h, -1.0 + 0.03 * h, 0.01]);
    const [lamMean, lamSd] = bayesLinearSlope(pts, -1.0, 0.8, 0.01, 0.005);
    expect(Math.abs(lamMean - 0.03)).toBeLessThan(0.004);
    expect(lamSd).toBeLessThan(0.005);

    const grad = { vocab: 100, grammar: 100, listen_short: 100, listen_long: 100, reading: 100 };
    const rates = Object.fromEntries(SKILLS.map((k) => [k, [LAMBDA_PRIOR[k], LAMBDA_PRIOR[k] * 0.4]])) as Record<
      (typeof SKILLS)[number],
      [number, number]
    >;
    expect(thompsonValues(grad, rates, 999)).toEqual(thompsonValues(grad, rates, 999));
  });

  it('computes accurate betaPPF, normCdf, and calibTable', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    // Beta(1, 1) is Uniform(0, 1)
    expect(betaPPF(0.05, 1, 1)).toBeCloseTo(0.05, 5);
    expect(betaPPF(0.95, 1, 1)).toBeCloseTo(0.95, 5);
    // Beta(5, 5) median is 0.5
    expect(betaPPF(0.5, 5, 5)).toBeCloseTo(0.5, 5);
    // Beta(8, 3) 90% CI matches scipy.stats.beta.ppf(0.05, 8, 3) = 0.4930987, (0.95, 8, 3) = 0.9127356
    expect(betaPPF(0.05, 8, 3)).toBeCloseTo(0.4930987, 6);
    expect(betaPPF(0.95, 8, 3)).toBeCloseTo(0.9127356, 6);

    const cal = calibTable([0.2, 0.8, 0.8, 0.2], [0, 1, 1, 0]);
    expect(cal.metrics.bss).toBeGreaterThan(0.5);
  });
});

describe('Content & Engine End-to-End', () => {
  it('loads all items and sets cleanly (>= 1200 questions, valid answers)', () => {
    const { items, sets } = loadContent();
    expect(Object.keys(items).length).toBeGreaterThanOrEqual(1200);
    expect(Object.keys(sets).length).toBeGreaterThanOrEqual(41);
    for (const it of Object.values(items)) {
      if (it.type === 'vocab') continue;
      expect(Number(it.data.answer)).toBeGreaterThanOrEqual(0);
      expect(Number(it.data.answer)).toBeLessThan(it.data.choices.length);
    }
    for (const st of Object.values(sets)) {
      for (const id of st.item_ids) expect(items[id]).toBeDefined();
    }
    const rng = new SeededRNG(7);
    const v0 = Object.values(items).find((it) => it.type === 'vocab')!;
    const [choices, ans] = vocabChoices(v0, items, rng);
    expect(choices.length).toBe(4);
    expect(new Set(choices).size).toBe(4);
    expect(choices[ans]).toBe(v0.data.meaning);
  });

  it('runs full event-sourcing lifecycle, backup/restore, and CAT', () => {
    const store = new EventStore(null);
    const eng = new Engine(store);
    const yesterday = addDaysIso(todayStr(), -1);

    for (const mode of ITEM_TYPE_ORDER) {
      const units = eng.buildSession(mode, { size: 2, seed: 42 });
      expect(units.length).toBeGreaterThan(0);
      const u = eng.unit(units[0], 42);
      expect(u.type).toBe(mode);
      for (const q of u.questions) {
        const fb = eng.recordAttempt(q.id, true, false, 5000, 0, mode);
        expect(fb).not.toBeNull();
      }
    }

    const p5Id = Object.keys(eng.items).find((i) => eng.items[i].type === 'part5' && !eng.seen.has(i))!;
    eng.recordAttempt(p5Id, false, false, 12000, 1, 'part5');
    expect(eng.mistakes().some((m) => m.item_id === p5Id)).toBe(true);

    eng.addExternal(yesterday, 'P5', 22, 30, 18, '公式問題集');
    eng.addStudy(yesterday, 'listen_long', 25, 'シャドーイング');
    eng.addScore(yesterday, 'mock', 250, 220, '模試1');

    expect(eng.nextDiagUnit(new Set(), 1)).not.toBeNull();

    const planMean = eng.planToday(60, false);
    expect(planMean.rows.reduce((a, r) => a + r.minutes, 0)).toBe(60);

    // JSON backup/restore parity
    const beforeScore = eng.kalman.s;
    const backup = store.exportJSON();
    const store2 = new EventStore(null);
    store2.importJSON(backup);
    const eng2 = new Engine(store2);
    expect(eng2.kalman.s).toBeCloseTo(beforeScore, 6);
    expect(eng2.vocabTable().length).toBe(eng2.vocabIds.length);
    expect(eng2.vocabIds.length).toBeGreaterThanOrEqual(850);
  });
});
