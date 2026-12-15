import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { addDaysIso, Engine, todayStr } from '../math/engine';
import { EventStore } from '../math/storage';
import { AnalyticsPage } from '../pages/AnalyticsPage';
import { DashboardPage } from '../pages/DashboardPage';
import { DiagnosticPage } from '../pages/DiagnosticPage';
import { DrillPage } from '../pages/DrillPage';
import { LogPage } from '../pages/LogPage';
import { MockPage } from '../pages/MockPage';
import { StrategyPage } from '../pages/StrategyPage';
import { TrainingPage } from '../pages/TrainingPage';
import { NotebookPage } from '../pages/NotebookPage';
import { SettingsPage } from '../pages/SettingsPage';
import { TheoryPage } from '../pages/TheoryPage';
import { WordlistPage } from '../pages/WordlistPage';

function makeSeededEngine(): Engine {
  const store = new EventStore(null);
  const eng = new Engine(store);
  const start = addDaysIso(todayStr(), -14);
  store.setSettings({ initial_date: start });

  const all = Object.values(eng.items);
  const sample = [
    ...all.filter((i) => i.type === 'vocab').slice(0, 15),
    ...all.filter((i) => i.type === 'part1').slice(0, 3),
    ...all.filter((i) => i.type === 'part2').slice(0, 5),
    ...all.filter((i) => i.type === 'part3').slice(0, 3),
    ...all.filter((i) => i.type === 'part5').slice(0, 8),
    ...all.filter((i) => i.type === 'part7').slice(0, 3),
  ];
  const baseTs = new Date(start + 'T20:00:00').getTime() / 1000;
  sample.forEach((it, idx) => {
    store.insert('attempts', {
      ts: baseTs + (idx % 5) * 86400 + idx * 60,
      item_id: it.id,
      item_type: it.type,
      correct: idx % 4 === 0 ? 0 : 1,
      guessed: 0,
      rt_ms: 4500,
      choice: 0,
      session: it.type,
    });
  });
  // Reviews 6-12 days later
  sample.slice(0, 22).forEach((it, idx) => {
    store.insert('attempts', {
      ts: baseTs + (6 + (idx % 6)) * 86400 + idx * 60,
      item_id: it.id,
      item_type: it.type,
      correct: idx % 5 === 0 ? 0 : 1,
      guessed: 0,
      rt_ms: 3200,
      choice: 0,
      session: 'review',
    });
  });
  store.insert('external_logs', { ts: baseTs + 3 * 86400, part: 'P5', correct: 22, total: 30, minutes: 20, note: '公式' });
  store.insert('study_logs', { ts: baseTs + 4 * 86400, skill: 'listen_long', minutes: 30, note: 'シャドーイング' });
  store.insert('scores', { ts: baseTs + 10 * 86400, kind: 'mock', listening: 250, reading: 220, note: '模試1' });
  store.insert('trainings', { ts: baseTs + 5 * 86400, kind: 'speed', ref: 's:p7_01', n_words: 180, n_correct: 2, n_q: 2, seconds: 90, rate: 0, detail: '{}' });
  store.insert('trainings', { ts: baseTs + 6 * 86400, kind: 'dictation', ref: 'p2_001:q', n_words: 8, n_correct: 6, n_q: 0, seconds: 40, rate: 1, detail: '{"func":2,"content":0}' });
  store.insert('tags', { ts: baseTs + 6 * 86400, item_id: sample[0].id, cause: 'vocab' });
  eng.rebuild();
  return eng;
}

describe('All Web App Pages Render Cleanly', () => {
  it('renders App root and all pages with empty and populated stores', () => {
    const appHtml = renderToString(<App />);
    expect(appHtml).toContain('ダッシュボード');
    expect(appHtml).toContain('今日の最適プラン');
    expect(appHtml).toContain('実力診断 (CAT)');

    for (const eng of [new Engine(new EventStore(null)), makeSeededEngine()]) {
      const noop = () => {};
      expect(renderToString(<DashboardPage engine={eng} onLaunchDrill={noop} />)).toContain('スコアの推移と予測');
      expect(renderToString(<DrillPage engine={eng} session={null} onUpdateSession={noop} defaultMode="vocab" onModeChange={noop} onDataChanged={noop} />)).toContain('セッション開始');
      expect(renderToString(<DiagnosticPage engine={eng} session={null} onUpdateSession={noop} onDataChanged={noop} />)).toContain('診断を開始');
      expect(renderToString(<NotebookPage engine={eng} session={null} onUpdateSession={noop} onDataChanged={noop} />)).toContain('間違いノート');
      expect(renderToString(<WordlistPage engine={eng} version={0} />)).toContain('収録語数');
      expect(renderToString(<LogPage engine={eng} onDataChanged={noop} />)).toContain('問題演習の結果');
      expect(renderToString(<AnalyticsPage engine={eng} />)).toContain('能力の推移');
      expect(renderToString(<SettingsPage engine={eng} onDataChanged={noop} />)).toContain('JSON バックアップ書き出し');
      expect(renderToString(<TheoryPage />)).toContain('FSRS');
      expect(renderToString(<StrategyPage engine={eng} onNavigate={noop} />)).toContain('攻略ロードマップ');
      expect(renderToString(<TrainingPage engine={eng} onDataChanged={noop} />)).toContain('ディクテーション');
      expect(renderToString(<TrainingPage engine={eng} onDataChanged={noop} initialTab="speed" />)).toContain('wpm');
      expect(renderToString(<TrainingPage engine={eng} onDataChanged={noop} initialTab="shadowing" />)).toContain('シャドーイング');
      expect(renderToString(<MockPage engine={eng} session={null} onUpdateSession={noop} onDataChanged={noop} />)).toContain('ミニ模試');
    }
  });
});
