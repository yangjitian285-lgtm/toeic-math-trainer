import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Timer, XCircle } from 'lucide-react';
import { CAUSE_LABELS, ITEM_TYPES, PACE_LIMIT_S, type CauseKey, type ItemTypeKey } from '../math/config';
import { Engine, type AttemptFeedback, type UnitData } from '../math/engine';
import { predictWithUncertainty } from '../math/scoring';
import { hashString, segmentsFromScript, type TtsSegment } from '../utils/tts';
import { TtsPlayer } from './TtsPlayer';

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

const REQUEUE_TYPES = new Set<ItemTypeKey>(['vocab', 'part1', 'part2', 'part5']);
const PACE_HINT: Partial<Record<ItemTypeKey, string>> = {
  part5: '目標ペース: 1問 20秒以内',
  part6: '目標ペース: 1問 30秒以内',
  part7: '目標ペース: 1問 1分以内',
  part3: '設問を先読みしてから音声を再生しよう',
  part4: '設問を先読みしてから音声を再生しよう',
  part1: '人物の動作・物の状態を表す動詞に集中',
  part2: '冒頭の疑問詞を絶対に聞き逃さない',
};

export interface DrillSessionState {
  mode: string;
  units: string[];
  idx: number;
  seed: number;
  sid: string;
  diagMax: number | null;
  startedAt: number;
  requeued: Set<string>;
  results: { type: ItemTypeKey; correct: boolean; rt: number; timeout?: boolean }[];
  /** 本番ペース: 1 問ごとの制限時間を表示し、単問は時間切れで不正解扱い */
  pace: boolean;
  /** ミニ模試: セクション（L / R） */
  mock: 'L' | 'R' | null;
  /** 全体の制限時間（ミリ秒の締切時刻）。超えたら残りは未回答で終了 */
  deadline: number | null;
  timeUp: boolean;
}

export interface SessionOptions {
  pace?: boolean;
  mock?: 'L' | 'R';
  limitSec?: number | null;
}

export function createDrillSession(
  mode: string,
  units: string[],
  diagMax: number | null = null,
  opts: SessionOptions = {}
): DrillSessionState {
  const now = Date.now();
  return {
    mode,
    units: [...units],
    idx: 0,
    seed: Math.floor(now / 1000) % 100000,
    sid: Math.random().toString(36).slice(2, 10),
    diagMax,
    startedAt: now,
    requeued: new Set(),
    results: [],
    pace: opts.pace ?? false,
    mock: opts.mock ?? null,
    deadline: opts.limitSec ? now + opts.limitSec * 1000 : null,
    timeUp: false,
  };
}

function fmtClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const CAUSES_FOR: Record<string, CauseKey[]> = {
  listening: ['sound', 'memory', 'vocab', 'misread', 'twochoice', 'speed', 'careless'],
  reading: ['vocab', 'grammar', 'speed', 'misread', 'twochoice', 'careless'],
  vocab: ['vocab', 'careless'],
};

function CauseChips({ engine, itemId, kind, onTagged }: { engine: Engine; itemId: string; kind: string; onTagged: () => void }) {
  const [sel, setSel] = useState<CauseKey | null>(() => engine.tagFor(itemId));
  return (
    <div className="cause-row">
      <span className="muted" style={{ fontSize: '0.78rem' }}>なぜ間違えた？</span>
      {(CAUSES_FOR[kind] ?? CAUSES_FOR.reading).map((c) => (
        <button
          key={c}
          type="button"
          className={`chip ${sel === c ? 'chip-on' : ''}`}
          onClick={() => {
            engine.tagCause(itemId, c);
            setSel(c);
            onTagged();
          }}
        >
          {CAUSE_LABELS[c]}
        </button>
      ))}
    </div>
  );
}

interface AnsweredState {
  choices: (number | null)[];
  correct: boolean[];
  guessed: boolean[];
  rt: number;
  info: (AttemptFeedback | null)[];
}

function fmtPct(p: number | null | undefined): string {
  return p === null || p === undefined ? '—' : `${Math.round(p * 100)}%`;
}

