import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Headphones, Play } from 'lucide-react';
import { TtsPlayer } from '../components/TtsPlayer';
import { DiffLegend, DiffView, RateLadder, useRecognizer } from '../components/speech';
import { CONTENT, wordCount, type Talk } from '../core/content';
import type { Engine } from '../core/engine';
import { scoreDictation, type DictationResult } from '../core/textdiff';
import { hashString, segmentsFromScript, speakSegments } from '../utils/tts';

type Step = 'listen' | 'script' | 'shadow' | 'dictation';

const STEPS: { k: Step; label: string; desc: string }[] = [
  { k: 'listen', label: '① 聞いて答える', desc: '文字を見ずに聞き、設問に答える。数字・but / however の後・最後の結論に集中。' },
  { k: 'script', label: '② スクリプト確認', desc: '聞き取れなかった所を確認。知らない語なのか、知っているのに聞こえない（音の変化）のかを区別する。' },
  { k: 'shadow', label: '③ シャドーイング', desc: '1 文ずつ聞いて真似る → 通しで追いかける。🎤 で話すと一致率を自動採点（Chrome / Edge）。' },
  { k: 'dictation', label: '④ ディクテーション', desc: '1 文ずつ書き取り。冠詞・前置詞の抜けは「音の変化」、名詞・動詞の誤りは「語彙」が原因。' },
];

const SPEAKER_LABEL: Record<string, string> = { M: '男性 A', W: '女性 A', M2: '男性 B', W2: '女性 B（座長）', N: '' };

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

