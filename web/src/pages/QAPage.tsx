import { useEffect, useRef, useState } from 'react';
import { Eye, Play, Volume2, X } from 'lucide-react';
import { MicButton, RateLadder, SpeakIcon, speakOnce, useRecognizer } from '../components/speech';
import { CONTENT, SCENE_LABELS, wordCount, type QAItem } from '../core/content';
import type { Engine } from '../core/engine';
import type { Grade } from '../core/memory';

const TYPES = [...new Set(CONTENT.qa.map((q) => q.type))];
const SURVIVAL_SCENES = ['qa_listen', 'qa_answer', 'qa_unknown', 'qa_ask'];

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

export function QAPage({ engine, onDataChanged }: Props) {
  const [tab, setTab] = useState<'practice' | 'list' | 'survival'>('practice');
  const [session, setSession] = useState<QAItem[] | null>(null);
  const [rate, setRate] = useState(engine.settings().rate);

  const start = () => {
    const due = engine.due('qa').map((i) => i.ref);
    const fresh = engine.unseen('qa').map((i) => i.ref);
    let refs = [...due, ...fresh].slice(0, 5);
    if (refs.length === 0) refs = [...CONTENT.qa].sort((a, b) => (engine.recall(a.id) ?? 0) - (engine.recall(b.id) ?? 0)).slice(0, 5).map((q) => q.id);
    setSession(refs.map((r) => CONTENT.qa.find((q) => q.id === r)!).filter(Boolean));
  };

  const header = (
    <div className="page-header">
      <div>
        <h1 className="page-title">質疑応答</h1>
        <div className="page-caption">聞き取る → 意図をつかむ → 短く答える。発表後の数分が一番英語力が試される時間です（{CONTENT.qa.length} 問）</div>
      </div>
    </div>
  );

  if (session) {
    return (
      <div>
        {header}
        <QARunner engine={engine} items={session} rate={rate} setRate={setRate} onExit={() => setSession(null)} onDataChanged={onDataChanged} />
      </div>
    );
  }

  const st = engine.stats('qa');
  return (
    <div>
      {header}
      <div className="tabs">
        {([
          ['practice', '質疑の練習'],
          ['list', '想定問答の一覧'],
          ['survival', '困った時のフレーズ'],
        ] as [typeof tab, string][]).map(([k, label]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'practice' && (
        <div className="card">
          <h2 className="section-title">質問を聞いて、英語で答える</h2>
          <ol className="tight-list">
            <li>質問を<strong>音だけ</strong>で聞く（聞き取れなければ再生し直す ＝ 本番の「Could you repeat that?」）</li>
            <li>質問の意図を確認（何を知りたいのか）</li>
            <li>🎤 で声に出して答える（結論を先に、2〜3 文で）</li>
            <li>模範解答と答え方のコツを確認して自己評価</li>
          </ol>
          <div className="deck-stats">
            <span>全 {st.total} 問</span>
            <span>練習済み {st.seen}</span>
            <span>定着 {st.mastered}</span>
            <span className={st.due > 0 ? 'text-warn' : ''}>復習待ち {st.due}</span>
          </div>
          <button type="button" className="btn btn-primary" onClick={start}>
            <Play size={16} /> 5 問スタート
          </button>
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            答え方の型: <b>① 一言で結論</b>（Yes / No / Mainly A）→ <b>② 根拠（データ・図）</b> → <b>③ 限界や今後</b>（However, ... / We are planning to ...）。わからない時は正直に言って、調べると約束すれば十分です。
          </div>
        </div>
      )}
      {tab === 'list' && (
        <div className="card">
          <RateLadder rate={rate} onChange={setRate} />
          {TYPES.map((t) => (
            <div key={t} style={{ marginTop: 14 }}>
              <h3 className="sub-title">{t}</h3>
              {CONTENT.qa
                .filter((q) => q.type === t)
                .map((q) => (
                  <details key={q.id} className="qa-item">
                    <summary>
                      <span className="phrase-en">{q.q}</span>
                      <div className="muted" style={{ fontSize: '0.82rem' }}>{q.q_ja}</div>
                    </summary>
                    <div style={{ padding: '6px 0 6px 4px' }}>
                      <div style={{ marginBottom: 6 }}>
                        <SpeakIcon text={q.q} rate={rate} voice="M2" title="質問を読み上げ" /> <span className="muted">意図: {q.intent_ja}</span>
                      </div>
                      <div className="answer-en">
                        {q.answer} <SpeakIcon text={q.answer} rate={rate} title="回答を読み上げ" />
                      </div>
                      <div className="muted">{q.answer_ja}</div>
                      <div className="answer-note">{q.tip}</div>
                    </div>
                  </details>
                ))}
            </div>
          ))}
        </div>
      )}
      {tab === 'survival' && (
        <div className="card">
          <RateLadder rate={rate} onChange={setRate} />
          {SURVIVAL_SCENES.map((sc) => (
            <div key={sc} style={{ marginTop: 14 }}>
              <h3 className="sub-title">{SCENE_LABELS[sc]}</h3>
              {CONTENT.phrases
                .filter((p) => p.scene === sc)
                .map((p) => (
                  <div key={p.id} className="phrase-row">
                    <SpeakIcon text={p.en} rate={rate} />
                    <div>
                      <div className="phrase-en">{p.en}</div>
                      <div className="muted">{p.ja}</div>
                      {p.note && <div className="phrase-note">{p.note}</div>}
                    </div>
                  </div>
                ))}
            </div>
          ))}
          <p className="muted" style={{ fontSize: '0.82rem' }}>これらは「例文・フレーズ」→「発表・会話フレーズ」の質疑の場面でカード練習もできます。</p>
        </div>
      )}
    </div>
  );
}

function QARunner({ engine, items, rate, setRate, onExit, onDataChanged }: { engine: Engine; items: QAItem[]; rate: number; setRate: (r: number) => void; onExit: () => void; onDataChanged: () => void }) {
  const [idx, setIdx] = useState(0);
  const [showQ, setShowQ] = useState(false);
  const [showIntent, setShowIntent] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [speakStart, setSpeakStart] = useState<number | null>(null);
  const [speakSec, setSpeakSec] = useState<number | null>(null);
  const rec = useRecognizer();
  const cancelRef = useRef<(() => void) | null>(null);
  const q = idx < items.length ? items[idx] : null;

  const play = () => {
    if (!q) return;
    cancelRef.current?.();
    cancelRef.current = speakOnce(q.q, rate, 'M2');
  };
  useEffect(() => {
    play();
    return () => cancelRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  useEffect(() => {
    if (rec.listening) setSpeakStart(Date.now());
    else if (speakStart !== null) {
      setSpeakSec((Date.now() - speakStart) / 1000);
      setSpeakStart(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.listening]);

  const grade = (g: Grade) => {
    if (!q) return;
    engine.review(q.id, 'qa', g, Date.now() - shownAt);
    if (rec.transcript) engine.practice('speaking', q.id, -1, wordCount(rec.transcript), speakSec ?? 0, { transcript: rec.transcript });
    onDataChanged();
    cancelRef.current?.();
    rec.reset();
    setIdx((i) => i + 1);
    setShowQ(false);
    setShowIntent(false);
    setRevealed(false);
    setSpeakSec(null);
    setShownAt(Date.now());
  };

  if (!q) {
    return (
      <div className="card">
        <h2 className="section-title">{items.length} 問終了</h2>
        <p className="muted">「もう一度」にした質問は近いうちに再出題されます。模範解答を自分のデータに合わせて言い換えて、口に出しておくのが一番の準備です。</p>
        <button type="button" className="btn btn-primary" onClick={onExit}>戻る</button>
      </div>
    );
  }

  const nWords = rec.transcript ? wordCount(rec.transcript) : 0;
  return (
    <div className="card study-card">
      <div className="study-head">
        <strong>{idx + 1} / {items.length}</strong>
        <span className="pill pill-gray">{q.type}</span>
        <span className="pill pill-blue">Lv.{q.level}</span>
        <span style={{ flex: 1 }} />
        <RateLadder rate={rate} onChange={setRate} />
        <button type="button" className="btn btn-sm" onClick={onExit}>
          <X size={14} /> 中断
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <button type="button" className="btn btn-primary" onClick={play}>
          <Volume2 size={16} /> 質問をもう一度聞く
        </button>
        <button type="button" className="btn" onClick={() => setShowQ((v) => !v)}>
          <Eye size={16} /> 質問文{showQ ? 'を隠す' : 'を見る'}
        </button>
        <button type="button" className="btn" onClick={() => setShowIntent((v) => !v)}>
          質問の意図
        </button>
      </div>
      {showQ && (
        <div className="passage" style={{ marginBottom: 8 }}>
          <div className="phrase-en">{q.q}</div>
          <div className="muted">{q.q_ja}</div>
        </div>
      )}
      {showIntent && <div className="alert alert-info">意図: {q.intent_ja}</div>}

      <div style={{ marginTop: 10 }}>
        <div className="muted" style={{ marginBottom: 6 }}>英語で答えてみましょう（結論 → 根拠 → 限界・今後）</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <MicButton rec={rec} label="答えを話す" />
          {!revealed && (
            <button type="button" className="btn" onClick={() => setRevealed(true)}>
              模範解答を見る
            </button>
          )}
        </div>
        {rec.error && <div className="text-danger">{rec.error}</div>}
        {rec.transcript && (
          <div className="passage" style={{ marginTop: 8 }}>
            <div className="muted" style={{ fontSize: '0.78rem' }}>
              あなたの回答（音声認識）: {nWords} 語{speakSec ? ` ・ ${Math.round(speakSec)} 秒 ・ ${Math.round(nWords / Math.max(speakSec / 60, 0.01))} 語/分` : ''}
            </div>
            {rec.transcript}
          </div>
        )}
      </div>

      {revealed && (
        <div className="study-back">
          <div className="answer-en">
            {q.answer} <SpeakIcon text={q.answer} rate={rate} title="模範解答を読み上げ" />
          </div>
          <div className="answer-ja">{q.answer_ja}</div>
          <div className="answer-note">{q.tip}</div>
          <div className="grade-row">
            {([
              [1, 'もう一度', 'grade-again'],
              [2, '難しい', 'grade-hard'],
              [3, '答えられた', 'grade-good'],
              [4, '余裕', 'grade-easy'],
            ] as [Grade, string, string][]).map(([g, label, cls]) => (
              <button key={g} type="button" className={`btn grade-btn ${cls}`} onClick={() => grade(g)}>
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
