import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CardSession, nextSession, type CardMode, type Session } from '../components/CardSession';
import { DeckSetup } from '../components/DeckSetup';
import { SpeakIcon } from '../components/speech';
import { BASIC_TIER_LABELS, CONTENT, STAGES, STAGE_BY_KEY, type StageKey, type StudyItem } from '../core/content';
import { MASTERED_DAYS, type Engine } from '../core/engine';

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
  initialStages?: StageKey[];
}

export function VocabPage({ engine, version, onDataChanged, initialStages }: Props) {
  const [tab, setTab] = useState<'study' | 'list'>('study');
  const [session, setSession] = useState<Session | null>(null);
  const settings = engine.settings();

  if (session) {
    return (
      <div>
        <PageHeader />
        <CardSession
          key={session.key}
          engine={engine}
          items={session.items}
          mode={session.mode}
          onExit={() => setSession(null)}
          onDataChanged={onDataChanged}
          onRestart={() => setSession(nextSession(session))}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader />
      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'study' ? 'active' : ''}`} onClick={() => setTab('study')}>
          カード学習
        </button>
        <button type="button" className={`tab-btn ${tab === 'list' ? 'active' : ''}`} onClick={() => setTab('list')}>
          単語帳（一覧・検索）
        </button>
      </div>
      {tab === 'study' ? (
        <>
          <DeckSetup
            engine={engine}
            deck="vocab"
            version={version}
            title="単語を覚える"
            description={
              <>
                選んだ段階の新出語を<strong>交互に</strong>出題します（基礎と研究語彙を同時並行で進める設計）。
                復習は忘却曲線（FSRS）で「忘れかけた頃」に自動で回ってきます。最初は「英 → 日」、慣れたら「音 → 意味」「日 → 英」へ。
              </>
            }
            groups={STAGES.map((s) => ({ key: s.key, label: `${s.n}. ${s.short}` }))}
            defaultGroups={initialStages ?? settings.focus}
            modes={['en2ja', 'choice', 'listen', 'ja2en']}
            interleave
            onStart={(items, mode, rebuild) => setSession({ items, mode, key: Date.now(), rebuild })}
          />
          <div className="card">
            <h2 className="section-title">段階ごとの定着度</h2>
            <div className="stage-grid">
              {STAGES.map((s) => {
                const st = engine.stageStats(s.key);
                return (
                  <div key={s.key} className="stage-box" style={{ borderTopColor: s.color }}>
                    <div className="stage-box-head">
                      <span className="stage-n" style={{ background: s.color }}>{s.n}</span>
                      <strong>{s.label}</strong>
                    </div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>{s.desc}</div>
                    <div className="prog-track" style={{ height: 8, marginTop: 8 }}>
                      <div className="prog-fill" style={{ width: `${(st.mastered / st.total) * 100}%`, background: s.color }} />
                    </div>
                    <div style={{ fontSize: '0.78rem', marginTop: 4 }}>
                      定着 {st.mastered} ・ 学習中 {st.learning} ・ 未学習 {st.total - st.seen}（全 {st.total} 語）
                      {st.due > 0 && <span className="text-warn"> ・ 復習 {st.due}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="muted" style={{ fontSize: '0.8rem', marginBottom: 0 }}>
              定着 = 記憶の安定度が {MASTERED_DAYS} 日以上（3 週間後も 9 割の確率で思い出せる）になった語。
            </p>
          </div>
        </>
      ) : (
        <WordList engine={engine} />
      )}
    </div>
  );
}

function PageHeader() {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">単語</h1>
        <div className="page-caption">基礎英語 → アカデミック → 材料科学 → 熱処理 → 積層造形 → HEA → 評価手法 → 論文・発表（全 {CONTENT.vocab.length} 語）</div>
      </div>
    </div>
  );
}

function WordList({ engine }: { engine: Engine }) {
  const [stage, setStage] = useState<StageKey | 'all'>('heat');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | 'new' | 'learning' | 'mastered'>('all');
  const rate = engine.settings().rate;

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return CONTENT.vocab.filter((v) => {
      if (stage !== 'all' && v.stage !== stage) return false;
      if (query && !v.word.toLowerCase().includes(query) && !v.meaning.includes(query)) return false;
      const c = engine.card(v.id);
      if (status === 'new' && c) return false;
      if (status === 'learning' && (!c || c.stability >= MASTERED_DAYS)) return false;
      if (status === 'mastered' && (!c || c.stability < MASTERED_DAYS)) return false;
      return true;
    });
  }, [engine, stage, q, status]);

  const shown = rows.slice(0, 300);

  return (
    <div className="card">
      <div className="form-row">
        <label className="field">
          <span>段階</span>
          <select className="input" value={stage} onChange={(e) => setStage(e.target.value as StageKey | 'all')}>
            <option value="all">すべて</option>
            {STAGES.map((s) => (
              <option key={s.key} value={s.key}>{s.n}. {s.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>状態</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">すべて</option>
            <option value="new">未学習</option>
            <option value="learning">学習中</option>
            <option value="mastered">定着</option>
          </select>
        </label>
        <label className="field" style={{ flex: 2 }}>
          <span>検索（英語・日本語）</span>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 10, top: 11, opacity: 0.5 }} />
            <input className="input" style={{ paddingLeft: 30, width: '100%' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="例: recrystallization / 偏析" />
          </div>
        </label>
      </div>
      <div className="muted" style={{ fontSize: '0.8rem', margin: '4px 0 8px' }}>
        {rows.length} 語{rows.length > shown.length ? `（先頭 ${shown.length} 語を表示）` : ''}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: 36 }} />
              <th>英語</th>
              <th>意味</th>
              <th>例文</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((v) => {
              const c = engine.card(v.id);
              const r = engine.recall(v.id);
              const st = STAGE_BY_KEY[v.stage];
              return (
                <tr key={v.id}>
                  <td>
                    <SpeakIcon text={v.word} rate={rate} />
                  </td>
                  <td>
                    <strong>{v.word}</strong>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>
                      {v.pos} ・ <span style={{ color: st.color }}>{v.stage === 'basic' ? BASIC_TIER_LABELS[v.tier] : st.short}</span>
                    </div>
                  </td>
                  <td>
                    {v.meaning}
                    {v.note && <div className="muted" style={{ fontSize: '0.75rem' }}>{v.note}</div>}
                  </td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {v.example}
                    {v.example_ja && <div className="muted">{v.example_ja}</div>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                    {!c ? (
                      <span className="pill pill-gray">未学習</span>
                    ) : c.stability >= MASTERED_DAYS ? (
                      <span className="pill pill-green">定着</span>
                    ) : (
                      <span className="pill pill-amber">学習中</span>
                    )}
                    {r !== null && <div className="muted">想起 {Math.round(r * 100)}%</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