export function ListeningPage({ engine, onDataChanged }: Props) {
  const talks = CONTENT.talks;
  const firstUndone = talks.find((t) => engine.practices('listening', t.id).length === 0) ?? talks[0];
  const [ref, setRef] = useState(firstUndone.id);
  const [step, setStep] = useState<Step>('listen');
  const [rate, setRate] = useState(engine.settings().rate);
  const talk = talks.find((t) => t.id === ref) ?? talks[0];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">研究発表リスニング</h1>
          <div className="page-caption">研究室の会話 → 講義 → 学会発表 → 質疑応答 → 基調講演と、易しい順に {talks.length} 本（音声はブラウザの読み上げ）</div>
        </div>
      </div>

      <div className="card">
        <div className="talk-list">
          {talks.map((t) => {
            const best = engine.best('listening', t.id);
            const n = engine.practices(undefined, t.id).length;
            return (
              <button key={t.id} type="button" className={`talk-item ${t.id === ref ? 'talk-on' : ''}`} onClick={() => { setRef(t.id); setStep('listen'); }}>
                <div className="talk-item-head">
                  <span className="pill pill-blue">Lv.{t.level}</span>
                  <span className="pill pill-gray">{t.kind}</span>
                  {best !== null && <span className="pill pill-green">{Math.round(best * 100)}%</span>}
                </div>
                <div style={{ fontWeight: 700 }}>{t.title}</div>
                <div className="muted" style={{ fontSize: '0.78rem' }}>{t.title_ja}{n > 0 ? ` ・ 練習 ${n} 回` : ''}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title" style={{ marginBottom: 4 }}>
          <Headphones size={18} className="title-icon" /> {talk.title}
        </h2>
        <div className="muted" style={{ marginBottom: 10 }}>{talk.summary_ja}</div>
        <div className="tabs" style={{ marginBottom: 8 }}>
          {STEPS.map((s) => (
            <button key={s.k} type="button" className={`tab-btn ${step === s.k ? 'active' : ''}`} onClick={() => setStep(s.k)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="alert alert-info" style={{ marginBottom: 10 }}>{STEPS.find((s) => s.k === step)?.desc}</div>
        <div style={{ marginBottom: 10 }}>
          <RateLadder rate={rate} onChange={setRate} />
        </div>
        {step === 'listen' && <ListenStep key={talk.id} engine={engine} talk={talk} rate={rate} onDataChanged={onDataChanged} onNext={() => setStep('script')} />}
        {step === 'script' && <ScriptStep key={talk.id} talk={talk} rate={rate} />}
        {step === 'shadow' && <ShadowStep key={talk.id} engine={engine} talk={talk} rate={rate} onDataChanged={onDataChanged} />}
        {step === 'dictation' && <DictationStep key={talk.id} engine={engine} talk={talk} rate={rate} onDataChanged={onDataChanged} />}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- ① 聞いて答える
function ListenStep({ engine, talk, rate, onDataChanged, onNext }: { engine: Engine; talk: Talk; rate: number; onDataChanged: () => void; onNext: () => void }) {
  const segs = useMemo(() => segmentsFromScript(talk.script.map((l) => ({ speaker: l.speaker, text: l.text }))), [talk]);
  const [answers, setAnswers] = useState<(number | null)[]>(() => talk.questions.map(() => null));
  const [done, setDone] = useState(false);
  const [startedAt] = useState(() => Date.now());

  const submit = () => {
    const ok = talk.questions.filter((q, i) => answers[i] === q.answer).length;
    engine.practice('listening', talk.id, ok / talk.questions.length, talk.questions.length, (Date.now() - startedAt) / 1000, { rate });
    onDataChanged();
    setDone(true);
  };
  const nOk = talk.questions.filter((q, i) => answers[i] === q.answer).length;

  return (
    <div>
      <TtsPlayer segments={segs} rate={rate} seed={hashString(talk.id)} label="音声を再生（何度でも可）" />
      <div className="muted" style={{ fontSize: '0.8rem' }}>設問を先に読んでから聞くと、聞くべき所がわかります（本番の発表でもスライドのタイトルが「設問」の役割）。</div>
      {talk.questions.map((q, i) => (
        <div key={i} className="q-block">
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Q{i + 1}. {q.q}</div>
          <div className="choice-list">
            {q.choices.map((c, k) => {
              const state = !done ? (answers[i] === k ? 'choice-picked' : '') : k === q.answer ? 'choice-correct' : answers[i] === k ? 'choice-wrong' : 'choice-dim';
              return (
                <button key={k} type="button" className={`choice-btn ${state}`} disabled={done} onClick={() => setAnswers((a) => a.map((v, j) => (j === i ? k : v)))}>
                  <span className="choice-key">{'ABCD'[k]}</span>
                  <span>{c}</span>
                </button>
              );
            })}
          </div>
          {done && <div className="answer-note">{q.explanation}</div>}
        </div>
      ))}
      {!done ? (
        <button type="button" className="btn btn-primary" onClick={submit} disabled={answers.some((a) => a === null)}>
          <Check size={16} /> 答え合わせ
        </button>
      ) : (
        <div>
          <div className={`alert ${nOk === talk.questions.length ? 'alert-success' : 'alert-warn'}`}>
            {nOk} / {talk.questions.length} 問正解。次はスクリプトで聞き取れなかった所を確認しましょう。
          </div>
          <button type="button" className="btn btn-primary" onClick={onNext}>② スクリプト確認へ</button>
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- ② スクリプト
function ScriptStep({ talk, rate }: { talk: Talk; rate: number }) {
  const [showJa, setShowJa] = useState(true);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);
  const segs = useMemo(() => segmentsFromScript(talk.script.map((l) => ({ speaker: l.speaker, text: l.text }))), [talk]);
  const words = talk.script.reduce((a, l) => a + wordCount(l.text), 0);

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <TtsPlayer segments={segs} rate={rate} seed={hashString(talk.id)} label="通しで再生" compact />
        <label className="toggle-wrap">
          <input type="checkbox" checked={showJa} onChange={(e) => setShowJa(e.target.checked)} /> 日本語訳を表示
        </label>
        <span className="muted" style={{ fontSize: '0.8rem' }}>{words} 語</span>
      </div>
      <div className="script-box">
        {talk.script.map((l, i) => (
          <div key={i} className="script-line">
            <button
              type="button"
              className="btn btn-sm icon-btn"
              aria-label="この行を再生"
              onClick={() => {
                cancelRef.current?.();
                cancelRef.current = speakSegments(segmentsFromScript([{ speaker: l.speaker, text: l.text }]), rate, hashString(talk.id), () => {});
              }}
            >
              <Play size={12} />
            </button>
            <div>
              {SPEAKER_LABEL[l.speaker] && <span className="speaker">{SPEAKER_LABEL[l.speaker]}</span>}
              <span>{l.text}</span>
              {showJa && <div className="muted" style={{ fontSize: '0.85rem' }}>{l.ja}</div>}
            </div>
          </div>
        ))}
      </div>
      <h3 className="sub-title">語句</h3>
      <div className="chip-row">
        {talk.glossary.map((g) => (
          <span key={g.en} className="chip chip-static">
            <b>{g.en}</b>&nbsp;{g.ja}
          </span>
        ))}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- ③ シャドーイング
function ShadowStep({ engine, talk, rate, onDataChanged }: { engine: Engine; talk: Talk; rate: number; onDataChanged: () => void }) {
  const segs = useMemo(() => segmentsFromScript(talk.script.map((l) => ({ speaker: l.speaker, text: l.text }))), [talk]);
  const [active, setActive] = useState<number | null>(null);
  const [scores, setScores] = useState<Record<number, DictationResult>>({});
  const [showText, setShowText] = useState(true);
  const [saved, setSaved] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const rec = useRecognizer();
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  useEffect(() => {
    if (rec.listening || !rec.transcript || active === null) return;
    setScores((m) => ({ ...m, [active]: scoreDictation(segs[active].text, rec.transcript) }));
    setActive(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.listening]);

  const play = (i: number) => {
    cancelRef.current?.();
    cancelRef.current = speakSegments([segs[i]], rate, hashString(talk.id), () => {});
  };
  const record = (i: number) => {
    setActive(i);
    rec.start();
  };

  const done = Object.values(scores);
  const acc = done.length ? done.reduce((a, r) => a + r.nCorrect, 0) / Math.max(done.reduce((a, r) => a + r.nRef, 0), 1) : null;

  const save = () => {
    if (acc === null) return;
    const words = done.reduce((a, r) => a + r.nRef, 0);
    engine.practice('shadowing', talk.id, acc, words, (Date.now() - startedAt) / 1000, { rate, sentences: done.length });
    onDataChanged();
    setSaved(true);
  };

  return (
    <div>
      <label className="toggle-wrap" style={{ marginBottom: 8 }}>
        <input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} /> 英文を表示（オフにすると本当のシャドーイング）
      </label>
      {!rec.supported && <div className="alert alert-warn">このブラウザは音声認識に対応していません。音声を聞いて声に出す練習だけ行い、Chrome / Edge では自動採点が使えます。</div>}
      {rec.error && <div className="alert alert-error">{rec.error}</div>}
      <div className="script-box">
        {segs.map((s, i) => (
          <div key={i} className="script-line">
            <button type="button" className="btn btn-sm icon-btn" onClick={() => play(i)} aria-label="再生">
              <Play size={12} />
            </button>
            <div style={{ flex: 1 }}>
              <div>{showText ? s.text : <span className="muted">（{wordCount(s.text)} 語）</span>}</div>
              {scores[i] && (
                <div style={{ marginTop: 4 }}>
                  <span className={`pill ${scores[i].acc >= 0.9 ? 'pill-green' : scores[i].acc >= 0.6 ? 'pill-amber' : 'pill-red'}`}>{Math.round(scores[i].acc * 100)}%</span>
                  <DiffView ops={scores[i].ops} />
                </div>
              )}
            </div>
            {rec.supported &&
              (rec.listening && active === i ? (
                <button type="button" className="btn btn-sm btn-danger" onClick={rec.stop}>停止</button>
              ) : (
                <button type="button" className="btn btn-sm" disabled={rec.listening} onClick={() => record(i)}>🎤</button>
              ))}
          </div>
        ))}
      </div>
      {done.length > 0 && <DiffLegend />}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        {acc !== null && <strong>平均一致率 {Math.round(acc * 100)}%（{done.length} 文）</strong>}
        <button type="button" className="btn btn-primary" disabled={acc === null || saved} onClick={save}>
          {saved ? '記録しました' : '記録する'}
        </button>
        {!rec.supported && (
          <button type="button" className="btn" disabled={saved} onClick={() => { engine.practice('shadowing', talk.id, -1, 0, (Date.now() - startedAt) / 1000, { rate, self: true }); onDataChanged(); setSaved(true); }}>
            練習時間だけ記録
          </button>
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- ④ ディクテーション
function DictationStep({ engine, talk, rate, onDataChanged }: { engine: Engine; talk: Talk; rate: number; onDataChanged: () => void }) {
  const segs = useMemo(() => segmentsFromScript(talk.script.map((l) => ({ speaker: l.speaker, text: l.text }))), [talk]);
  const [i, setI] = useState(0);
  const [input, setInput] = useState('');
  const [res, setRes] = useState<DictationResult | null>(null);
  const [log, setLog] = useState<DictationResult[]>([]);
  const [startedAt] = useState(() => Date.now());
  const [saved, setSaved] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  const play = () => {
    cancelRef.current?.();
    cancelRef.current = speakSegments([segs[i]], rate, hashString(talk.id), () => {});
  };
  useEffect(() => {
    if (i < segs.length) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  const submit = () => {
    if (res) return;
    const r = scoreDictation(segs[i].text, input);
    setRes(r);
    setLog((l) => [...l, r]);
  };
  const next = () => {
    setI((x) => x + 1);
    setInput('');
    setRes(null);
  };

  const finished = i >= segs.length;
  const nRef = log.reduce((a, r) => a + r.nRef, 0);
  const ok = log.reduce((a, r) => a + r.nCorrect, 0);
  const func = log.reduce((a, r) => a + r.funcErr, 0);
  const content = log.reduce((a, r) => a + r.contentErr, 0);

  // 全文終わったら 1 回だけ記録
  useEffect(() => {
    if (!finished || saved || log.length === 0) return;
    engine.practice('dictation', talk.id, ok / Math.max(nRef, 1), nRef, (Date.now() - startedAt) / 1000, { rate, func, content });
    onDataChanged();
    setSaved(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  if (finished) {
    return (
      <div>
        <div className="alert alert-success">
          全 {segs.length} 文終了。語の一致率 {Math.round((ok / Math.max(nRef, 1)) * 100)}% ・ 機能語の誤り {func} ・ 内容語の誤り {content}
        </div>
        <div className="alert alert-info">
          {func > content
            ? '冠詞・前置詞など弱く発音される語の取りこぼしが中心 → 音の連結・脱落の問題です。スクリプトを見ながらのオーバーラッピングが効きます。'
            : content > 0
              ? '名詞・動詞など内容語の誤りが中心 → 知らない語、または音で覚えていない語です。単語ページで発音とセットで復習しましょう。'
              : '完璧です。速度を 1.2x に上げて挑戦しましょう。'}
        </div>
        <button type="button" className="btn" onClick={() => { setI(0); setLog([]); setSaved(false); }}>もう一度</button>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <strong>{i + 1} / {segs.length}</strong>
        <button type="button" className="btn btn-primary btn-sm" onClick={play}>
          <Play size={14} /> もう一度聞く
        </button>
      </div>
      <textarea
        className="input"
        rows={3}
        style={{ width: '100%', fontSize: '1rem' }}
        placeholder="聞こえたとおりに英文を入力（Enter で採点）"
        value={input}
        disabled={Boolean(res)}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (res) next();
            else submit();
          }
        }}
        autoFocus
      />
      {!res ? (
        <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={submit}>
          <Check size={16} /> 採点
        </button>
      ) : (
        <div style={{ marginTop: 8 }}>
          <div className={`alert ${res.acc >= 0.9 ? 'alert-success' : res.acc >= 0.6 ? 'alert-warn' : 'alert-error'}`}>
            {res.nCorrect} / {res.nRef} 語（{Math.round(res.acc * 100)}%）
          </div>
          <DiffView ops={res.ops} />
          <DiffLegend />
          <div className="passage">{segs[i].text}</div>
          <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={next} autoFocus>
            次へ
          </button>
        </div>
      )}
    </div>
  );
}