function intervalText(info: AttemptFeedback | null): string {
  const card = info?.card;
  if (!card) return '';
  const days = card.due - Date.now() / 86400000;
  const when = days < 1 ? `${Math.max(1, Math.round(days * 24))}時間後` : `${Math.round(days)}日後`;
  return `次回復習: ${when}（安定度 S=${card.stability.toFixed(1)}日, 難しさ D=${card.difficulty.toFixed(1)}）`;
}

function modelText(info: AttemptFeedback | null): string {
  if (!info) return '';
  const bits: string[] = [];
  if (info.p_pred !== undefined) bits.push(`IRT 予測正答率 ${fmtPct(info.p_pred)}`);
  if (info.r_pred !== undefined) bits.push(`FSRS 予測想起率 ${fmtPct(info.r_pred)}`);
  return bits.join(' / ');
}

interface Props {
  engine: Engine;
  session: DrillSessionState;
  onUpdateSession: (next: DrillSessionState | null) => void;
  onDataChanged: () => void;
}

export function DrillRunner({ engine, session, onUpdateSession, onDataChanged }: Props) {
  const [answered, setAnswered] = useState<AnsweredState | null>(null);
  const [shownAt, setShownAt] = useState<number>(() => Date.now());
  const [singleGuessed, setSingleGuessed] = useState(false);
  const [setChoices, setSetChoices] = useState<(number | null)[]>([]);
  const [setGuessed, setSetGuessed] = useState<boolean[]>([]);

  const done = session.idx >= session.units.length || session.timeUp;
  const currentUnitId = done ? null : session.units[session.idx];
  const [now, setNow] = useState(() => Date.now());
  const timeoutFired = useRef<string | null>(null);

  const data: UnitData | null = useMemo(() => {
    if (!currentUnitId) return null;
    return engine.unit(currentUnitId, session.seed + session.idx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUnitId, session.idx, session.seed]);

  useEffect(() => {
    setAnswered(null);
    setShownAt(Date.now());
    setSingleGuessed(false);
    if (data) {
      setSetChoices(data.questions.map(() => null));
      setSetGuessed(data.questions.map(() => false));
    }
  }, [currentUnitId, session.idx, data]);

  const handleSingleChoice = useCallback(
    (choice: number | null) => {
      if (!data || answered) return;
      const q = data.questions[0];
      const rt = (Date.now() - shownAt) / 1000;
      const correct = choice !== null && choice === q.answer;
      const guessed = singleGuessed || choice === null;
      const fb = engine.recordAttempt(q.id, correct, guessed, rt * 1000, choice, session.sid);
      onDataChanged();

      const nextUnits = [...session.units];
      const nextRequeued = new Set(session.requeued);
      const u = session.units[session.idx];
      if ((!correct || guessed) && REQUEUE_TYPES.has(data.type) && !nextRequeued.has(u) && session.diagMax === null && !session.mock) {
        nextRequeued.add(u);
        nextUnits.splice(Math.min(session.idx + 4, nextUnits.length), 0, u);
      }

      setAnswered({
        choices: [choice],
        correct: [correct],
        guessed: [guessed],
        rt,
        info: [fb],
      });
      onUpdateSession({
        ...session,
        units: nextUnits,
        requeued: nextRequeued,
        results: [...session.results, { type: data.type, correct: correct && !guessed, rt, timeout: choice === null }],
      });
    },
    [answered, data, engine, onDataChanged, onUpdateSession, session, shownAt, singleGuessed]
  );

  const handleSetSubmit = () => {
    if (!data || answered) return;
    const rt = (Date.now() - shownAt) / 1000;
    const per = rt / data.questions.length;
    const choices: (number | null)[] = [];
    const corrects: boolean[] = [];
    const guessedArr: boolean[] = [];
    const infos: (AttemptFeedback | null)[] = [];
    const newRes = [...session.results];

    data.questions.forEach((q, j) => {
      const ch = setChoices[j];
      const g = setGuessed[j] ?? false;
      const ok = ch !== null && ch === q.answer;
      const fb = engine.recordAttempt(q.id, ok, g || ch === null, per * 1000, ch, session.sid);
      choices.push(ch);
      corrects.push(ok);
      guessedArr.push(g);
      infos.push(fb);
      newRes.push({ type: data.type, correct: ok && !g, rt: per });
    });

    onDataChanged();
    setAnswered({ choices, correct: corrects, guessed: guessedArr, rt, info: infos });
    onUpdateSession({ ...session, results: newRes });
  };

  const handleNext = useCallback(() => {
    const nextIdx = session.idx + 1;
    const nextUnits = [...session.units];
    if (session.diagMax !== null && nextIdx >= nextUnits.length && nextUnits.length < session.diagMax) {
      const nxt = engine.nextDiagUnit(new Set(nextUnits), session.seed + nextIdx);
      if (nxt) nextUnits.push(nxt);
    }
    onUpdateSession({ ...session, idx: nextIdx, units: nextUnits });
  }, [engine, onUpdateSession, session]);

  // Keyboard shortcuts: 1-4 for single choices, Enter for next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (done || !data) return;
      if (answered) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleNext();
        }
        return;
      }
      if (!ITEM_TYPES[data.type].is_set) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < data.questions[0].choices.length) {
          e.preventDefault();
          handleSingleChoice(idx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answered, data, done, handleNext, handleSingleChoice]);

  // ---- 本番ペース / 制限時間
  const singleLimit: number | null =
    data && session.pace && !ITEM_TYPES[data.type].is_set
      ? data.type === 'vocab'
        ? engine.S.vocab_time_limit
        : PACE_LIMIT_S[data.type] ?? null
      : null;
  const setLimit: number | null =
    data && (session.pace || session.mock) && ITEM_TYPES[data.type].is_set && PACE_LIMIT_S[data.type]
      ? (PACE_LIMIT_S[data.type] as number) * data.questions.length
      : null;
  const ticking = !done && (singleLimit !== null || setLimit !== null || session.deadline !== null);

  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [ticking]);

  useEffect(() => {
    if (!data || answered || singleLimit === null) return;
    const key = `${session.idx}:${data.unit}`;
    if ((now - shownAt) / 1000 >= singleLimit && timeoutFired.current !== key) {
      timeoutFired.current = key;
      handleSingleChoice(null);
    }
  }, [answered, data, handleSingleChoice, now, session.idx, shownAt, singleLimit]);

  useEffect(() => {
    if (session.deadline !== null && !session.timeUp && now >= session.deadline && !done) {
      onUpdateSession({ ...session, timeUp: true });
    }
  }, [done, now, onUpdateSession, session]);

  // Audio segments
  const audioSegments = useMemo<TtsSegment[]>(() => {
    if (!data) return [];
    if (data.type === 'part1') {
      return data.questions[0].choices.map((s, i) => ({ text: `${LETTERS[i]}. ${s}`, voice: 'N', pause: 700 }));
    }
    if (data.type === 'part2') {
      return [
        { text: data.audio_question ?? '', voice: 'W', pause: 900 },
        ...data.questions[0].choices.map((s, i) => ({ text: `${LETTERS[i]}. ${s}`, voice: 'M', pause: 700 })),
      ];
    }
    if (data.script) return segmentsFromScript(data.script);
    return [];
  }, [data]);

  if (done) {
    const n = session.results.length;
    const ok = session.results.filter((r) => r.correct).length;
    const avgRt = n > 0 ? session.results.reduce((a, r) => a + r.rt, 0) / n : 0;
    const elapsedMin = (Date.now() - session.startedAt) / 60000;
    const [diagMean, diagSd] =
      session.diagMax !== null
        ? predictWithUncertainty(...engine.thetaEff(Date.now() / 86400000))
        : [0, 0];

    // ミニ模試: 未回答（時間切れ）の問題数と換算スコア
    const plannedQ = session.units.reduce((a, u) => a + engine.unitItems(u).length, 0);
    const unanswered = session.timeUp ? Math.max(plannedQ - n, 0) : 0;
    const byType: Record<string, { n: number; ok: number; rt: number }> = {};
    for (const r of session.results) {
      const b = (byType[r.type] ??= { n: 0, ok: 0, rt: 0 });
      b.n += 1;
      b.ok += r.correct ? 1 : 0;
      b.rt += r.rt;
    }
    const mockTotal = n + unanswered;
    const mockScaled = session.mock ? Engine.mockScaled(session.mock, ok, mockTotal) : null;
    const timeouts = session.results.filter((r) => r.timeout).length;

    return (
      <div className="card">
        <h2 style={{ marginTop: 0 }}>{session.mock ? `ミニ模試（${session.mock === 'L' ? 'リスニング' : 'リーディング'}）結果` : 'セッション完了 🎉'}</h2>
        {session.timeUp && (
          <div className="alert alert-warn">
            ⏰ 時間切れ。未回答 {unanswered} 問は不正解として集計しました。本番では残り時間 1 分で<strong>未回答をすべて同じ記号で塗る</strong>こと（誤答の減点はありません）。
          </div>
        )}
        <div className="grid grid-3" style={{ marginBottom: 16 }}>
          <div className="kpi-card">
            <div className="kpi-label">正答率</div>
            <div className="kpi-value">
              {ok}/{n} {n > 0 && <span style={{ fontSize: '1rem' }}>({Math.round((100 * ok) / n)}%)</span>}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">平均解答時間</div>
            <div className="kpi-value">{n > 0 ? `${avgRt.toFixed(1)} 秒` : '—'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">所要時間</div>
            <div className="kpi-value">{elapsedMin.toFixed(1)} 分</div>
          </div>
        </div>
        {session.mock && mockScaled !== null && (
          <div className="alert alert-info">
            正答 {ok} / {mockTotal} 問（{Math.round((100 * ok) / Math.max(mockTotal, 1))}%）→ {session.mock === 'L' ? 'L' : 'R'} 換算 <strong>約 {Math.round(mockScaled / 5) * 5} 点</strong>
            （素点率を換算表に当てはめた参考値。アプリ内の問題は難易度が公式と等化されていないため、公式問題集での計測と併用してください）
          </div>
        )}
        {(session.pace || session.mock) && n > 0 && (
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="data-table">
              <thead>
                <tr><th>種類</th><th>正答</th><th>平均秒/問</th><th>本番ペース</th></tr>
              </thead>
              <tbody>
                {Object.entries(byType).map(([t, b]) => {
                  const lim = t === 'vocab' ? engine.S.vocab_time_limit : PACE_LIMIT_S[t as ItemTypeKey];
                  const avg = b.rt / b.n;
                  return (
                    <tr key={t}>
                      <td>{ITEM_TYPES[t as ItemTypeKey].label}</td>
                      <td>{b.ok}/{b.n}</td>
                      <td>{avg.toFixed(1)}</td>
                      <td>{lim ? (avg <= lim ? `✅ ${lim} 秒以内` : `⚠️ 目標 ${lim} 秒を超過`) : '音声に合わせて解答'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {timeouts > 0 && <div className="muted" style={{ marginTop: 6 }}>時間切れ: {timeouts} 問（不正解として記録し、復習に回しました）</div>}
          </div>
        )}
        {session.diagMax !== null && (
          <div className="alert alert-info">
            診断後の推定スコア（練習データベース）: <strong>{Math.round(diagMean)} ± {Math.round(1.96 * diagSd)} 点</strong>（95%区間）
          </div>
        )}
        <button type="button" className="btn btn-primary" onClick={() => onUpdateSession(null)}>
          メニューに戻る
        </button>
      </div>
    );
  }

  if (!data) return null;

  const total = session.diagMax ?? session.units.length;
  const pct = Math.min(100, ((session.idx + (answered ? 1 : 0)) / Math.max(total, 1)) * 100);
  const q0 = data.questions[0];
  const isSet = ITEM_TYPES[data.type].is_set;
  const listening = data.type === 'part1' || data.type === 'part2' || data.type === 'part3' || data.type === 'part4';
  const audioSeed = hashString(data.unit);

  return (
    <div className="card">
      {/* Progress Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 4 }}>
            <span style={{ fontWeight: 700 }}>{session.idx + 1} / {total}</span>
            <span className="muted">
              {ITEM_TYPES[data.type].label} ・ Lv.{data.level} ・ {data.category} ・{' '}
              {q0.is_new ? '🆕 新規' : `🔁 復習 (想起確率 ${fmtPct(q0.r_now)})`}
            </span>
          </div>
          <div className="prog-track">
            <div className="prog-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
        {session.deadline !== null && (
          <span className={`timer-pill ${session.deadline - now < 60000 ? 'timer-danger' : ''}`}>
            <Timer size={14} /> 残り {fmtClock((session.deadline - now) / 1000)}
          </span>
        )}
        <button type="button" className="btn btn-sm" onClick={() => onUpdateSession(null)}>
          中断
        </button>
      </div>
      {singleLimit !== null && !answered && (
        <div className="countdown">
          <div
            className={`countdown-fill ${(now - shownAt) / 1000 > singleLimit * 0.75 ? 'late' : ''}`}
            style={{ width: `${Math.max(0, 100 - ((now - shownAt) / 10 / singleLimit))}%` }}
          />
          <span className="countdown-label">{fmtClock(singleLimit - (now - shownAt) / 1000)}</span>
        </div>
      )}
      {setLimit !== null && !answered && (
        <div className={`muted ${(now - shownAt) / 1000 > setLimit ? 'text-danger' : ''}`} style={{ marginBottom: 8 }}>
          <Timer size={13} /> 経過 {fmtClock((now - shownAt) / 1000)} ／ 目安 {fmtClock(setLimit)}（{PACE_LIMIT_S[data.type]} 秒 × {data.questions.length} 問）
        </div>
      )}

      {/* Single Question View */}
      {!isSet && (
        <div>
          {data.type === 'vocab' && (
            <div style={{ margin: '10px 0 12px' }}>
              <div className="big-word">{q0.prompt}</div>
              <span className="pill pill-gray" style={{ marginTop: 4 }}>{q0.pos}</span>
              {!session.pace && !answered && (
                <div className="muted" style={{ marginTop: 6 }}>1 秒で意味が浮かばなければ「勘」にチェック（瞬発力が本番の処理速度を決めます）</div>
              )}
            </div>
          )}
          {data.type === 'part1' && (
            <>
              <div className="scene-box">
                <div style={{ fontWeight: 700, marginBottom: 4 }}>📷 写真の場面</div>
                <div>{data.scene}</div>
              </div>
              <TtsPlayer segments={audioSegments} rate={engine.S.tts_rate} seed={audioSeed} />
            </>
          )}
          {data.type === 'part2' && (
            <>
              <div className="muted">質問と3つの応答が読み上げられます（文字は解答後に表示）</div>
              <TtsPlayer segments={audioSegments} rate={engine.S.tts_rate} seed={audioSeed} />
            </>
          )}
          {data.type === 'part5' && (
            <h3 style={{ margin: '10px 0', lineHeight: 1.55 }}>{q0.prompt}</h3>
          )}
          {PACE_HINT[data.type] && <div className="muted" style={{ marginBottom: 10 }}>{PACE_HINT[data.type]}</div>}

          {!answered ? (
            <div>
              <label className="toggle-wrap" style={{ marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={singleGuessed}
                  onChange={(e) => setSingleGuessed(e.target.checked)}
                />
                勘で答えた（自信なし — 正解しても Again 扱い）
              </label>
              <div>
                {q0.choices.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    className="choice-btn"
                    onClick={() => handleSingleChoice(i)}
                  >
                    <span className="choice-key">({LETTERS[i]})</span>
                    <span>{data.type === 'part1' || data.type === 'part2' ? '' : c}</span>
                  </button>
                ))}
              </div>
              <div className="muted">ショートカット: キーボードの 1〜{q0.choices.length} で解答できます</div>
            </div>
          ) : (
            <div>
              <div className={`alert ${answered.correct[0] && !answered.guessed[0] ? 'alert-success' : 'alert-error'}`}>
                <strong>
                  {answered.correct[0] ? '正解' : '不正解'}
                  {answered.guessed[0] ? '（勘）' : ''}
                </strong>{' '}
                ・ 解答時間 {answered.rt.toFixed(1)} 秒
              </div>
              <div style={{ margin: '10px 0' }}>
                {q0.choices.map((c, i) => {
                  const isAns = i === q0.answer;
                  const isMine = i === answered.choices[0];
                  return (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: isAns ? 'var(--good-soft)' : isMine ? 'var(--danger-soft)' : 'transparent',
                        marginBottom: 4,
                        fontWeight: isAns ? 700 : 400,
                      }}
                    >
                      {isAns ? <CheckCircle2 size={16} color="var(--good)" /> : isMine ? <XCircle size={16} color="var(--danger)" /> : <span style={{ width: 16 }} />}
                      <span>({LETTERS[i]}) {c}</span>
                    </div>
                  );
                })}
              </div>
              {data.type === 'vocab' && (
                <div style={{ margin: '10px 0' }}>
                  <div><strong>{q0.prompt}</strong> = {q0.meaning}</div>
                  {q0.example && <div className="passage" style={{ marginTop: 6 }}>{q0.example}</div>}
                  <TtsPlayer
                    segments={[
                      { text: q0.prompt, voice: 'W', pause: 600 },
                      ...(q0.example ? [{ text: q0.example, voice: 'W' }] : []),
                    ]}
                    rate={engine.S.tts_rate}
                    label="発音・例文を聞く"
                    compact
                  />
                </div>
              )}
              {data.type === 'part2' && <div style={{ margin: '8px 0' }}><strong>Q:</strong> {data.audio_question}</div>}
              {(data.type === 'part1' || data.type === 'part2') && (
                <TtsPlayer segments={audioSegments} rate={engine.S.tts_rate} seed={audioSeed} label="もう一度聞く" compact />
              )}
              {q0.explanation && <div className="alert alert-info">{q0.explanation}</div>}
              {(!answered.correct[0] || answered.guessed[0]) && (
                <CauseChips
                  engine={engine}
                  itemId={q0.id}
                  kind={data.type === 'vocab' ? 'vocab' : listening ? 'listening' : 'reading'}
                  onTagged={onDataChanged}
                />
              )}
              {PACE_LIMIT_S[data.type] && data.type !== 'vocab' && (
                <div className="muted">
                  解答 {answered.rt.toFixed(1)} 秒 ／ 本番ペース {PACE_LIMIT_S[data.type]} 秒
                  {answered.rt > (PACE_LIMIT_S[data.type] as number) ? ' → 遅い：根拠を見つけたら即決する練習を' : ' → OK'}
                </div>
              )}
              <div className="muted" style={{ marginTop: 6 }}>
                {[modelText(answered.info[0]), intervalText(answered.info[0])].filter(Boolean).join(' ・ ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Set Question View (Part 3 / 4 / 6 / 7) */}
      {isSet && (
        <div>
          {listening && (
            <>
              <div className="muted">設問を先に読んでから音声を再生しましょう（スクリプトは解答後に表示）</div>
              <TtsPlayer segments={audioSegments} rate={engine.S.tts_rate} seed={audioSeed} />
            </>
          )}
          {data.graphic && (
            <div style={{ margin: '10px 0' }}>
              {data.graphic.title && <div style={{ fontWeight: 700, marginBottom: 6 }}>{data.graphic.title}</div>}
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>{data.graphic.header.map((h, i) => <th key={i}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {data.graphic.rows.map((r, ri) => (
                      <tr key={ri}>{r.map((cell, ci) => <td key={ci}>{cell}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {data.type === 'part6' && (
            <div style={{ margin: '10px 0' }}>
              {data.title && <div style={{ fontWeight: 700, marginBottom: 4 }}>{data.title}</div>}
              <div className="passage">{data.passage}</div>
            </div>
          )}
          {data.type === 'part7' &&
            data.passages?.map((p, idx) => (
              <div key={idx} style={{ margin: '10px 0' }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{p.title}</div>
                <div className="passage">{p.text}</div>
              </div>
            ))}
          {PACE_HINT[data.type] && <div className="muted" style={{ marginBottom: 10 }}>{PACE_HINT[data.type]}</div>}

          {!answered ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {data.questions.map((q, j) => (
                <div key={q.id} style={{ padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface-2)' }}>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>Q{j + 1}. {q.prompt}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {q.choices.map((c, ci) => (
                      <label key={ci} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: '0.92rem' }}>
                        <input
                          type="radio"
                          name={`set_${session.sid}_${j}`}
                          checked={setChoices[j] === ci}
                          onChange={() => setSetChoices((prev) => prev.map((v, idx) => (idx === j ? ci : v)))}
                          style={{ marginTop: 4 }}
                        />
                        <span>({LETTERS[ci]}) {c}</span>
                      </label>
                    ))}
                  </div>
                  <label className="toggle-wrap" style={{ marginTop: 8, fontSize: '0.8rem' }}>
                    <input
                      type="checkbox"
                      checked={setGuessed[j] ?? false}
                      onChange={(e) => setSetGuessed((prev) => prev.map((v, idx) => (idx === j ? e.target.checked : v)))}
                    />
                    勘で答えた
                  </label>
                </div>
              ))}
              <div>
                <button type="button" className="btn btn-primary" onClick={handleSetSubmit}>
                  解答する
                </button>
              </div>
            </div>
          ) : (
            <div>
              {(() => {
                const nOk = answered.correct.filter((ok, j) => ok && !answered.guessed[j]).length;
                return (
                  <div className={`alert ${nOk === data.questions.length ? 'alert-success' : 'alert-warn'}`}>
                    <strong>{nOk} / {data.questions.length} 問正解</strong> ・ 所要時間 {Math.round(answered.rt)} 秒
                    （1問あたり {Math.round(answered.rt / data.questions.length)} 秒）
                  </div>
                );
              })()}
              {data.questions.map((q, j) => {
                const ch = answered.choices[j];
                const ok = answered.correct[j];
                return (
                  <div key={q.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontWeight: 700 }}>
                      Q{j + 1}. {q.prompt} {ok ? '✅' : '❌'}
                    </div>
                    <div style={{ fontSize: '0.9rem', marginTop: 4 }}>
                      正解: ({LETTERS[q.answer]}) {q.choices[q.answer]}
                      {!ok && (
                        <span style={{ color: 'var(--danger)', marginLeft: 8 }}>
                          ／ あなた: {ch === null ? '未回答' : `(${LETTERS[ch]}) ${q.choices[ch]}`}
                        </span>
                      )}
                    </div>
                    {q.explanation && <div className="alert alert-info" style={{ marginTop: 6 }}>{q.explanation}</div>}
                    {(!ok || answered.guessed[j]) && (
                      <CauseChips engine={engine} itemId={q.id} kind={listening ? 'listening' : 'reading'} onTagged={onDataChanged} />
                    )}
                    <div className="muted">
                      {[modelText(answered.info[j]), intervalText(answered.info[j])].filter(Boolean).join(' ・ ')}
                    </div>
                  </div>
                );
              })}
              {listening && data.script && (
                <details open style={{ marginTop: 12 }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: '0.9rem' }}>
                    スクリプト（音読・シャドーイング用）
                  </summary>
                  <div className="passage" style={{ marginTop: 8 }}>
                    {data.script.map((line, idx) => {
                      const names: Record<string, string> = { M: '男性', M2: '男性2', W: '女性', W2: '女性2', N: '' };
                      const who = names[line.speaker] ?? line.speaker;
                      return (
                        <div key={idx} style={{ marginBottom: 4 }}>
                          {who ? <strong>{who}: </strong> : null}
                          {line.text}
                        </div>
                      );
                    })}
                  </div>
                  <TtsPlayer segments={audioSegments} rate={engine.S.tts_rate} seed={audioSeed} label="もう一度聞く" compact />
                </details>
              )}
            </div>
          )}
        </div>
      )}

      {/* Next Button */}
      {answered && (
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          {session.diagMax !== null ? (
            (() => {
              const [m, sd] = predictWithUncertainty(...engine.thetaEff(Date.now() / 86400000));
              return <span className="muted">現在の推定スコア: <strong>{Math.round(m)} ± {Math.round(1.96 * sd)} 点</strong>（95%区間）</span>;
            })()
          ) : (
            <span />
          )}
          <button type="button" className="btn btn-primary" onClick={handleNext}>
            次へ (Enter) <ArrowRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
