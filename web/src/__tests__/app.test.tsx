import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { CardSession } from '../components/CardSession';
import { ALL_ITEMS, CONTENT, fillBlanks, ITEM_BY_REF, STAGES, wordCount } from '../core/content';
import { addDays, daysBetween, Engine, MASTERED_DAYS } from '../core/engine';
import { Store } from '../core/store';
import { scoreDictation } from '../core/textdiff';
import { GrammarPage } from '../pages/GrammarPage';
import { GuidePage } from '../pages/GuidePage';
import { HomePage } from '../pages/HomePage';
import { ListeningPage } from '../pages/ListeningPage';
import { NumbersPage } from '../pages/NumbersPage';
import { PresentPage } from '../pages/PresentPage';
import { QAPage } from '../pages/QAPage';
import { SentencePage } from '../pages/SentencePage';
import { StatsPage } from '../pages/StatsPage';
import { VocabPage } from '../pages/VocabPage';

// --------------------------------------------------------------------------- 教材
describe('content integrity', () => {
  it('has every stage populated', () => {
    for (const s of STAGES) {
      const n = CONTENT.vocab.filter((v) => v.stage === s.key).length;
      expect(n, s.key).toBeGreaterThanOrEqual(50);
    }
  });

  it('has unique refs and non-empty text', () => {
    expect(new Set(ALL_ITEMS.map((i) => i.ref)).size).toBe(ALL_ITEMS.length);
    for (const it of ALL_ITEMS) {
      expect(it.en.trim(), it.ref).not.toBe('');
      expect(it.ja.trim(), it.ref).not.toBe('');
    }
  });

  it('research vocab has Japanese example translations', () => {
    for (const v of CONTENT.vocab.filter((x) => x.stage !== 'basic')) {
      expect(v.example, v.id).not.toBe('');
      expect(v.example_ja, v.id).not.toBe('');
    }
  });

  it('grammar questions are well-formed and fill cleanly', () => {
    for (const g of CONTENT.grammar) {
      expect(g.choices.length, g.id).toBe(4);
      expect(g.answer, g.id).toBeGreaterThanOrEqual(0);
      expect(g.answer, g.id).toBeLessThan(4);
      expect(g.question, g.id).toContain('-------');
      const filled = fillBlanks(g.question, g.choices[g.answer]);
      expect(filled, g.id).not.toContain('---');
      expect(filled, g.id).not.toMatch(/\s{2}/);
    }
    const g020 = CONTENT.grammar.find((g) => g.id === 'g020')!;
    expect(fillBlanks(g020.question, g020.choices[g020.answer])).toContain('at 1400 °C for 24 h');
    const g016 = CONTENT.grammar.find((g) => g.id === 'g016')!;
    expect(fillBlanks(g016.question, g016.choices[g016.answer]).startsWith('Oxygen')).toBe(true);
  });

  it('talks have valid questions and scripts', () => {
    expect(CONTENT.talks.length).toBeGreaterThanOrEqual(8);
    for (const t of CONTENT.talks) {
      expect(t.script.length, t.id).toBeGreaterThan(2);
      for (const l of t.script) expect(l.ja, t.id).not.toBe('');
      for (const q of t.questions) {
        expect(q.answer, t.id).toBeLessThan(q.choices.length);
      }
    }
  });

  it('presentation slides have lines and translations', () => {
    const slides = CONTENT.presentation.slides;
    expect(slides.length).toBeGreaterThanOrEqual(10);
    for (const s of slides) {
      expect(s.lines.length, s.id).toBeGreaterThan(0);
      for (const l of s.lines) expect(l.ja, s.id).not.toBe('');
    }
    const words = slides.reduce((a, s) => a + s.lines.reduce((b, l) => b + wordCount(l.en), 0), 0);
    const minutes = slides.reduce((a, s) => a + s.seconds, 0) / 60;
    const wpm = words / minutes;
    expect(wpm).toBeGreaterThan(80);
    expect(wpm).toBeLessThan(160);
  });
});

