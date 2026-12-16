import { useEffect, useMemo, useState } from 'react';
import { Play, X } from 'lucide-react';
import { SpeakIcon } from '../components/speech';
import { CONTENT, fillBlanks, type GrammarQ } from '../core/content';
import type { Engine } from '../core/engine';
import type { Grade } from '../core/memory';

const TOPICS = [...new Set(CONTENT.grammar.map((g) => g.topic))];

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

export function GrammarPage({ engine, onDataChanged }: Props) {
  const [sel, setSel] = useState<string[]>(TOPICS);
  const [session, setSession] = useState<GrammarQ[] | null>(null);

  const start = (only?: 'due' | 'new') => {
    const due = engine.due('grammar', sel).map((i) => i.ref);
    const fresh = engine.unseen('grammar', sel).map((i) => i.ref);
    const refs = only === 'due' ? due : only === 'new' ? fresh : [...due, ...fresh];
    const qs = refs.slice(0, 10).map((r) => CONTENT.grammar.find((g) => g.id === r)!).filter(Boolean);
    if (qs.length === 0) {
      // すべて学習済みで復習もない → 苦手順（想起確率の低い順）に 10 問
      const all = CONTENT.grammar
        .filter((g) => sel.includes(g.topic))
        .sort((a, b) => (engine.recall(a.id) ?? 0) - (engine.recall(b.id) ?? 0));
      setSession(all.slice(0, 10));
    } else setSession(qs);
  };

  if (session) {
    return (
      <div>
        <Header />
        <McqRunner engine={engine} questions={session} onExit={() => setSession(null)} onDataChanged={onDataChanged} />
      </div>
    );
  }

  const st = engine.stats('grammar', sel);
  return (
    <div>
      <Header />
      <div className="card">
        <h2 className="section-title">研究の文脈で文法を固める</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          論文・発表で間違えやすい文法（時制の使い分け・受動態・冠詞・前置詞・比較・ヘッジ表現など）を、熱処理や組織観察の英文で練習します。
          正解・不正解と解答時間から自動で評価し、間違えた問題は忘れる前に再出題されます。
        </p>
        <div className="field">
          <span>分野（複数選択可）</span>
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => setSel(TOPICS)}>すべて</button>
            {TOPICS.map((t) => {
              const s = engine.stats('grammar', [t]);
              return (
                <button key={t} type="button" className={`chip ${sel.includes(t) ? 'chip-on' : ''}`} onClick={() => setSel((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]))}>
                  {t}
                  <span className="chip-count">{s.seen}/{s.total}{s.due > 0 ? ` ・復習${s.due}` : ''}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="deck-stats">
          <span>選択範囲 {st.total} 問</span>
          <span>解いた {st.seen}</span>
          <span>定着 {st.mastered}</span>
          <span className={st.due > 0 ? 'text-warn' : ''}>復習待ち {st.due}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={() => start()} disabled={sel.length === 0}>
            <Play size={16} /> 10 問スタート
          </button>
          {st.due > 0 && (
            <button type="button" className="btn" onClick={() => start('due')}>
              復習だけ（{st.due}）
            </button>
          )}
        </div>
      </div>
      <div className="card">
        <h2 className="section-title">分野別の状況</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>分野</th>
                <th>問題数</th>
                <th>解いた</th>
                <th>定着</th>
                <th>復習待ち</th>
              </tr>
            </thead>
            <tbody>
              {TOPICS.map((t) => {
                const s = engine.stats('grammar', [t]);
                return (
                  <tr key={t}>
                    <td>{t}</td>
                    <td>{s.total}</td>
                    <td>{s.seen}</td>
                    <td>{s.mastered}</td>
                    <td>{s.due}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Header() {
  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">文法</h1>
        <div className="page-caption">論文・発表で使う文法を、研究テーマの英文で（全 {CONTENT.grammar.length} 問）</div>
      </div>
    </div>
  );
}

function McqRunner({ engine, questions, onExit, onDataChanged }: { engine: Engine; questions: GrammarQ[]; onExit: () => void; onDataChanged: () => void }) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [log, setLog] = useState<boolean[]>([]);
  const rate = engine.settings().rate;
  const q = idx < questions.length ? questions[idx] : null;
  const full = useMemo(() => (q ? fillBlanks(q.question, q.choices[q.answer]) : ''), [q]);

  const pick = (k: number) => {
    if (!q || picked !== null) return;
    setPicked(k);
    const ok = k === q.answer;
    const ms = Date.now() - shownAt;
    const g: Grade = ok ? (ms < 15000 ? 3 : 2) : 1;
    engine.review(q.id, 'mcq', g, ms);
    onDataChanged();
    setLog((l) => [...l, ok]);
  };
  const next = () => {
    setIdx((i) => i + 1);
    setPicked(null);
    setShownAt(Date.now());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q) return;
      if (picked === null && ['1', '2', '3', '4'].includes(e.key)) pick(Number(e.key) - 1);
      else if (picked !== null && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!q) {
    const ok = log.filter(Boolean).length;
    return (
      <div className="card">
        <h2 className="section-title">結果: {ok} / {log.length} 問正解</h2>
        <p className="muted">間違えた問題は「復習待ち」として、忘れる前にまた出題されます。</p>
        <button type="button" className="btn btn-primary" onClick={onExit}>メニューに戻る</button>
      </div>
    );
  }

  return (
    <div className="card study-card">
      <div className="study-head">
        <strong>{idx + 1} / {questions.length}</strong>
        <span className="pill pill-gray">{q.topic}</span>
        <span className="pill pill-blue">Lv.{q.level}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm" onClick={onExit}>
          <X size={14} /> 中断
        </button>
      </div>
      <div className="front-text" style={{ margin: '14px 0' }}>{q.question}</div>
      <div className="choice-list">
        {q.choices.map((c, k) => {
          const state = picked === null ? '' : k === q.answer ? 'choice-correct' : k === picked ? 'choice-wrong' : 'choice-dim';
          return (
            <button key={k} type="button" className={`choice-btn ${state}`} onClick={() => pick(k)} disabled={picked !== null}>
              <span className="choice-key">{k + 1}</span>
              <span>{c}</span>
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className="study-back">
          <div className={`alert ${picked === q.answer ? 'alert-success' : 'alert-error'}`}>{picked === q.answer ? '正解' : `不正解（正解は ${q.answer + 1}）`}</div>
          <div className="answer-en">
            {full} <SpeakIcon text={full} rate={rate} />
          </div>
          <div className="answer-ja">{q.ja}</div>
          <div className="answer-note">{q.explanation}</div>
          <button type="button" className="btn btn-primary" onClick={next} autoFocus style={{ marginTop: 10 }}>
            次へ <span className="kbd">Enter</span>
          </button>
        </div>
      )}
    </div>
  );
}
