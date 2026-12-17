import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, Play, RotateCcw, Volume2, X } from 'lucide-react';
import { ITEM_BY_REF, ALL_ITEMS, DECK_LABELS, type StudyItem } from '../core/content';
import type { Engine } from '../core/engine';
import type { Grade } from '../core/memory';
import { scoreSpoken, type DictationResult } from '../core/textdiff';
import { hashString } from '../utils/tts';
import { DiffLegend, DiffView, MicButton, RateLadder, SpeakIcon, speakOnce, useRecognizer } from './speech';

export type CardMode = 'en2ja' | 'ja2en' | 'listen' | 'choice' | 'dictation';

/** 出題中のセッション（rebuild があれば「続けて学習」で同じ条件の次の問題を出す） */
export interface Session {
  items: StudyItem[];
  mode: CardMode;
  key: number;
  rebuild?: () => StudyItem[];
}

/** 「続けて学習」: 同じ条件で作り直す。出題できる項目がなければ設定画面に戻る（null）。 */
export function nextSession(s: Session): Session | null {
  const items = s.rebuild?.() ?? [];
  return items.length > 0 ? { ...s, items, key: Date.now() } : null;
}

export const MODE_LABELS: Record<CardMode, string> = {
  en2ja: '英 → 日（意味を思い出す）',
  ja2en: '日 → 英（英語で言う・書く）',
  listen: '音 → 意味（聞いて思い出す）',
  choice: '4 択（英 → 日）',
  dictation: 'ディクテーション（聞いて書く）',
};

const GRADES: { g: Grade; label: string; cls: string; hint: string }[] = [
  { g: 1, label: 'もう一度', cls: 'grade-again', hint: '思い出せなかった' },
  { g: 2, label: '難しい', cls: 'grade-hard', hint: '時間がかかった・一部だけ' },
  { g: 3, label: '正解', cls: 'grade-good', hint: '思い出せた' },
  { g: 4, label: '簡単', cls: 'grade-easy', hint: '即答できた' },
];

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function choicesFor(item: StudyItem): { options: string[]; answer: number } {
  const sameGroup = ALL_ITEMS.filter((i) => i.deck === item.deck && i.group === item.group && i.ref !== item.ref);
  const sameDeck = ALL_ITEMS.filter((i) => i.deck === item.deck && i.ref !== item.ref);
  const pool = seededShuffle(sameGroup.length >= 6 ? sameGroup : sameDeck, hashString(item.ref) + 7);
  const picked: string[] = [];
  for (const it of pool) {
    if (it.ja === item.ja || picked.includes(it.ja)) continue;
    picked.push(it.ja);
    if (picked.length === 3) break;
  }
  const options = seededShuffle([...picked, item.ja], hashString(item.ref) + 13);
  return { options, answer: options.indexOf(item.ja) };
}

function suggestedGrade(acc: number, strict: boolean): Grade {
  if (acc >= (strict ? 0.95 : 0.9)) return 3;
  if (acc >= (strict ? 0.75 : 0.6)) return 2;
  return 1;
}

interface LogEntry {
  ref: string;
  grade: Grade;
}

interface Props {
  engine: Engine;
  items: StudyItem[];
  mode: CardMode;
  onExit: () => void;
  onDataChanged: () => void;
  onRestart?: () => void;
}

