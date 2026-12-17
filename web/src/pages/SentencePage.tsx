import { useState } from 'react';
import { CardSession, nextSession, type CardMode, type Session } from '../components/CardSession';
import { DeckSetup } from '../components/DeckSetup';
import { RateLadder, SpeakIcon } from '../components/speech';
import { CONTENT, SCENE_LABELS, SCENE_ORDER, SECTION_LABELS, SECTION_ORDER, type StudyItem } from '../core/content';
import type { Engine } from '../core/engine';

type Tab = 'sentence' | 'phrase' | 'browse';

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
  initialTab?: Tab;
}

export function SentencePage({ engine, version, onDataChanged, initialTab }: Props) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'sentence');
  const [session, setSession] = useState<Session | null>(null);

  const header = (
    <div className="page-header">
      <div>
        <h1 className="page-title">例文・フレーズ</h1>
        <div className="page-caption">
          論文の例文 {CONTENT.sentences.length} 文 ・ 発表 / 質疑 / 学会交流 / 研究室 / メールのフレーズ {CONTENT.phrases.length} 個
        </div>
      </div>
    </div>
  );

  if (session) {
    return (
      <div>
        {header}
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
      {header}
      <div className="tabs">
        {([
          ['sentence', '論文の例文'],
          ['phrase', '発表・会話フレーズ'],
          ['browse', '一覧で読む・聞く'],
        ] as [Tab, string][]).map(([k, label]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'sentence' && (
        <DeckSetup
          key="sentence"
          engine={engine}
          deck="sentence"
          version={version}
          title="論文の例文で「瞬間英作文」"
          description={
            <>
              日本語を見て英語で言う（書く）→ 答え合わせ、が基本。研究テーマ（積層造形 HfMoNbTaTi の熱処理と組織変化）の文で、
              序論・方法・結果・図の説明・考察・結論の型を覚えます。🎤 で話すと一致率を自動で表示します（Chrome / Edge）。
            </>
          }
          groups={SECTION_ORDER.map((s) => ({ key: s, label: SECTION_LABELS[s] }))}
          modes={['ja2en', 'en2ja', 'listen', 'dictation']}
          onStart={(items, mode, rebuild) => setSession({ items, mode, key: Date.now(), rebuild })}
        />
      )}
      {tab === 'phrase' && (
        <DeckSetup
          key="phrase"
          engine={engine}
          deck="phrase"
          version={version}
          title="発表・質疑・学会で使うフレーズ"
          description={
            <>
              発表の冒頭から締め、質疑応答（聞き返し・わからない時）、座長の言葉、ポスター、学会での交流、研究室、メールまで。
              「座長の言葉」は聞き取り用なので「音 → 意味」で練習するのがおすすめです。
            </>
          }
          groups={SCENE_ORDER.map((s) => ({ key: s, label: SCENE_LABELS[s] }))}
          modes={['ja2en', 'listen', 'en2ja', 'dictation']}
          onStart={(items, mode, rebuild) => setSession({ items, mode, key: Date.now(), rebuild })}
        />
      )}
      {tab === 'browse' && <Browse engine={engine} />}
    </div>
  );
}

function Browse({ engine }: { engine: Engine }) {
  const [kind, setKind] = useState<'sentence' | 'phrase'>('phrase');
  const [showJa, setShowJa] = useState(true);
  const [rate, setRate] = useState(engine.settings().rate);
  const groups =
    kind === 'sentence'
      ? SECTION_ORDER.map((s) => ({ key: s, label: SECTION_LABELS[s], rows: CONTENT.sentences.filter((x) => x.section === s).map((x) => ({ id: x.id, en: x.en, ja: x.ja, note: x.point })) }))
      : SCENE_ORDER.map((s) => ({ key: s, label: SCENE_LABELS[s], rows: CONTENT.phrases.filter((x) => x.scene === s).map((x) => ({ id: x.id, en: x.en, ja: x.ja, note: x.note })) }));

  return (
    <div className="card">
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <div className="seg-group">
          <button type="button" className={`seg-btn ${kind === 'phrase' ? 'active' : ''}`} onClick={() => setKind('phrase')}>フレーズ</button>
          <button type="button" className={`seg-btn ${kind === 'sentence' ? 'active' : ''}`} onClick={() => setKind('sentence')}>論文の例文</button>
        </div>
        <label className="toggle-wrap">
          <input type="checkbox" checked={showJa} onChange={(e) => setShowJa(e.target.checked)} /> 日本語を表示
        </label>
        <RateLadder rate={rate} onChange={setRate} />
      </div>
      <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
        使い方: ① 日本語を隠して音だけで意味を取る → ② 英文を見ながら音声と同時に音読（オーバーラッピング）→ ③ 何も見ずに後から追いかける（シャドーイング）。
      </p>
      {groups.map((g) => (
        <div key={g.key} style={{ marginBottom: 16 }}>
          <h3 className="sub-title">{g.label}</h3>
          {g.rows.map((r) => (
            <div key={r.id} className="phrase-row">
              <SpeakIcon text={r.en} rate={rate} />
              <div>
                <div className="phrase-en">{r.en}</div>
                {showJa && <div className="muted">{r.ja}</div>}
                {showJa && r.note && <div className="phrase-note">{r.note}</div>}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
