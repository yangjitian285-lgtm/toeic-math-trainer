import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenText, Check, Headphones, Mic, MicOff, PenLine, Play, Square } from 'lucide-react';
import { TtsPlayer } from '../components/TtsPlayer';
import { LETTERS } from '../components/DrillRunner';
import { TRAINING_LABELS, type TrainingKind } from '../math/config';
import type { DictationItem, Engine, MaterialSet, UnitData } from '../math/engine';
import { scoreDictation, type DictationResult, type DiffOp } from '../math/textdiff';
import { hashString, segmentsFromScript, speakSegments, stopSpeech } from '../utils/tts';

// --------------------------------------------------------------------------- speech recognition (Web Speech API)
interface SRLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onresult: ((ev: any) => void) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function getRecognizerCtor(): (new () => SRLike) | null {
  if (typeof window === 'undefined') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function useRecognizer() {
  const ctor = useMemo(() => getRecognizerCtor(), []);
  const recRef = useRef<SRLike | null>(null);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');

  const start = () => {
    if (!ctor) return;
    recRef.current?.abort();
    const rec = new ctor();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let txt = '';
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + ' ';
      setTranscript(txt.trim());
    };
    rec.onerror = (ev) => {
      setError(ev.error === 'not-allowed' ? 'マイクの使用が許可されていません' : `音声認識エラー: ${ev.error}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    setTranscript('');
    setError('');
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError('音声認識を開始できませんでした');
    }
  };
  const stop = () => {
    recRef.current?.stop();
  };
  useEffect(() => () => recRef.current?.abort(), []);
  return { supported: ctor !== null, listening, transcript, error, start, stop, setTranscript };
}

// --------------------------------------------------------------------------- diff view
export function DiffView({ ops }: { ops: DiffOp[] }) {
  return (
    <div className="diff-view">
      {ops.map((o, i) => {
        if (o.op === 'ok') return <span key={i} className="dw dw-ok">{o.ref} </span>;
        if (o.op === 'sub')
          return (
            <span key={i} className="dw dw-sub" title={`あなた: ${o.hyp}`}>
              <s>{o.hyp}</s>→<b>{o.ref}</b>{' '}
            </span>
          );
        if (o.op === 'del')
          return (
            <span key={i} className="dw dw-del" title="聞き落とし">
              [{o.ref}]{' '}
            </span>
          );
        return (
          <span key={i} className="dw dw-ins" title="余分な語">
            <s>{o.hyp}</s>{' '}
          </span>
        );
      })}
    </div>
  );
}

const RATES = [0.8, 1.0, 1.2, 1.5];

function RateLadder({ rate, onChange }: { rate: number; onChange: (r: number) => void }) {
  return (
    <div className="seg-group" role="group" aria-label="再生速度">
      {RATES.map((r) => (
        <button key={r} type="button" className={`seg-btn ${Math.abs(rate - r) < 1e-6 ? 'active' : ''}`} onClick={() => onChange(r)}>
          {r.toFixed(1)}x
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- 1. dictation
function DictationTrainer({ engine, onDataChanged }: { engine: Engine; onDataChanged: () => void }) {
  const [source, setSource] = useState<'all' | 'part2' | 'part34' | 'vocab'>('all');
  const [rate, setRate] = useState(1.0);
  const [queue, setQueue] = useState<DictationItem[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<DictationResult | null>(null);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [log, setLog] = useState<DictationResult[]>([]);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const start = () => {
    const q = engine.pickDictation(10, Math.floor(Date.now() / 1000), source);
    setQueue(q);
    setIdx(0);
    setInput('');
    setResult(null);
    setLog([]);
    setShownAt(Date.now());
  };

  const item = queue && idx < queue.length ? queue[idx] : null;

  const submit = () => {
    if (!item || result) return;
    const res = scoreDictation(item.text, input);
    engine.recordTraining('dictation', item.ref, res.nRef, res.nCorrect, (Date.now() - shownAt) / 1000, {
      rate,
      detail: { func: res.funcErr, content: res.contentErr, ins: res.insertions },
    });
    onDataChanged();
    setResult(res);
    setLog((l) => [...l, res]);
  };

  const next = () => {
    setIdx((i) => i + 1);
    setInput('');
    setResult(null);
    setShownAt(Date.now());
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  if (!queue) {
    return (
      <div className="card">
        <h2 className="section-title">ディクテーション（書き取り）</h2>
        <p>
          音声を聞いて 1 文をそのまま書き取ります。単語単位で自動採点し、<strong>機能語（冠詞・前置詞など弱く発音される語）</strong>と
          <strong>内容語</strong>のどちらで落としているかから、聞き取れない原因が「音の変化」か「語彙」かを判定します。
          解いた問題の素材を優先して出題します（解く → 聞き込む の順）。
        </p>
        <div className="form-row">
          <label className="field">
            <span>素材</span>
            <select className="input" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              <option value="all">すべて（おすすめ）</option>
              <option value="part2">Part 2 の問いかけ・応答</option>
              <option value="part34">Part 3・4 のスクリプト</option>
              <option value="vocab">単語の例文</option>
            </select>
          </label>
          <label className="field">
            <span>再生速度</span>
            <RateLadder rate={rate} onChange={setRate} />
          </label>
        </div>
        <button type="button" className="btn btn-primary" onClick={start}>
          <Play size={16} /> 10 文スタート
        </button>
      </div>
    );
  }

  if (!item) {
    const n = log.length;
    const acc = n > 0 ? log.reduce((a, r) => a + r.acc, 0) / n : 0;
    const func = log.reduce((a, r) => a + r.funcErr, 0);
    const content = log.reduce((a, r) => a + r.contentErr, 0);
    return (
      <div className="card">
        <h2 className="section-title">ディクテーション結果</h2>
        <div className="grid grid-3" style={{ marginBottom: 12 }}>
          <div className="kpi-card">
            <div className="kpi-label">平均正答率（語）</div>
            <div className="kpi-value">{Math.round(acc * 100)}%</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">機能語の誤り</div>
            <div className="kpi-value">{func} 語</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">内容語の誤り</div>
            <div className="kpi-value">{content} 語</div>
          </div>
        </div>
        <div className="alert alert-info">
          {func + content === 0
            ? '全文正解です。速度を 1.2x に上げるか、シャドーイングに進みましょう。'
            : func > content
              ? '取りこぼしの中心は機能語 → 音の連結・脱落に慣れる段階です。同じ素材をスクリプトを見ながらオーバーラッピング → シャドーイングしましょう。'
              : '取りこぼしの中心は内容語 → 知らない語・音で覚えていない語が原因です。単語ドリルで発音を聞きながら復習しましょう。'}
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setQueue(null)}>
          メニューに戻る
        </button>
      </div>
    );
  }

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <strong>
          {idx + 1} / {queue.length}
        </strong>
        <span className="muted">
          {item.source} ・ Lv.{item.level} ・ {item.words} 語
        </span>
        <button type="button" className="btn btn-sm" onClick={() => setQueue(null)}>
          中断
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '10px 0' }}>
        <TtsPlayer segments={[{ text: item.text, voice: item.voice }]} rate={rate} seed={hashString(item.ref)} label="再生（何度でも可）" />
        <RateLadder rate={rate} onChange={setRate} />
      </div>
      <textarea
        ref={inputRef}
        className="input"
        rows={3}
        placeholder="聞こえたとおりに英文を入力（Enter で採点）"
        value={input}
        disabled={Boolean(result)}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!result) submit();
          }
        }}
        style={{ width: '100%', fontSize: '1rem' }}
        autoFocus
      />
      {!result ? (
        <div style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-primary" onClick={submit}>
            <Check size={16} /> 採点
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <div className={`alert ${result.acc >= 0.9 ? 'alert-success' : result.acc >= 0.6 ? 'alert-warn' : 'alert-error'}`}>
            <strong>
              {result.nCorrect} / {result.nRef} 語（{Math.round(result.acc * 100)}%）
            </strong>{' '}
            ・ WER {(result.wer * 100).toFixed(0)}% ・ 機能語の誤り {result.funcErr} / 内容語の誤り {result.contentErr}
          </div>
          <DiffView ops={result.ops} />
          <div className="muted" style={{ margin: '6px 0' }}>
            凡例: <span className="dw dw-sub"><s>誤</s>→<b>正</b></span> 置換 ／ <span className="dw dw-del">[語]</span> 聞き落とし ／{' '}
            <span className="dw dw-ins"><s>語</s></span> 余分
          </div>
          <div className="passage" style={{ marginTop: 6 }}>{item.text}</div>
          <div className="alert alert-info" style={{ marginTop: 8 }}>{result.diagnosis}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <TtsPlayer segments={[{ text: item.text, voice: item.voice }]} rate={rate} seed={hashString(item.ref)} label="スクリプトを見ながらもう一度" compact />
            <button type="button" className="btn btn-primary" onClick={next} autoFocus>
              次へ
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- 2. shadowing
const STEPS = [
  { n: 1, title: '① 文字なしで聞く', show: false, desc: '何の話か（誰が・何を・なぜ）をつかむ。' },
  { n: 2, title: '② スクリプトで確認', show: true, desc: '聞き取れなかった箇所に印。知らない語か、知っているのに聞こえない（音の変化）かを分ける。' },
  { n: 3, title: '③ オーバーラッピング', show: true, desc: 'スクリプトを見ながら音声と同時に発声。区切り・弱く読む所・リズムを合わせる。' },
  { n: 4, title: '④ シャドーイング', show: false, desc: '文字を見ずに少し遅れて追いかける。止まったら③に戻る。最後は 1.2x〜1.5x で。' },
];

function ShadowingTrainer({ engine, onDataChanged }: { engine: Engine; onDataChanged: () => void }) {
  const sets = engine.materialSets('shadowing');
  const recommended = sets.find((s) => s.seen && s.times === 0) ?? sets.find((s) => s.seen) ?? sets[0];
  const [ref, setRef] = useState<string>(recommended?.ref ?? '');
  const [step, setStep] = useState(1);
  const [rate, setRate] = useState(0.8);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [sentScores, setSentScores] = useState<Record<number, DictationResult>>({});
  const [fullScore, setFullScore] = useState<DictationResult | null>(null);
  const [selfRate, setSelfRate] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [activeSent, setActiveSent] = useState<number | null>(null);
  const [throughMode, setThroughMode] = useState(false);
  const rec = useRecognizer();
  const cancelRef = useRef<(() => void) | null>(null);

  const mat: MaterialSet | undefined = sets.find((s) => s.ref === ref);
  const data: UnitData | null = useMemo(() => (mat ? engine.unit(mat.ref, 1) : null), [engine, mat]);
  const segs = useMemo(() => (data?.script ? segmentsFromScript(data.script) : []), [data]);
  const fullText = segs.map((s) => s.text).join(' ');
  const seed = hashString(ref);

  useEffect(() => {
    setSentScores({});
    setFullScore(null);
    setSelfRate(null);
    setSaved(false);
    setStartedAt(Date.now());
  }, [ref]);

  // 録音停止時に採点
  useEffect(() => {
    if (rec.listening || !rec.transcript) return;
    if (throughMode) {
      setFullScore(scoreDictation(fullText, rec.transcript));
      setThroughMode(false);
    } else if (activeSent !== null) {
      const res = scoreDictation(segs[activeSent].text, rec.transcript);
      setSentScores((m) => ({ ...m, [activeSent]: res }));
      setActiveSent(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.listening]);

  useEffect(() => () => cancelRef.current?.(), []);

  if (!mat || !data) return <div className="card">素材がありません。</div>;

  const playOne = (i: number) => {
    cancelRef.current?.();
    cancelRef.current = speakSegments([segs[i]], rate, seed, () => {});
  };

  const throughStart = () => {
    setThroughMode(true);
    rec.start();
    cancelRef.current?.();
    cancelRef.current = speakSegments(segs, rate, seed, (msg, playing) => {
      if (!playing && msg === '再生終了') window.setTimeout(() => rec.stop(), 1500);
    });
  };

  const sentDone = Object.values(sentScores);
  const measured: { acc: number; method: string } | null = fullScore
    ? { acc: fullScore.acc, method: 'asr-through' }
    : sentDone.length > 0
      ? {
          acc: sentDone.reduce((a, r) => a + r.nCorrect, 0) / Math.max(sentDone.reduce((a, r) => a + r.nRef, 0), 1),
          method: 'asr-sentence',
        }
      : selfRate !== null
        ? { acc: selfRate / 5, method: 'self' }
        : null;

  const save = () => {
    if (!measured) return;
    const secs = Math.min((Date.now() - startedAt) / 1000, 1800);
    engine.recordTraining('shadowing', mat.ref, mat.words, mat.words * measured.acc, secs, {
      rate,
      detail: { step, method: measured.method },
    });
    onDataChanged();
    setSaved(true);
  };

  const stepDef = STEPS[step - 1];

  return (
    <div className="grid grid-32">
      <div className="card">
        <h2 className="section-title">シャドーイング / 音読</h2>
        <label className="field">
          <span>素材（解いた問題がおすすめ: ✓）</span>
          <select className="input" value={ref} onChange={(e) => setRef(e.target.value)}>
            {sets.map((s) => (
              <option key={s.ref} value={s.ref}>
                {s.seen ? '✓ ' : ''}
                {s.type === 'part3' ? 'P3' : 'P4'} Lv.{s.level} {s.category}（{s.words} 語{s.times > 0 ? `・${s.times} 回・最高 ${Math.round((s.best ?? 0) * 100)}%` : ''}）
              </option>
            ))}
          </select>
        </label>
        <div className="seg-group" style={{ margin: '10px 0', flexWrap: 'wrap' }}>
          {STEPS.map((s) => (
            <button key={s.n} type="button" className={`seg-btn ${step === s.n ? 'active' : ''}`} onClick={() => setStep(s.n)}>
              {s.title}
            </button>
          ))}
        </div>
        <div className="alert alert-info" style={{ marginBottom: 10 }}>{stepDef.desc}</div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <TtsPlayer segments={segs} rate={rate} seed={seed} label="通しで再生" />
          <RateLadder rate={rate} onChange={setRate} />
        </div>
        {stepDef.show ? (
          <div className="passage" style={{ marginTop: 10 }}>
            {segs.map((s, i) => (
              <div key={i} className="shadow-line">
                <button type="button" className="btn btn-sm" onClick={() => playOne(i)} aria-label="この文を再生">
                  <Play size={12} />
                </button>
                <span>{s.text}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="muted" style={{ marginTop: 10 }}>（このステップではスクリプトを隠しています）</div>
        )}
      </div>

      <div className="card">
        <h2 className="section-title">採点と記録</h2>
        {rec.supported ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              ブラウザの音声認識で、言えた語の割合を測ります。<strong>イヤホン必須</strong>（スピーカーだと読み上げ音声を拾ってしまいます）。
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              {!rec.listening ? (
                <button type="button" className="btn btn-primary" onClick={throughStart}>
                  <Mic size={16} /> 通しでシャドーイングして採点
                </button>
              ) : (
                <button type="button" className="btn" onClick={rec.stop}>
                  <MicOff size={16} /> 録音停止
                </button>
              )}
            </div>
            <details>
              <summary style={{ cursor: 'pointer', fontSize: '0.88rem' }}>1 文ずつリピーティングで採点</summary>
              {segs.map((s, i) => (
                <div key={i} className="shadow-line" style={{ alignItems: 'center' }}>
                  <button type="button" className="btn btn-sm" onClick={() => playOne(i)} aria-label="再生">
                    <Play size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={rec.listening}
                    onClick={() => {
                      setActiveSent(i);
                      rec.start();
                    }}
                    aria-label="録音"
                  >
                    {rec.listening && activeSent === i ? <Square size={12} /> : <Mic size={12} />}
                  </button>
                  <span style={{ fontSize: '0.85rem' }}>
                    {stepDef.show ? s.text : `文 ${i + 1}`}
                    {sentScores[i] && <strong> — {Math.round(sentScores[i].acc * 100)}%</strong>}
                  </span>
                  {rec.listening && activeSent === i && (
                    <button type="button" className="btn btn-sm" onClick={rec.stop}>
                      停止
                    </button>
                  )}
                </div>
              ))}
            </details>
            {rec.listening && <div className="muted" style={{ marginTop: 8 }}>🎙️ 認識中: {rec.transcript || '…'}</div>}
            {rec.error && <div className="alert alert-warn">{rec.error}</div>}
            {fullScore && (
              <div style={{ marginTop: 10 }}>
                <div className="alert alert-success">
                  通し一致率 <strong>{Math.round(fullScore.acc * 100)}%</strong>（{fullScore.nCorrect}/{fullScore.nRef} 語）
                </div>
                <DiffView ops={fullScore.ops} />
              </div>
            )}
          </>
        ) : (
          <p className="muted" style={{ marginTop: 0 }}>
            このブラウザは音声認識に未対応です（Chrome / Edge で自動採点できます）。自己評価で記録してください。
          </p>
        )}
        <div style={{ marginTop: 12 }}>
          <div className="muted" style={{ marginBottom: 4 }}>自己評価（どれだけ遅れずに言えたか）</div>
          <div className="seg-group">
            {[1, 2, 3, 4, 5].map((v) => (
              <button key={v} type="button" className={`seg-btn ${selfRate === v ? 'active' : ''}`} onClick={() => setSelfRate(v)}>
                {v}
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-primary" disabled={!measured || saved} onClick={save}>
            {saved ? '記録しました' : `記録する${measured ? `（${Math.round(measured.acc * 100)}%・${rate.toFixed(1)}x）` : ''}`}
          </button>
          <div className="muted" style={{ marginTop: 6 }}>
            練習時間は「長文リスニング」の学習時間として予測モデルに反映されます。目安: 1 素材を 0.8x → 1.0x → 1.2x の順に、各ステップ 2〜5 回。
          </div>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- 3. speed reading
type SpeedPhase = 'select' | 'reading' | 'questions' | 'result';

function SpeedReader({ engine, onDataChanged }: { engine: Engine; onDataChanged: () => void }) {
  const sets = engine.materialSets('speed');
  const firstFresh = sets.find((s) => !s.seen && s.type === 'part7') ?? sets[0];
  const [ref, setRef] = useState(firstFresh?.ref ?? '');
  const [phase, setPhase] = useState<SpeedPhase>('select');
  const [t0, setT0] = useState(0);
  const [readSec, setReadSec] = useState(0);
  const [choices, setChoices] = useState<(number | null)[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const mat = sets.find((s) => s.ref === ref);
  const data = useMemo(() => (mat ? engine.unit(mat.ref, 7) : null), [engine, mat]);

  useEffect(() => {
    if (phase !== 'reading') return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [phase]);

  if (!mat || !data) return <div className="card">素材がありません。</div>;
  const target = engine.S.wpm_target;
  const wpm = readSec > 0 ? (mat.words / readSec) * 60 : 0;
  const nOk = data.questions.filter((q, j) => choices[j] === q.answer).length;

  const startReading = () => {
    setChoices(data.questions.map(() => null));
    setT0(Date.now());
    setNow(Date.now());
    setPhase('reading');
  };
  const finishReading = () => {
    setReadSec((Date.now() - t0) / 1000);
    setPhase('questions');
  };
  const submit = () => {
    engine.recordTraining('speed', mat.ref, mat.words, nOk, readSec, {
      nQ: data.questions.length,
      detail: { seen: mat.seen },
    });
    onDataChanged();
    setPhase('result');
  };

  if (phase === 'select') {
    const cur = engine.currentWpm();
    return (
      <div className="card">
        <h2 className="section-title">速読（WPM 計測）</h2>
        <p>
          文書を 1 回だけ読み、読み終えたらボタン → 文書を隠して設問に答えます。<strong>読解速度 = 語数 ÷ 読んだ時間</strong>、
          理解度 = 設問の正答率。理解度 60% 未満の回は速度の推定から除外します（読み飛ばし防止）。
          Part 7 を 55 分で完走するには約 <strong>{target} wpm</strong> が目安です。
        </p>
        <div className="kpi-card" style={{ marginBottom: 12 }}>
          <div className="kpi-label">現在の読解速度（直近 5 回の中央値）</div>
          <div className="kpi-value">{cur ? `${Math.round(cur)} wpm` : '未計測'}</div>
        </div>
        <label className="field">
          <span>文書（未読がおすすめ。既読は速度が高めに出ます）</span>
          <select className="input" value={ref} onChange={(e) => setRef(e.target.value)}>
            {sets.map((s) => (
              <option key={s.ref} value={s.ref}>
                {s.seen ? '（既読）' : ''}
                {s.type === 'part7' ? 'P7' : 'P6'} Lv.{s.level} {s.category}（{s.words} 語{s.best ? `・最高 ${Math.round(s.best)} wpm` : ''}）
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary" onClick={startReading} style={{ marginTop: 10 }}>
          <BookOpenText size={16} /> 読み始める（タイマー開始）
        </button>
      </div>
    );
  }

  if (phase === 'reading') {
    const el = (now - t0) / 1000;
    return (
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong>{mat.words} 語</strong>
          <span className="timer-pill">
            経過 {Math.floor(el / 60)}:{String(Math.floor(el % 60)).padStart(2, '0')} ／ {target} wpm なら{' '}
            {Math.floor((mat.words / target) * 60 / 60)}:{String(Math.round(((mat.words / target) * 60) % 60)).padStart(2, '0')}
          </span>
        </div>
        {data.title && <div style={{ fontWeight: 700 }}>{data.title}</div>}
        {data.passage && <div className="passage">{data.passage}</div>}
        {data.passages?.map((p, i) => (
          <div key={i} style={{ margin: '10px 0' }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>{p.title}</div>
            <div className="passage">{p.text}</div>
          </div>
        ))}
        <button type="button" className="btn btn-primary" onClick={finishReading}>
          読み終えた
        </button>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="alert alert-info">
        読んだ時間 {readSec.toFixed(0)} 秒 → <strong>{Math.round(wpm)} wpm</strong>（目標 {target} wpm）
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {data.questions.map((q, j) => (
          <div key={q.id} style={{ padding: 12, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>
              Q{j + 1}. {q.prompt}
              {phase === 'result' && (choices[j] === q.answer ? ' ✅' : ' ❌')}
            </div>
            {q.choices.map((c, ci) => (
              <label key={ci} style={{ display: 'flex', gap: 8, fontSize: '0.92rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  name={`speed_${j}`}
                  disabled={phase === 'result'}
                  checked={choices[j] === ci}
                  onChange={() => setChoices((prev) => prev.map((v, k) => (k === j ? ci : v)))}
                />
                <span style={{ fontWeight: phase === 'result' && ci === q.answer ? 700 : 400 }}>
                  ({LETTERS[ci]}) {c}
                </span>
              </label>
            ))}
            {phase === 'result' && q.explanation && <div className="alert alert-info" style={{ marginTop: 6 }}>{q.explanation}</div>}
          </div>
        ))}
      </div>
      {phase === 'questions' ? (
        <button type="button" className="btn btn-primary" style={{ marginTop: 12 }} onClick={submit}>
          解答する
        </button>
      ) : (
        (() => {
          const acc = nOk / Math.max(data.questions.length, 1);
          const pace = engine.paceReport();
          return (
            <div style={{ marginTop: 12 }}>
              <div className="grid grid-3" style={{ marginBottom: 12 }}>
                <div className="kpi-card">
                  <div className="kpi-label">読解速度</div>
                  <div className="kpi-value">{Math.round(wpm)} wpm</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">理解度</div>
                  <div className="kpi-value">
                    {nOk}/{data.questions.length}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">有効速度（速度 × 理解度）</div>
                  <div className="kpi-value">{Math.round(wpm * acc)} wpm</div>
                </div>
              </div>
              {acc < 0.6 && <div className="alert alert-warn">理解度が 60% 未満のため、この回は読解速度の推定に使いません。速度を落として精読しましょう。</div>}
              {wpm > 450 && <div className="alert alert-warn">450 wpm を超える速度は「読む」ではなく拾い読みとみなし、読解速度の推定に使いません。</div>}
              {pace.advice.map((a, i) => (
                <div key={i} className="alert alert-info">{a}</div>
              ))}
              <button type="button" className="btn btn-primary" onClick={() => setPhase('select')}>
                別の文書へ
              </button>
            </div>
          );
        })()
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- page
export function TrainingPage({
  engine,
  onDataChanged,
  initialTab = 'dictation',
}: {
  engine: Engine;
  onDataChanged: () => void;
  initialTab?: TrainingKind;
}) {
  const [tab, setTab] = useState<TrainingKind>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  useEffect(() => () => stopSpeech(), []);
  const icons: Record<TrainingKind, typeof Mic> = { dictation: PenLine, shadowing: Headphones, speed: BookOpenText };
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">トレーニング</h1>
          <div className="page-caption">
            問題を「解く」だけでなく、同じ素材を「聞き込む・声に出す・速く読む」ことで処理速度を上げる（700 点の壁は処理速度）。
          </div>
        </div>
      </div>
      <div className="tabs">
        {(Object.keys(TRAINING_LABELS) as TrainingKind[]).map((k) => {
          const Icon = icons[k];
          return (
            <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
              <Icon size={14} /> {TRAINING_LABELS[k]}
            </button>
          );
        })}
      </div>
      {tab === 'dictation' && <DictationTrainer engine={engine} onDataChanged={onDataChanged} />}
      {tab === 'shadowing' && <ShadowingTrainer engine={engine} onDataChanged={onDataChanged} />}
      {tab === 'speed' && <SpeedReader engine={engine} onDataChanged={onDataChanged} />}
    </div>
  );
}