// --------------------------------------------------------------------------- エンジン
function memEngine(): Engine {
  return new Engine(new Store(null));
}

describe('engine', () => {
  it('schedules a new card and makes it due later', () => {
    const e = memEngine();
    const ref = 'ht012';
    expect(e.card(ref)).toBeUndefined();
    e.review(ref, 'en2ja', 3, 4000);
    const c = e.card(ref)!;
    expect(c.reps).toBe(1);
    expect(e.isDue(ref)).toBe(false);
    expect(e.isDue(ref, Date.now() / 1000 + 30 * 86400)).toBe(true);
    expect(e.newToday('vocab')).toBe(1);
    expect(e.stats('vocab', ['heat']).seen).toBe(1);
  });

  it('builds interleaved queues across stages', () => {
    const e = memEngine();
    const q = e.buildQueue({ deck: 'vocab', groups: ['basic', 'heat', 'am'], size: 6, interleave: true, newLimit: 6 });
    expect(q.length).toBe(6);
    const groups = q.map((i) => i.group);
    expect(groups.slice(0, 3).sort()).toEqual(['am', 'basic', 'heat']);
  });

  it('respects the daily new-card limit', () => {
    const e = memEngine();
    e.setSettings({ newPerDay: 3 });
    for (const it of ALL_ITEMS.filter((i) => i.deck === 'phrase').slice(0, 3)) e.review(it.ref, 'ja2en', 3, 1000);
    expect(e.newRemaining('phrase')).toBe(0);
    expect(e.buildQueue({ deck: 'phrase', size: 10 }).length).toBe(0);
    expect(e.buildQueue({ deck: 'phrase', size: 10, only: 'new' }).length).toBe(10);
  });

  it('replays history: mastery, retention and persistence', () => {
    const store = new Store(null);
    const day = 86400;
    const t0 = Date.now() / 1000 - 120 * day;
    // 同じカードを間隔を空けて 5 回正解 → 安定度が伸びて定着
    let t = t0;
    for (let k = 0; k < 5; k++) {
      store.addReview({ ts: t, ref: 'ac001', deck: 'vocab', mode: 'en2ja', grade: 3, ms: 3000 });
      t += [1, 4, 12, 30, 60][k] * day;
    }
    store.addPractice({ ts: t0 + day, kind: 'listening', ref: 't01', score: 0.67, n: 3, seconds: 120, detail: '{}' });
    const e = new Engine(store);
    expect(e.card('ac001')!.stability).toBeGreaterThan(MASTERED_DAYS);
    expect(e.stats('vocab', ['academic']).mastered).toBe(1);
    const ret = e.measuredRetention();
    expect(ret.n).toBe(4);
    expect(ret.rate).toBe(1);
    expect(e.best('listening', 't01')).toBeCloseTo(0.67);
    expect(e.activeDays()).toBeGreaterThan(1);

    const copy = new Store(null);
    copy.importJSON(store.exportJSON());
    expect(new Engine(copy).card('ac001')!.reps).toBe(5);
    expect(() => copy.importJSON('{"foo":1}')).toThrow();
  });

  it('adds newly introduced stages to a previously saved focus', () => {
    const store = new Store(null);
    // 段階追加前に保存された範囲（研究段階の一部だけ）を再現
    (store as unknown as { data: { settings: object } }).data.settings = { focus: ['basic', 'heat'] };
    const f = store.settings().focus;
    expect(f).toContain('heat');
    expect(f).toContain('defect');
    expect(f).toContain('lab');
    expect(f).not.toContain('am');
    // 新しい形式で保存したら、外した段階は外れたまま
    store.setSettings({ focus: ['basic', 'heat'] });
    expect(store.settings().focus).toEqual(['basic', 'heat']);
  });

  it('stores custom presentation notes', () => {
    const e = memEngine();
    e.store.setNote('slide:p01', 'Hello everyone.\nMy name is Ken.');
    expect(e.store.note('slide:p01')).toContain('Ken');
    e.store.setNote('slide:p01', null);
    expect(e.store.note('slide:p01')).toBeNull();
  });

  it('date helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-16', '2027-01-15')).toBe(30);
  });

  it('scores dictation of research sentences', () => {
    const r = scoreDictation('The specimens were annealed at 1200 °C for 10 h.', 'the specimens were annealed at 1200 for ten h');
    expect(r.nRef).toBeGreaterThan(5);
    expect(r.acc).toBeGreaterThan(0.6);
  });
});

