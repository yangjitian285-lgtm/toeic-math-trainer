import { describe, expect, it } from 'vitest';
import { fitForgettingScale } from '../fsrsfit';
import { paceModel, part7Reach, wpmToFinish } from '../pace';
import { alignWords, scoreDictation, tokenize } from '../textdiff';
import { Engine } from '../engine';
import { EventStore } from '../storage';
import { SeededRNG } from '../stats';

describe('textdiff (dictation scoring)', () => {
  it('normalizes contractions, numbers, punctuation', () => {
    expect(tokenize("I'd like 2 tickets, please.")).toEqual(['i', 'would', 'like', 'two', 'tickets', 'please']);
    expect(tokenize("The manager's office isn't open.")).toEqual(['the', 'manager', 'office', 'is', 'not', 'open']);
  });

  it('aligns words with minimal edits', () => {
    const ops = alignWords(['a', 'b', 'c', 'd'], ['a', 'x', 'c']);
    const kinds = ops.map((o) => o.op);
    expect(kinds.filter((k) => k === 'ok').length).toBe(2);
    expect(kinds.length).toBe(4);
  });

  it('scores perfect and partial dictation; separates function-word errors', () => {
    const perfect = scoreDictation('Could you send me the report by Friday?', 'could you send me the report by friday');
    expect(perfect.wer).toBe(0);
    expect(perfect.acc).toBe(1);
    const missFunc = scoreDictation('Could you send me the report by Friday?', 'could you send me report friday');
    expect(missFunc.funcErr).toBe(2);
    expect(missFunc.contentErr).toBe(0);
    expect(missFunc.acc).toBeCloseTo(6 / 8, 5);
    expect(missFunc.diagnosis).toContain('機能語');
    const missContent = scoreDictation('The shipment was delayed by the storm.', 'the shipment was played by the store');
    expect(missContent.contentErr).toBe(2);
  });
});

describe('pace model (reading time allocation)', () => {
  it('150 wpm with ideal Part 5/6 pace finishes Part 7 in 55 minutes', () => {
    expect(part7Reach(150, 55)).toBeCloseTo(1, 1);
    expect(wpmToFinish(55)).toBeCloseTo(150, 0);
  });

  it('slow reading produces expected loss; faster reading reduces it', () => {
    const acc = { P5: 0.6, P6: 0.55, P7: 0.55 };
    const slow = paceModel({ p5Sec: 35, p6Sec: 45, wpm: 90, acc });
    const fast = paceModel({ p5Sec: 20, p6Sec: 37, wpm: 160, acc });
    expect(slow.reach!).toBeLessThan(1);
    expect(slow.lostPts!).toBeGreaterThan(10);
    expect(fast.reach!).toBe(1);
    expect(fast.lostPts!).toBeCloseTo(0, 5);
    expect(slow.t7).toBeLessThan(fast.t7);
  });

  it('reports advice when wpm is unknown', () => {
    const r = paceModel({ p5Sec: null, p6Sec: null, wpm: null, acc: {} });
    expect(r.reach).toBeNull();
    expect(r.advice.join('')).toContain('未計測');
  });
});

describe('FSRS personalization (stability scale k)', () => {
  it('recovers a scale > 1 for a learner who forgets more slowly', () => {
    const rng = new SeededRNG(42);
    const kTrue = 2.0;
    const obs = Array.from({ length: 600 }, () => {
      const s = 1 + rng.next() * 20;
      const t = s * (0.3 + rng.next() * 4);
      const r = Math.pow(1 + ((19 / 81) * t) / (kTrue * s), -0.5);
      return { elapsed: t, s, y: rng.next() < r ? 1 : 0 };
    });
    const fit = fitForgettingScale(obs)!;
    expect(fit.k).toBeGreaterThan(1.4);
    expect(fit.k).toBeLessThan(2.8);
    expect(fit.lo).toBeLessThan(fit.k);
    expect(fit.hi).toBeGreaterThan(fit.k);
  });

  it('needs at least 10 observations', () => {
    expect(fitForgettingScale([{ elapsed: 1, s: 1, y: 1 }])).toBeNull();
  });
});

describe('engine 700+ extensions', () => {
  it('builds dictation, materials, mock plans, loss map, causes, trainings', () => {
    const eng = new Engine(new EventStore(null));
    expect(eng.S.target_score).toBe(730);
    const dict = eng.pickDictation(10, 1);
    expect(dict.length).toBe(10);
    expect(dict.every((d) => d.words >= 4)).toBe(true);
    expect(eng.materialSets('shadowing').length).toBeGreaterThan(0);
    expect(eng.materialSets('speed').every((m) => m.words > 0)).toBe(true);

    const L = eng.buildMock('L', 3);
    const R = eng.buildMock('R', 3);
    expect(L.nQuestions).toBeGreaterThan(15);
    expect(R.limitSec).toBeGreaterThan(300);

    const loss = eng.lossMap();
    expect(loss.length).toBe(7);
    expect(loss[0].lostPts).toBeGreaterThanOrEqual(loss[6].lostPts);

    eng.recordTraining('speed', 's:p7_01', 200, 2, 80, { nQ: 2 });
    expect(eng.currentWpm()).toBeCloseTo(150, 0);
    expect(eng.paceReport().wpm).toBeCloseTo(150, 0);
    expect(eng.totalHours).toBeGreaterThan(0);

    const item = Object.values(eng.items).find((i) => i.type === 'part5')!;
    eng.tagCause(item.id, 'grammar');
    eng.tagCause(item.id, 'vocab');
    const cs = eng.causeStats();
    expect(cs.total).toBe(1);
    expect(cs.byCause[0].cause).toBe('vocab');

    // replay keeps trainings and tags
    eng.rebuild();
    expect(eng.trainingLog.length).toBe(1);
    expect(eng.tagLog.length).toBe(2);
    expect(Engine.mockScaled('R', 50, 100)).toBeGreaterThan(150);
  });
});

describe('speed-reading guards', () => {
  it('ignores skimming (>450 wpm) and low-comprehension runs', () => {
    const eng = new Engine(new EventStore(null));
    eng.recordTraining('speed', 's:p7_01', 300, 2, 30, { nQ: 2 }); // 600 wpm → ignored
    eng.recordTraining('speed', 's:p7_02', 200, 0, 100, { nQ: 3 }); // 0% comprehension → ignored
    expect(eng.currentWpm()).toBeNull();
    eng.recordTraining('speed', 's:p7_03', 240, 3, 120, { nQ: 4 }); // 120 wpm, 75%
    expect(eng.currentWpm()).toBeCloseTo(120, 5);
  });
});