export function CardSession({ engine, items, mode, onExit, onDataChanged, onRestart }: Props) {
  const settings = engine.settings();
  const [rate, setRate] = useState(settings.rate);
  const [queue, setQueue] = useState<StudyItem[]>(items);
  const [requeued, setRequeued] = useState<Set<string>>(() => new Set());
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<DictationResult | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [shownAt, setShownAt] = useState(() => Date.now());
  const [startedAt] = useState(() => Date.now());
  const rec = useRecognizer();
  const cancelRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const item = idx < queue.length ? queue[idx] : null;
  const choice = useMemo(() => (item && mode === 'choice' ? choicesFor(item) : null), [item, mode]);
  const isAudioFront = mode === 'listen' || mode === 'dictation';

  const play = (text: string) => {
    cancelRef.current?.();
    cancelRef.current = speakOnce(text, rate);
  };

  // 自動再生（音が表に出るモードは必ず、英→日は設定で）
  useEffect(() => {
    if (!item) return;
    if (isAudioFront || (mode === 'en2ja' && settings.autoplay) || (mode === 'choice' && settings.autoplay)) play(item.en);
    return () => cancelRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.ref, idx]);

  // 音声入力の結果を入力欄へ
  useEffect(() => {
    if (rec.transcript) setInput(rec.transcript);
  }, [rec.transcript]);

  const reveal = () => {
    if (!item || revealed) return;
    if (input.trim()) setResult(scoreSpoken(item.en, input));
    setRevealed(true);
    if (mode === 'ja2en' || mode === 'listen') play(item.en);
  };

  const pick = (k: number) => {
    if (!item || !choice || picked !== null) return;
    setPicked(k);
    setRevealed(true);
    const ok = k === choice.answer;
    const ms = Date.now() - shownAt;
    grade(ok ? (ms < 5000 ? 3 : 2) : 1, true);
  };

  const grade = (g: Grade, stay = false) => {
    if (!item) return;
    engine.review(item.ref, mode, g, Date.now() - shownAt);
    onDataChanged();
    setLog((l) => [...l, { ref: item.ref, grade: g }]);
    if (g === 1 && !requeued.has(item.ref)) {
      setQueue((q) => [...q, item]);
      setRequeued((s) => new Set(s).add(item.ref));
    }
    if (!stay) next();
  };

  const next = () => {
    cancelRef.current?.();
    rec.reset();
    setIdx((i) => i + 1);
    setRevealed(false);
    setInput('');
    setResult(null);
    setPicked(null);
    setShownAt(Date.now());
    window.setTimeout(() => inputRef.current?.focus(), 30);
  };

  // キーボード操作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (!item) return;
      if (mode === 'choice') {
        if (picked === null && ['1', '2', '3', '4'].includes(e.key)) pick(Number(e.key) - 1);
        else if (picked !== null && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          next();
        }
        return;
      }
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        reveal();
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        grade(Number(e.key) as Grade);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ------------------------------------------------------------------ 終了画面
  if (!item) {
    const n = log.length;
    const counts = [1, 2, 3, 4].map((g) => log.filter((l) => l.grade === g).length);
    const firstTry = new Map<string, Grade>();
    for (const l of log) if (!firstTry.has(l.ref)) firstTry.set(l.ref, l.grade);
    const ok = [...firstTry.values()].filter((g) => g > 1).length;
    const mins = (Date.now() - startedAt) / 60000;
    const missed = [...firstTry.entries()].filter(([, g]) => g === 1).map(([r]) => ITEM_BY_REF[r]).filter(Boolean);
    return (
      <div className="card">
        <h2 className="section-title">おつかれさまでした</h2>
        <div className="grid grid-kpi" style={{ marginBottom: 12 }}>
          <div className="kpi-card">
            <div className="kpi-label">項目数</div>
            <div className="kpi-value">{firstTry.size}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">1 回目で正解</div>
            <div className="kpi-value">{firstTry.size ? Math.round((ok / firstTry.size) * 100) : 0}%</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">所要時間</div>
            <div className="kpi-value">{mins.toFixed(1)} 分</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">評価の内訳</div>
            <div className="kpi-sub">もう一度 {counts[0]} / 難しい {counts[1]} / 正解 {counts[2]} / 簡単 {counts[3]}（計 {n} 回）</div>
          </div>
        </div>
        {missed.length > 0 && (
          <>
            <div className="muted" style={{ marginBottom: 6 }}>思い出せなかった項目（次回以降も優先して出題されます）</div>
            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <tbody>
                  {missed.map((it) => (
                    <tr key={it.ref}>
                      <td style={{ width: 36 }}>
                        <SpeakIcon text={it.en} rate={rate} />
                      </td>
                      <td style={{ fontWeight: 600 }}>{it.cue ?? it.en}</td>
                      <td>{it.ja}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {onRestart && (
            <button type="button" className="btn btn-primary" onClick={onRestart}>
              <RotateCcw size={16} /> 続けて学習
            </button>
          )}
          <button type="button" className="btn" onClick={onExit}>
            メニューに戻る
          </button>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ 出題画面
  const card = engine.card(item.ref);
  const isNew = !card;
  const sugg = result ? suggestedGrade(result.acc, mode === 'dictation') : null;
  const frontText = mode === 'ja2en' ? item.cue ?? item.ja : item.en;
  const longText = item.en.length > 40;

  return (
    <div className="card study-card">
      <div className="study-head">
        <strong>
          {Math.min(idx + 1, queue.length)} / {queue.length}
        </strong>
        <span className="pill pill-gray">{DECK_LABELS[item.deck]}</span>
        <span className={`pill ${isNew ? 'pill-blue' : 'pill-amber'}`}>{isNew ? '新出' : '復習'}</span>
        <span className="muted" style={{ fontSize: '0.8rem' }}>{MODE_LABELS[mode]}</span>
        <span style={{ flex: 1 }} />
        <RateLadder rate={rate} onChange={setRate} />
        <button type="button" className="btn btn-sm" onClick={onExit} aria-label="中断">
          <X size={14} /> 中断
        </button>
      </div>
      <div className="prog-track" style={{ height: 6, margin: '8px 0 16px' }}>
        <div className="prog-fill" style={{ width: `${(idx / Math.max(queue.length, 1)) * 100}%` }} />
      </div>

      {/* 表面 */}
      <div className="study-front">
        {isAudioFront ? (
          <button type="button" className="btn btn-primary btn-lg" onClick={() => play(item.en)}>
            <Volume2 size={20} /> もう一度聞く
          </button>
        ) : (
          <div className={longText || mode === 'ja2en' ? 'front-text' : 'big-word'}>{frontText}</div>
        )}
        {!isAudioFront && mode !== 'ja2en' && (
          <div style={{ marginTop: 6 }}>
            {item.sub && <span className="pill pill-gray" style={{ marginRight: 6 }}>{item.sub}</span>}
            <button type="button" className="btn btn-sm" onClick={() => play(item.en)}>
              <Volume2 size={14} /> 発音
            </button>
          </div>
        )}
        {mode === 'ja2en' && item.deck === 'reading' && <div className="muted">この表記を英語で読んでみましょう</div>}
      </div>

      {/* 4 択 */}
      {mode === 'choice' && choice && (
        <div className="choice-list">
          {choice.options.map((opt, k) => {
            const state = picked === null ? '' : k === choice.answer ? 'choice-correct' : k === picked ? 'choice-wrong' : 'choice-dim';
            return (
              <button key={k} type="button" className={`choice-btn ${state}`} onClick={() => pick(k)} disabled={picked !== null}>
                <span className="choice-key">{k + 1}</span>
                <span>{opt}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* 入力（日→英・ディクテーション） */}
      {(mode === 'ja2en' || mode === 'dictation') && !revealed && (
        <div style={{ marginTop: 12 }}>
          <textarea
            ref={inputRef}
            className="input"
            rows={mode === 'dictation' || item.en.length > 30 ? 3 : 1}
            style={{ width: '100%', fontSize: '1rem' }}
            placeholder={
              mode === 'dictation'
                ? '聞こえたとおりに英語を書く（Enter で採点）'
                : '英語で書く or 🎤 で話す（任意。頭の中で言うだけでも OK。Enter で答え合わせ）'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                reveal();
              }
            }}
            autoFocus
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
            {mode === 'ja2en' && <MicButton rec={rec} label="英語で話す" />}
            {rec.error && <span className="text-danger">{rec.error}</span>}
          </div>
        </div>
      )}

      {!revealed && mode !== 'choice' && (
        <div style={{ marginTop: 14 }}>
          <button type="button" className="btn btn-primary" onClick={reveal}>
            {mode === 'dictation' ? <Check size={16} /> : <Eye size={16} />} {mode === 'dictation' ? '採点する' : '答えを見る'}
            <span className="kbd">Space</span>
          </button>
        </div>
      )}

      {/* 裏面 */}
      {revealed && (
        <div className="study-back">
          {result && (
            <div style={{ marginBottom: 10 }}>
              <div className={`alert ${result.acc >= 0.9 ? 'alert-success' : result.acc >= 0.6 ? 'alert-warn' : 'alert-error'}`}>
                一致率 {Math.round(result.acc * 100)}%（{result.nCorrect} / {result.nRef} 語）
              </div>
              <DiffView ops={result.ops} />
              <DiffLegend />
            </div>
          )}
          <div className="answer-en">
            <span>{item.en}</span> <SpeakIcon text={item.en} rate={rate} />
          </div>
          <div className="answer-ja">{item.ja}</div>
          {item.note && <div className="answer-note">{item.note}</div>}
          {item.example && (
            <div className="answer-example">
              <div>
                {item.example} <SpeakIcon text={item.example} rate={rate} title="例文を読み上げ" />
              </div>
              {item.exampleJa && <div className="muted">{item.exampleJa}</div>}
            </div>
          )}

          {mode === 'choice' ? (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-primary" onClick={next} autoFocus>
                <Play size={16} /> 次へ <span className="kbd">Enter</span>
              </button>
            </div>
          ) : (
            <div className="grade-row">
              {GRADES.map((gr) => (
                <button
                  key={gr.g}
                  type="button"
                  className={`btn grade-btn ${gr.cls} ${sugg === gr.g ? 'grade-suggest' : ''}`}
                  onClick={() => grade(gr.g)}
                  title={gr.hint}
                >
                  <span>{gr.label}</span>
                  <span className="kbd">{gr.g}</span>
                </button>
              ))}
            </div>
          )}
          {sugg !== null && mode !== 'choice' && <div className="muted" style={{ fontSize: '0.8rem' }}>枠付きのボタンが一致率からのおすすめ評価です。</div>}
        </div>
      )}
    </div>
  );
}
