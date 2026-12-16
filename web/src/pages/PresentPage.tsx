import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Play, RotateCcw, Square, Timer } from 'lucide-react';
import { TtsPlayer } from '../components/TtsPlayer';
import { DiffLegend, DiffView, MicButton, RateLadder, SpeakIcon, useRecognizer } from '../components/speech';
import { CONTENT, wordCount, type Slide, type SlideLine } from '../core/content';
import type { Engine } from '../core/engine';
import { scoreDictation, type DictationResult } from '../core/textdiff';
import { hashString } from '../utils/tts';

type Mode = 'read' | 'speak' | 'edit' | 'rehearse';

const PRES = CONTENT.presentation;

/** 自分の原稿（あれば）を反映したスライドの行 */
export function slideLines(engine: Engine, slide: Slide): { lines: SlideLine[]; custom: boolean } {
  const note = engine.store.note(`slide:${slide.id}`);
  if (note === null) return { lines: slide.lines, custom: false };
  const lines = note
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((en) => ({ en, ja: '' }));
  return { lines, custom: true };
}

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

export function PresentPage({ engine, onDataChanged }: Props) {
  const [idx, setIdx] = useState(0);
  const [mode, setMode] = useState<Mode>('read');
  const [rate, setRate] = useState(engine.settings().rate);
  const slide = PRES.slides[idx];
  const { lines, custom } = slideLines(engine, slide);
  const totalTarget = PRES.slides.reduce((a, s) => a + s.seconds, 0);
  const totalWords = PRES.slides.reduce((a, s) => a + slideLines(engine, s).lines.reduce((b, l) => b + wordCount(l.en), 0), 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">発表練習</h1>
          <div className="page-caption">{PRES.title_ja}</div>
        </div>
      </div>
      <div className="alert alert-warn" style={{ marginBottom: 12 }}>{PRES.note_ja}</div>

      {mode !== 'rehearse' && (
        <div className="card">
          <div className="slide-nav">
            {PRES.slides.map((s, i) => {
              const n = engine.practices('speaking', s.id).length;
              const isCustom = engine.store.note(`slide:${s.id}`) !== null;
              return (
                <button key={s.id} type="button" className={`slide-chip ${i === idx ? 'slide-chip-on' : ''}`} onClick={() => setIdx(i)}>
                  <b>{s.n}</b> {s.title_ja}
                  {n > 0 && <span className="chip-count">✓{n}</span>}
                  {isCustom && <span className="chip-count">✎</span>}
                </button>
              );
            })}
          </div>
          <div className="muted" style={{ fontSize: '0.8rem', marginTop: 6 }}>
            全 {PRES.slides.length} 枚 ・ 目標 {Math.round(totalTarget / 60)} 分 ・ 原稿 {totalWords} 語（目標時間で話すと約 {Math.round(totalWords / (totalTarget / 60))} 語/分）
          </div>
        </div>
      )}

      <div className="tabs">
        {([
          ['read', '読む・聞く'],
          ['speak', '日 → 英で話す'],
          ['edit', '原稿を編集'],
          ['rehearse', '通し練習（タイマー）'],
        ] as [Mode, string][]).map(([k, label]) => (
          <button key={k} type="button" className={`tab-btn ${mode === k ? 'active' : ''}`} onClick={() => setMode(k)}>
            {label}
          </button>
        ))}
      </div>

      {mode === 'rehearse' ? (
        <Rehearsal engine={engine} onDataChanged={onDataChanged} />
      ) : (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <button type="button" className="btn btn-sm" disabled={idx === 0} onClick={() => setIdx(idx - 1)} aria-label="前のスライド">
              <ChevronLeft size={16} />
            </button>
            <strong>
              Slide {slide.n} / {PRES.slides.length}
            </strong>
            <button type="button" className="btn btn-sm" disabled={idx === PRES.slides.length - 1} onClick={() => setIdx(idx + 1)} aria-label="次のスライド">
              <ChevronRight size={16} />
            </button>
            <span className="muted">目標 {slide.seconds} 秒</span>
            <span style={{ flex: 1 }} />
            <RateLadder rate={rate} onChange={setRate} />
          </div>
          <SlideMock slide={slide} />
          {mode === 'read' && <ReadMode slide={slide} lines={lines} custom={custom} rate={rate} />}
          {mode === 'speak' && <SpeakMode key={slide.id} engine={engine} slide={slide} lines={lines} custom={custom} rate={rate} onDataChanged={onDataChanged} />}
          {mode === 'edit' && <EditMode key={slide.id} engine={engine} slide={slide} onDataChanged={onDataChanged} />}
          <div className="alert alert-info" style={{ marginTop: 12 }}>
            <b>コツ:</b> {slide.tip}
          </div>
        </div>
      )}
    </div>
  );
}

