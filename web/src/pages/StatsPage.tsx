import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Volume2 } from 'lucide-react';
import { HorizontalBarChart, StackedBarChart, TrendChart } from '../components/Charts';
import { speakOnce, useEnglishVoices } from '../components/speech';
import { DECK_LABELS, STAGES, type DeckKey, type StageKey } from '../core/content';
import { addDays, todayStr, TIME_GROUPS, type Engine } from '../core/engine';
import { PRACTICE_LABELS, type PracticeKind } from '../core/store';
import { autoVoice, lastSpeechReport, setPreferredVoice, ttsSupported } from '../utils/tts';

interface Props {
  engine: Engine;
  version: number;
  onDataChanged: () => void;
}

const DECKS: DeckKey[] = ['vocab', 'grammar', 'sentence', 'phrase', 'reading', 'qa'];

export function StatsPage({ engine, onDataChanged }: Props) {
  const s = engine.settings();
  const [msg, setMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const byDay = engine.minutesByDay();
  const today = todayStr();
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => {
    const rec = byDay.get(d);
    const values: Record<string, number> = {};
    let total = 0;
    for (const g of TIME_GROUPS) {
      values[g] = rec ? Math.round(rec[g] * 10) / 10 : 0;
      total += values[g];
    }
    return { date: d, values, total };
  });
  const ret = engine.measuredRetention();

  const exportJSON = () => {
    const blob = new Blob([engine.store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `research-english-backup-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // すぐに破棄すると Safari / Firefox でダウンロードが失敗することがある
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    setMsg('バックアップを書き出しました');
  };
  const importJSON = async (f: File) => {
    try {
      engine.store.importJSON(await f.text());
      engine.rebuild();
      onDataChanged();
      setMsg('バックアップを読み込みました');
    } catch (e) {
      setMsg(`読み込みに失敗しました: ${(e as Error).message}`);
    }
  };

  const set = (v: Parameters<Engine['setSettings']>[0]) => {
    engine.setSettings(v);
    onDataChanged();
  };

  const trend = (kind: PracticeKind) =>
    engine
      .practices(kind)
      .filter((p) => p.score >= 0)
      .slice(-20)
      .map((p, i) => ({ label: `${i + 1}`, value: Math.round(p.score * 100), sub: p.ref }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">記録・設定</h1>
          <div className="page-caption">学習時間・定着度・練習の推移、設定、バックアップ</div>
        </div>
      </div>

      <div className="grid grid-kpi" style={{ marginBottom: 16 }}>
        <div className="kpi-card">
          <div className="kpi-label">総学習時間</div>
          <div className="kpi-value">{(engine.totalMinutes() / 60).toFixed(1)} <span className="kpi-unit">時間</span></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">学習日数 / 連続</div>
          <div className="kpi-value">{engine.activeDays()} <span className="kpi-unit">日 / {engine.streak()} 日</span></div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">実測の記憶保持率</div>
          <div className="kpi-value">{ret.n > 0 ? `${Math.round(ret.rate * 100)}%` : '—'}</div>
          <div className="kpi-sub">半日以上空けた復習 {ret.n} 回 ・ 目標 {Math.round(s.retention * 100)}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">復習待ち</div>
          <div className="kpi-value">{engine.totalDue()}</div>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">日別の学習時間（直近 14 日・分）</h2>
        <StackedBarChart days={days} groups={[...TIME_GROUPS]} />
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2 className="section-title">単語: 段階ごとの定着率</h2>
          <HorizontalBarChart
            rows={STAGES.map((st) => {
              const x = engine.stageStats(st.key);
              return { label: `${st.n}. ${st.short}`, value: x.mastered / Math.max(x.total, 1), sub: `${x.mastered}/${x.total}（学習中 ${x.learning}）`, color: st.color };
            })}
          />
        </div>
        <div className="card">
          <h2 className="section-title">教材ごとの状況</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>教材</th>
                  <th>全体</th>
                  <th>学習済み</th>
                  <th>定着</th>
                  <th>復習待ち</th>
                </tr>
              </thead>
              <tbody>
                {DECKS.map((d) => {
                  const x = engine.stats(d);
                  return (
                    <tr key={d}>
                      <td>{DECK_LABELS[d]}</td>
                      <td>{x.total}</td>
                      <td>{x.seen}</td>
                      <td>{x.mastered}</td>
                      <td>{x.due}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: '0.8rem' }}>定着 = 記憶の安定度が 21 日以上。</p>
        </div>
      </div>

      <div className="grid grid-2">
        {(['listening', 'shadowing', 'dictation'] as PracticeKind[]).map((k) => {
          const pts = trend(k);
          return (
            <div key={k} className="card">
              <h2 className="section-title">{PRACTICE_LABELS[k]}の推移（%）</h2>
              {pts.length === 0 ? <div className="muted">まだ記録がありません。</div> : <TrendChart points={pts} unit="%" yMin={0} yMax={100} target={90} targetLabel="目標 90%" />}
            </div>
          );
        })}
        <div className="card">
          <h2 className="section-title">発表の通し練習</h2>
          {engine.practices('rehearsal').length === 0 ? (
            <div className="muted">まだ記録がありません。</div>
          ) : (
            <TrendChart points={engine.practices('rehearsal').slice(-20).map((p, i) => ({ label: `${i + 1}`, value: Math.round((p.seconds / 60) * 10) / 10 }))} unit="分" yMin={0} />
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">設定</h2>
        <div className="form-row">
          <label className="field">
            <span>1 日の目標（分）</span>
            <input className="input" type="number" min={5} max={300} step={5} value={s.goalMinutes} onChange={(e) => set({ goalMinutes: Math.max(5, Number(e.target.value) || 30) })} />
          </label>
          <label className="field">
            <span>1 日の新出数（教材ごと）</span>
            <input className="input" type="number" min={0} max={100} step={5} value={s.newPerDay} onChange={(e) => set({ newPerDay: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
          <label className="field">
            <span>目標の記憶保持率</span>
            <select className="input" value={s.retention} onChange={(e) => set({ retention: Number(e.target.value) })}>
              {[0.8, 0.85, 0.9, 0.93, 0.95].map((r) => (
                <option key={r} value={r}>{Math.round(r * 100)}%{r === 0.9 ? '（標準）' : r > 0.9 ? '（復習多め）' : '（復習少なめ）'}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>読み上げ速度（既定）</span>
            <select className="input" value={s.rate} onChange={(e) => set({ rate: Number(e.target.value) })}>
              {[0.7, 0.85, 1.0, 1.2, 1.5].map((r) => (
                <option key={r} value={r}>{r}x</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>発表予定日（学会など）</span>
            <input className="input" type="date" value={s.talkDate} onChange={(e) => set({ talkDate: e.target.value })} />
          </label>
        </div>
        <label className="toggle-wrap" style={{ margin: '8px 0' }}>
          <input type="checkbox" checked={s.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} /> 単語カードの表示時に自動で発音する
        </label>
        <VoiceSetting value={s.voice} rate={s.rate} onChange={(voice) => set({ voice })} />
        <div className="field">
          <span>ホームの「単語」に含める段階（既定の範囲）</span>
          <div className="chip-row">
            {STAGES.map((st) => (
              <button
                key={st.key}
                type="button"
                className={`chip ${s.focus.includes(st.key) ? 'chip-on' : ''}`}
                onClick={() => set({ focus: s.focus.includes(st.key) ? s.focus.filter((x) => x !== st.key) : ([...s.focus, st.key] as StageKey[]) })}
              >
                {st.n}. {st.short}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">バックアップ（PC ⇄ スマホの移行にも）</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={exportJSON}>
            <Download size={16} /> 書き出し（JSON）
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> 読み込み
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJSON(f);
              e.target.value = '';
            }}
          />
          {!confirmReset ? (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
              記録をすべて消去
            </button>
          ) : (
            <>
              <span className="text-danger">本当に消去しますか？（元に戻せません）</span>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  engine.store.resetAll();
                  engine.rebuild();
                  onDataChanged();
                  setConfirmReset(false);
                  setMsg('記録を消去しました');
                }}
              >
                消去する
              </button>
              <button type="button" className="btn" onClick={() => setConfirmReset(false)}>やめる</button>
            </>
          )}
        </div>
        {msg && <div className="alert alert-info" style={{ marginTop: 10 }}>{msg}</div>}
        <p className="muted" style={{ fontSize: '0.8rem', marginBottom: 0 }}>
          自分で書き換えた発表原稿もバックアップに含まれます。旧 TOEIC 版の記録は別の保存場所にあり、このアプリでは使いません。
        </p>
      </div>
    </div>
  );
}

const TEST_SENTENCE = 'The as-built HfMoNbTaTi specimens were annealed at 1200 °C for 10 h, and the grain size grew to about 20 μm.';

function voiceLabel(v: SpeechSynthesisVoice): string {
  return `${v.name}（${v.lang.replace('_', '-')}${v.localService ? '' : '・オンライン'}）`;
}

/** 読み上げの声を選ぶ（選ぶとその声で試しに読む） */
function VoiceSetting({ value, rate, onChange }: { value: string; rate: number; onChange: (uri: string) => void }) {
  const voices = useEnglishVoices();
  const [status, setStatus] = useState('');
  const [report, setReport] = useState('');
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelRef.current?.(), []);

  if (!ttsSupported()) {
    return <div className="alert alert-warn" style={{ marginTop: 8 }}>このブラウザは音声の読み上げに対応していません。Chrome / Edge / Safari を使ってください。</div>;
  }
  const known = !value || voices.length === 0 || voices.some((v) => v.voiceURI === value);
  const auto = autoVoice();
  const test = () => {
    cancelRef.current?.();
    setReport('');
    cancelRef.current = speakOnce(TEST_SENTENCE, rate, 'N', (msg, playing) => {
      setStatus(msg);
      if (!playing && msg) {
        // 試聴が終わったら、実際に使った声とエラーを表示（音が出ない時の手がかり）
        const r = lastSpeechReport();
        setReport(
          [
            r.voice && `使った声: ${r.voice}`,
            r.startedMs !== null ? `読み始めまで ${(r.startedMs / 1000).toFixed(1)} 秒` : '読み始めませんでした',
            r.tried.length > 1 && `試した順: ${r.tried.join(' → ')}`,
            r.error && `エラー: ${r.error}`,
          ]
            .filter(Boolean)
            .join(' ・ ')
        );
      }
    });
  };

  return (
    <div className="field" style={{ marginTop: 8 }}>
      <span>読み上げの声</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          className="input"
          style={{ maxWidth: 460 }}
          value={known ? value : ''}
          onChange={(e) => {
            const uri = e.target.value;
            setPreferredVoice(uri);
            onChange(uri);
            test();
          }}
        >
          <option value="">自動（おすすめ: {auto ? voiceLabel(auto) : '英語の声が見つかりません'}）</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {voiceLabel(v)}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-sm" onClick={test}>
          <Volume2 size={14} /> 試聴
        </button>
        {status && <span className="muted" style={{ fontSize: '0.78rem' }}>{status}</span>}
      </div>
      {report && <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>{report}</div>}
      <div className="muted" style={{ fontSize: '0.78rem', marginTop: 4 }}>
        音が出ない・途中で切れる・変な声で読む時は、ここで別の声を選んで試聴してください。
        「オンライン」の声（Google など）は通信が必要で、環境によっては音が出ません。端末内の声（Microsoft Hazel / Zira、Samantha など）は通信なしで安定して動きます。
        試聴しても音が出ず「読み始めまで ○ 秒」と出る時は、パソコン・スマホの音量、ブラウザのタブのミュート、iPhone の消音スイッチを確認してください。
        （この端末の英語の声: {voices.length} 個）
        {voices.length === 0 && ' 英語の声がまだ読み込まれていません（数秒待つか、ページを再読み込みしてください）。'}
        {!known && ' 以前選んだ声がこの端末にないため、自動で選んでいます。'}
      </div>
    </div>
  );
}