// --------------------------------------------------------------------------- 画面
function seeded(): Engine {
  const store = new Store(null);
  const now = Date.now() / 1000;
  const refs = ['v0001', 'ac001', 'ht012', 'am038', 'he010', 'ch007', 'g001', 's008', 'f001', 'n001', 'q01'];
  refs.forEach((ref, i) => {
    const deck = ITEM_BY_REF[ref].deck;
    store.addReview({ ts: now - 10 * 86400 + i * 60, ref, deck, mode: 'en2ja', grade: i % 3 === 0 ? 1 : 3, ms: 4000 });
  });
  store.addPractice({ ts: now - 3 * 86400, kind: 'listening', ref: 't01', score: 1, n: 3, seconds: 200, detail: '{}' });
  store.addPractice({ ts: now - 2 * 86400, kind: 'shadowing', ref: 't02', score: 0.8, n: 80, seconds: 300, detail: '{}' });
  store.addPractice({ ts: now - 86400, kind: 'rehearsal', ref: 'all', score: -1, n: 1200, seconds: 700, detail: '{}' });
  store.setSettings({ talkDate: addDays(new Date().toISOString().slice(0, 10), 40) });
  return new Engine(store);
}

describe('pages render', () => {
  const e = seeded();
  const p = { engine: e, version: 0, onDataChanged: () => {} };

  it('renders the app shell and home', () => {
    const html = renderToString(<App engine={e} />);
    expect(html).toContain('研究英語トレーナー');
    expect(html).toContain('今日のメニュー');
    expect(html).not.toContain('TOEIC');
  });

  it('renders every page', () => {
    const pages: [string, ReactElement, string][] = [
      ['home', <HomePage engine={e} version={0} onNavigate={() => {}} />, '基礎 → 研究発表'],
      ['guide', <GuidePage />, '16 段階のカリキュラム'],
      ['vocab', <VocabPage {...p} />, '段階ごとの定着度'],
      ['grammar', <GrammarPage {...p} />, '研究の文脈で文法'],
      ['sentences', <SentencePage {...p} />, '瞬間英作文'],
      ['phrases', <SentencePage {...p} initialTab="browse" />, '座長の言葉'],
      ['numbers', <NumbersPage {...p} />, 'twelve hundred degrees Celsius'],
      ['listening', <ListeningPage {...p} />, '研究発表リスニング'],
      ['present', <PresentPage {...p} />, 'Slide 1'],
      ['qa', <QAPage {...p} />, '質問を聞いて'],
      ['stats', <StatsPage {...p} />, 'バックアップ'],
    ];
    for (const [name, el, text] of pages) {
      const html = renderToString(el).replace(/<!-- -->/g, '');
      expect(html, name).toContain(text);
    }
  });

  it('renders card sessions in every mode', () => {
    const items = ['ht012', 's008', 'n001', 'f001'].map((r) => ITEM_BY_REF[r]);
    for (const mode of ['en2ja', 'ja2en', 'listen', 'choice', 'dictation'] as const) {
      const html = renderToString(<CardSession engine={e} items={items} mode={mode} onExit={() => {}} onDataChanged={() => {}} />).replace(/<!-- -->/g, '');
      expect(html, mode).toContain('1 / 4');
    }
  });
});
