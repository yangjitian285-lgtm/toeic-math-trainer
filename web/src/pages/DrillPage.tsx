import { useState } from 'react';
import { Play } from 'lucide-react';
import { createDrillSession, DrillRunner, type DrillSessionState } from '../components/DrillRunner';
import { ITEM_TYPE_ORDER, ITEM_TYPES, PACE_LIMIT_S, type AppSettings, type ItemTypeKey } from '../math/config';
import type { Engine } from '../math/engine';

interface Props {
  engine: Engine;
  session: DrillSessionState | null;
  onUpdateSession: (s: DrillSessionState | null) => void;
  defaultMode: ItemTypeKey | 'review';
  onModeChange: (m: ItemTypeKey | 'review') => void;
  onDataChanged: () => void;
}

export function DrillPage({ engine, session, onUpdateSession, defaultMode, onModeChange, onDataChanged }: Props) {
  const [warn, setWarn] = useState('');
  const [pace, setPace] = useState(false);
  const day = Date.now() / 86400000;
  const dueQ = engine.dueCounts(day);
  const dueU = engine.dueUnits(day);
  const remain = engine.remainingNew();
  const totalDue = Object.values(dueQ).reduce((a, b) => a + b, 0);

  if (session) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">学習ドリル</h1>
        </div>
        <DrillRunner
          engine={engine}
          session={session}
          onUpdateSession={onUpdateSession}
          onDataChanged={onDataChanged}
        />
      </div>
    );
  }

  const modes: (ItemTypeKey | 'review')[] = ['review', ...ITEM_TYPE_ORDER];
  const mode = defaultMode;

  const start = () => {
    setWarn('');
    const units = engine.buildSession(mode);
    if (units.length === 0) {
      setWarn('出題できる問題がありません（復習期限もまだです）。他のメニューを選んでください。');
      return;
    }
    onUpdateSession(createDrillSession(mode, units, null, { pace: pace && mode !== 'review' && PACE_LIMIT_S[mode] !== undefined }));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">学習ドリル</h1>
          <div className="page-caption">
            期限到来の復習を優先し、未出題は推定能力で正答率 ≈ 65%（単語 50%）になる「望ましい困難」から出題します。
          </div>
        </div>
      </div>

      <div className="grid grid-32">
        <div className="card">
          <h2 className="section-title">メニューを選択</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {modes.map((m) => {
              const active = mode === m;
              const badge =
                m === 'review'
                  ? totalDue > 0
                    ? `${totalDue} 問`
                    : ''
                  : dueU[m] > 0
                    ? `復習 ${dueU[m]}`
                    : `未出題 ${remain[m]}`;
              return (
                <button
                  key={m}
                  type="button"
                  className={`nav-btn ${active ? 'active' : ''}`}
                  style={{ border: active ? '1px solid var(--primary)' : '1px solid var(--border)' }}
                  onClick={() => {
                    setWarn('');
                    onModeChange(m);
                  }}
                >
                  <span>{m === 'review' ? `🔁 復習（期限到来 ${totalDue} 問）` : ITEM_TYPES[m].label}</span>
                  {badge && (
                    <span className={`pill ${m === 'review' && totalDue > 0 ? 'pill-amber' : 'pill-gray'}`} style={{ marginLeft: 'auto' }}>
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <h2 className="section-title">
              {mode === 'review' ? 'SRS 復習セッション' : ITEM_TYPES[mode].label}
            </h2>
            {mode === 'review' ? (
              <>
                <p style={{ fontSize: '0.9rem' }}>
                  記憶モデル（FSRS）が「そろそろ忘れる」と判断した問題を、想起確率の低い順に出題します。
                  期限どおりに復習すると、最小の復習回数で長期保持できます。
                </p>
                <div className="muted">
                  {ITEM_TYPE_ORDER.filter((t) => dueU[t] > 0)
                    .map((t) => `${ITEM_TYPES[t].label.split(' (')[0]}: ${dueU[t]}`)
                    .join(' ・ ') || '現在、期限到来の復習はありません。'}
                </div>
              </>
            ) : (
              <>
                {(() => {
                  const t = ITEM_TYPES[mode];
                  const unitLbl = t.is_set ? 'セット' : '問';
                  const size = engine.S[`${mode}_session_size` as keyof AppSettings] as number;
                  return (
                    <div className="grid grid-3" style={{ margin: '12px 0' }}>
                      <div className="kpi-card">
                        <div className="kpi-label">未出題</div>
                        <div className="kpi-value">{remain[mode]} {unitLbl}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">復習期限到来</div>
                        <div className="kpi-value">{dueU[mode]} {unitLbl}</div>
                      </div>
                      <div className="kpi-card">
                        <div className="kpi-label">1セッション</div>
                        <div className="kpi-value">{size} {unitLbl}</div>
                      </div>
                    </div>
                  );
                })()}
                {['part1', 'part2', 'part3', 'part4'].includes(mode) && (
                  <div className="alert alert-info">
                    🔊 音声はブラウザの Web Speech API を使用します（Chrome / Edge / Safari 推奨）。話速は「設定」で変更できます。
                  </div>
                )}
              </>
            )}
            {mode !== 'review' && PACE_LIMIT_S[mode] !== undefined && (
              <label className="toggle-wrap" style={{ marginTop: 10 }}>
                <input type="checkbox" checked={pace} onChange={(e) => setPace(e.target.checked)} />
                {mode === 'vocab'
                  ? `瞬発力モード（${engine.S.vocab_time_limit} 秒以内に答えられなければ不正解）`
                  : `本番ペース（1 問 ${PACE_LIMIT_S[mode]} 秒${ITEM_TYPES[mode].is_set ? ' × 問数の目安を表示' : '。時間切れは不正解'}）`}
              </label>
            )}
            {warn && <div className="alert alert-warn">{warn}</div>}
          </div>

          <button type="button" className="btn btn-primary" style={{ padding: '12px 18px', fontSize: '0.96rem' }} onClick={start}>
            <Play size={16} /> セッション開始
          </button>
        </div>
      </div>
    </div>
  );
}