function SlideMock({ slide }: { slide: Slide }) {
  return (
    <div className="slide-mock">
      <div className="slide-mock-title">{slide.n === 1 ? PRES.title : slide.title}</div>
      <ul>
        {slide.bullets.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>
    </div>
  );
}

function ReadMode({ slide, lines, custom, rate }: { slide: Slide; lines: SlideLine[]; custom: boolean; rate: number }) {
  const [showJa, setShowJa] = useState(true);
  const segs = useMemo(() => lines.map((l) => ({ text: l.en, voice: 'N', pause: 450 })), [lines]);
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <TtsPlayer segments={segs} rate={rate} seed={hashString(slide.id)} label="このスライドの原稿を再生" />
        {!custom && (
          <label className="toggle-wrap">
            <input type="checkbox" checked={showJa} onChange={(e) => setShowJa(e.target.checked)} /> 日本語訳
          </label>
        )}
        {custom && <span className="pill pill-blue">自分の原稿</span>}
      </div>
      <div className="script-box">
        {lines.map((l, i) => (
          <div key={i} className="script-line">
            <SpeakIcon text={l.en} rate={rate} />
            <div>
              <div className="phrase-en">{l.en}</div>
              {showJa && l.ja && <div className="muted">{l.ja}</div>}
            </div>
          </div>
        ))}
      </div>
      <p className="muted" style={{ fontSize: '0.82rem' }}>
        練習の順番: ① 聞きながら目で追う → ② 音声と同時に読む（オーバーラッピング）→ ③ 「日 → 英で話す」でスライドだけ見て言えるか確認 → ④ 通し練習。
      </p>
    </div>
  );
}

function SpeakMode({ engine, slide, lines, custom, rate, onDataChanged }: { engine: Engine; slide: Slide; lines: SlideLine[]; custom: boolean; rate: number; onDataChanged: () => void }) {
  const [i, setI] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<Record<number, DictationResult>>({});
  const [startedAt] = useState(() => Date.now());
  const [saved, setSaved] = useState(false);
  const [typed, setTyped] = useState('');
  const rec = useRecognizer();
  const line = lines[i];

  useEffect(() => {
    if (rec.listening || !rec.transcript || !line) return;
    setResults((m) => ({ ...m, [i]: scoreDictation(line.en, rec.transcript) }));
    setRevealed(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.listening]);

  const check = () => {
    if (typed.trim()) setResults((m) => ({ ...m, [i]: scoreDictation(line.en, typed) }));
    setRevealed(true);
  };
  const go = (k: number) => {
    setI(k);
    setRevealed(false);
    setTyped('');
    rec.reset();
  };
  const done = Object.values(results);
  const avg = done.length ? done.reduce((a, r) => a + r.acc, 0) / done.length : null;

  const save = () => {
    engine.practice('speaking', slide.id, avg ?? -1, lines.reduce((a, l) => a + wordCount(l.en), 0), (Date.now() - startedAt) / 1000, { lines: done.length });
    onDataChanged();
    setSaved(true);
  };

  if (!line) return null;
  const firstWords = line.en.split(' ').slice(0, 3).join(' ');
  return (
    <div>
      <div className="muted" style={{ marginBottom: 6 }}>
        {i + 1} / {lines.length} 文目 ・ {custom ? '自分の原稿：ヒントを見ずに言ってみる' : '日本語を見て英語で言う（原稿を丸暗記ではなく、意味から言う練習）'}
      </div>
      <div className="front-text" style={{ marginBottom: 8 }}>{custom ? `（${wordCount(line.en)} 語の文）ヒント: ${firstWords} ...` : line.ja}</div>
      {!revealed && (
        <>
          {!custom && (
            <details className="hint">
              <summary>ヒント（最初の 3 語）</summary>
              {firstWords} ...
            </details>
          )}
          <textarea className="input" rows={2} style={{ width: '100%' }} placeholder="書いて確認してもよい（Enter で答え合わせ）" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); check(); } }} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
            <MicButton rec={rec} label="英語で話す" />
            <button type="button" className="btn" onClick={check}>答えを見る</button>
            {rec.error && <span className="text-danger">{rec.error}</span>}
          </div>
        </>
      )}
      {revealed && (
        <div className="study-back">
          {results[i] && (
            <>
              <div className={`alert ${results[i].acc >= 0.85 ? 'alert-success' : results[i].acc >= 0.6 ? 'alert-warn' : 'alert-error'}`}>
                一致率 {Math.round(results[i].acc * 100)}%（意味が通じていれば一字一句同じでなくて OK）
              </div>
              <DiffView ops={results[i].ops} />
              <DiffLegend />
            </>
          )}
          <div className="answer-en">
            {line.en} <SpeakIcon text={line.en} rate={rate} />
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={() => go(i)}>
              <RotateCcw size={14} /> もう一度
            </button>
            {i < lines.length - 1 ? (
              <button type="button" className="btn btn-primary" onClick={() => go(i + 1)}>
                次の文 <ChevronRight size={14} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={save} disabled={saved}>
                {saved ? '記録しました' : `このスライドの練習を記録${avg !== null ? `（平均 ${Math.round(avg * 100)}%）` : ''}`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EditMode({ engine, slide, onDataChanged }: { engine: Engine; slide: Slide; onDataChanged: () => void }) {
  const key = `slide:${slide.id}`;
  const current = engine.store.note(key);
  const [text, setText] = useState(current ?? slide.lines.map((l) => l.en).join('\n'));
  const [msg, setMsg] = useState('');
  const words = wordCount(text);
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>
        自分の実データ・実際の発表に合わせて英文を書き換えてください（1 行 = 1 文）。保存すると「読む・聞く」「日 → 英で話す」「通し練習」がこの原稿になります。
        データはこの端末のブラウザ内にだけ保存されます（バックアップは「記録・設定」から）。
      </p>
      <textarea className="input mono" rows={10} style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="muted" style={{ fontSize: '0.8rem', margin: '4px 0 8px' }}>
        {words} 語 ・ 目標 {slide.seconds} 秒 → 約 {Math.round(words / (slide.seconds / 60))} 語/分（聞きやすいのは 110〜140 語/分）
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            engine.store.setNote(key, text);
            onDataChanged();
            setMsg('保存しました');
          }}
        >
          <Pencil size={14} /> 保存
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            engine.store.setNote(key, null);
            setText(slide.lines.map((l) => l.en).join('\n'));
            onDataChanged();
            setMsg('模範原稿に戻しました');
          }}
        >
          模範原稿に戻す
        </button>
        {msg && <span className="muted">{msg}</span>}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- 通し練習
function Rehearsal({ engine, onDataChanged }: { engine: Engine; onDataChanged: () => void }) {
  const slides = PRES.slides;
  const [running, setRunning] = useState(false);
  const [cur, setCur] = useState(0);
  const [marks, setMarks] = useState<number[]>([]); // 各スライド開始時刻
  const [endAt, setEndAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [showScript, setShowScript] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [running]);

  const start = () => {
    const t = Date.now();
    setMarks([t]);
    setCur(0);
    setEndAt(null);
    setRunning(true);
    setNow(t);
  };
  const next = () => {
    const t = Date.now();
    if (cur < slides.length - 1) {
      setMarks((m) => [...m, t]);
      setCur(cur + 1);
    } else {
      setEndAt(t);
      setRunning(false);
      const total = (t - marks[0]) / 1000;
      const words = slides.reduce((a, s) => a + slideLines(engine, s).lines.reduce((b, l) => b + wordCount(l.en), 0), 0);
      engine.practice('rehearsal', 'all', -1, words, total, { perSlide: [...marks, t].map((m, i, arr) => (i > 0 ? (m - arr[i - 1]) / 1000 : 0)).slice(1) });
      onDataChanged();
    }
  };

  const target = slides.reduce((a, s) => a + s.seconds, 0);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  if (endAt !== null) {
    const times = [...marks, endAt].map((m, i, arr) => (i > 0 ? (m - arr[i - 1]) / 1000 : 0)).slice(1);
    const total = (endAt - marks[0]) / 1000;
    return (
      <div className="card">
        <h2 className="section-title">通し練習の結果: {fmt(total)}（目標 {fmt(target)}）</h2>
        <div className={`alert ${Math.abs(total - target) <= target * 0.1 ? 'alert-success' : 'alert-warn'}`}>
          {total > target * 1.1
            ? '時間オーバーです。長かったスライドの説明を 1 文減らすか、図の説明を要点だけにしましょう。'
            : total < target * 0.8
              ? 'かなり速いです。目的・結論のスライドで間を取り、ゆっくり話しましょう。'
              : 'ほぼ目標どおりです。'}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>スライド</th>
                <th>実際</th>
                <th>目標</th>
                <th>差</th>
              </tr>
            </thead>
            <tbody>
              {slides.map((s, i) => {
                const d = times[i] - s.seconds;
                return (
                  <tr key={s.id}>
                    <td>{s.n}. {s.title_ja}</td>
                    <td>{Math.round(times[i])} 秒</td>
                    <td>{s.seconds} 秒</td>
                    <td className={d > s.seconds * 0.3 ? 'text-danger' : ''}>{d > 0 ? '+' : ''}{Math.round(d)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn-primary" onClick={start} style={{ marginTop: 10 }}>
          <RotateCcw size={16} /> もう一度通す
        </button>
      </div>
    );
  }

  if (!running) {
    const past = engine.practices('rehearsal');
    return (
      <div className="card">
        <h2 className="section-title"><Timer size={18} className="title-icon" /> 本番どおりに通して話す</h2>
        <p>
          スライドの要点（箇条書き）だけを見て、声に出して最初から最後まで話します。スライドを進めるたびに時間を記録し、スライドごとの時間配分を目標と比べます。
          全 {slides.length} 枚・目標 {fmt(target)}。
        </p>
        <label className="toggle-wrap" style={{ marginBottom: 10 }}>
          <input type="checkbox" checked={showScript} onChange={(e) => setShowScript(e.target.checked)} /> 原稿も表示する（慣れるまで）
        </label>
        <button type="button" className="btn btn-primary btn-lg" onClick={start}>
          <Play size={18} /> スタート
        </button>
        {past.length > 0 && (
          <div className="muted" style={{ marginTop: 10, fontSize: '0.85rem' }}>
            過去の通し練習: {past.slice(-5).map((p) => fmt(p.seconds)).join(' → ')}
          </div>
        )}
      </div>
    );
  }

  const s = slides[cur];
  const elapsedSlide = (now - marks[cur]) / 1000;
  const elapsedTotal = (now - marks[0]) / 1000;
  const { lines } = slideLines(engine, s);
  return (
    <div className="card">
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <span className={`timer-pill ${elapsedSlide > s.seconds ? 'timer-danger' : ''}`}>このスライド {fmt(elapsedSlide)} / {fmt(s.seconds)}</span>
        <span className={`timer-pill ${elapsedTotal > target ? 'timer-danger' : ''}`}>合計 {fmt(elapsedTotal)} / {fmt(target)}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm" onClick={() => setRunning(false)}>
          <Square size={13} /> 中止
        </button>
      </div>
      <SlideMock slide={s} />
      {showScript && (
        <div className="script-box">
          {lines.map((l, i) => (
            <div key={i} className="phrase-en" style={{ marginBottom: 4 }}>{l.en}</div>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-primary btn-lg" onClick={next} style={{ marginTop: 10 }}>
        {cur < slides.length - 1 ? <>次のスライドへ <ChevronRight size={18} /></> : '終了'}
      </button>
    </div>
  );
}
