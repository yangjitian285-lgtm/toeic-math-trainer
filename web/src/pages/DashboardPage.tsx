import { useState } from 'react';
import { Map as MapIcon, Mic, Play } from 'lucide-react';
import { HorizontalBarChart, IntervalPlotChart, PALETTE, ScoreForecastChart } from '../components/Charts';
import { ITEM_TYPE_ORDER, ITEM_TYPES, PARTS, SKILL_LABELS, SKILLS, TRAINING_LABELS, type ItemTypeKey, type TrainingKind } from '../math/config';
import type { Engine } from '../math/engine';
import { scoreEquivalent } from '../math/scoring';

interface Props {
  engine: Engine;
  onLaunchDrill: (mode: ItemTypeKey | 'review') => void;
  onLaunchTraining?: (kind: TrainingKind) => void;
  onOpenStrategy?: () => void;
}

export function DashboardPage({ engine, onLaunchDrill, onLaunchTraining, onOpenStrategy }: Props) {
  const [explore, setExplore] = useState(false);
  const S = engine.S;
  const d = engine.dashboard();
  const plan = engine.planToday(undefined, explore);
  const k = d.kalman;
  const m = d.model;
  const fc = d.exam_fc;
  const remain = engine.remainingNew();

  const totalDue = Object.values(d.due).reduce((a, b) => a + b, 0);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">ダッシュボード</h1>
          <div className="page-caption">
            目標 <strong>{S.target_score} 点</strong> ・ 試験日 <strong>{d.exam}</strong>（あと {d.days_left} 日）・
            学習計画 {S.daily_minutes} 分/日
          </div>
        </div>
        <label className="toggle-wrap" title="学習速度の事後分布から乱数を引いて配分（多腕バンディットの探索）">
          <input type="checkbox" checked={explore} onChange={(e) => setExplore(e.target.checked)} />
          探索モード（トンプソン抽出）
        </label>
      </div>

      {/* KPI Row */}
      <div className="grid grid-kpi" style={{ marginBottom: 14 }}>
        <div className="kpi-card">
          <div className="kpi-label">現在の推定スコア</div>
          <div className="kpi-value">{Math.round(k.mean)} 点</div>
          <div className="kpi-sub">95%区間 ±{Math.round(1.96 * k.sd)} 点（カルマンフィルタ）</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">練習データからの推定</div>
          <div className="kpi-value">{Math.round(m.total_corrected)} 点</div>
          <div className="kpi-sub">
            L {Math.round(m.L)} / R {Math.round(m.R)} ・ バイアス {m.bias >= 0 ? `+${Math.round(m.bias)}` : Math.round(m.bias)}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">試験日の予測（中央値）</div>
          <div className="kpi-value">{Math.round(fc.median)} 点</div>
          <div className="kpi-sub">80%区間 {Math.round(fc.lo)}〜{Math.round(fc.hi)} 点</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">目標達成確率</div>
          <div className="kpi-value">{Math.round(d.p_reach * 100)}%</div>
          <div className="kpi-sub">P(試験日スコア ≥ {S.target_score})</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">必要学習時間（確率 {Math.round(S.target_prob * 100)}%）</div>
          <div className="kpi-value">
            {d.required_min === 0
              ? '達成済'
              : d.required_min === null
                ? '10h/日超'
                : `${Math.round(d.required_min)} 分/日`}
          </div>
          <div className="kpi-sub">
            伸び率 {k.g.toFixed(2)} ± {k.g_sd.toFixed(2)} 点/h
          </div>
        </div>
      </div>

      <div className="muted" style={{ marginBottom: 16 }}>
        {k.hours_to_target !== null && k.hours_to_target > 0
          ? `中央値が目標に届くまで あと約 ${Math.round(k.hours_to_target)} 時間の学習`
          : '目標到達済み'}
        {' ・ '}累計 {d.total_hours.toFixed(1)} 時間
      </div>

      {/* Charts Row */}
      {(() => {
        const loss = engine.lossMap();
        const pace = engine.paceReport();
        const top = loss[0];
        return (
          <div className="card" style={{ marginBottom: 16, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <MapIcon size={22} color="var(--primary)" />
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ fontWeight: 700 }}>{S.target_score} 点への最短ルート</div>
              <div className="muted">
                最大の失点源は <strong>{top.label}</strong>（約 {Math.round(top.lostPts)} 点）
                {pace.lostPts !== null && pace.lostPts >= 5
                  ? `・リーディングの時間切れで約 ${Math.round(pace.lostPts)} 点を失う見込み`
                  : pace.wpm === null
                    ? '・読解速度は未計測'
                    : '・リーディングは時間内に完走できる見込み'}
              </div>
            </div>
            {onOpenStrategy && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenStrategy}>
                攻略ロードマップを見る
              </button>
            )}
          </div>
        );
      })()}

      <div className="grid grid-32" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 className="section-title">スコアの推移と予測</h2>
          <ScoreForecastChart
            history={d.history}
            curve={d.curve}
            observations={d.observations}
            targetScore={S.target_score}
          />
          <div className="muted" style={{ marginTop: 6 }}>
            帯 = 80%予測区間（ロジット空間のカルマンフィルタ）。模試・公式スコアを「学習記録」に入れるほど予測が締まります。
          </div>
        </div>

        <div className="card">
          <h2 className="section-title">Part 別 予想正答率</h2>
          <HorizontalBarChart
            rows={PARTS.map((p) => ({
              label: p.label,
              value: d.parts[p.key],
              sub: `(${p.n}問)`,
              color: p.section === 'L' ? PALETTE[0] : PALETTE[2],
            }))}
          />
          <div className="muted" style={{ marginTop: 10 }}>
            青 = リスニング (予想 {Math.round(m.L)}点) ／ 緑 = リーディング (予想 {Math.round(m.R)}点)
          </div>
        </div>
      </div>

      {/* Plan + Skills */}
      <div className="grid grid-32" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 className="section-title">今日の最適プラン（{Math.round(plan.total)} 分）</h2>
          <div className="muted" style={{ marginBottom: 10 }}>
            期待スコア上昇 <strong>+{plan.expected_gain.toFixed(2)} 点</strong>。スコア感度 × 学習速度を集中力の飽和（KKT → water-filling）で最適化。
          </div>
          {plan.rows.length === 0 ? (
            <div className="alert alert-info">学習時間が 0 分に設定されています。「設定」で 1 日の学習時間を設定してください。</div>
          ) : (
            plan.rows.map((r, i) => (
              <div key={r.skill} className="plan-row">
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--primary)' }}>{r.minutes}分</div>
                <div>
                  <div style={{ fontWeight: 700 }}>{r.label}</div>
                  <div style={{ fontSize: '0.86rem' }}>
                    {r.activity}
                    {r.value !== null && (
                      <span className="muted">
                        {' '}・ 価値 {r.value.toFixed(2)} 点/h ・ 期待 +{(r.gain ?? 0).toFixed(2)} 点
                      </span>
                    )}
                  </div>
                  {r.note && <div style={{ color: 'var(--warn)', fontSize: '0.82rem', marginTop: 2 }}>⚠️ {r.note}</div>}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {r.drills[0] && (
                    <button
                      type="button"
                      className={`btn btn-sm ${i === 0 ? 'btn-primary' : ''}`}
                      onClick={() => onLaunchDrill(r.drills[0])}
                    >
                      <Play size={13} /> 開始
                    </button>
                  )}
                  {r.drills[1] && r.drills[1] !== 'review' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onLaunchDrill(r.drills[1])}
                    >
                      {ITEM_TYPES[r.drills[1]].part}
                    </button>
                  )}
                  {r.training && onLaunchTraining && (
                    <button type="button" className="btn btn-sm" onClick={() => onLaunchTraining(r.training as TrainingKind)}>
                      <Mic size={13} /> {TRAINING_LABELS[r.training].split(' ')[0]}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="card">
          <h2 className="section-title">スキル別の推定（スコア換算）</h2>
          <IntervalPlotChart
            rows={SKILLS.map((s) => {
              const mu = d.theta[s];
              const sd = Math.sqrt(d.var[s]);
              return {
                label: SKILL_LABELS[s],
                mean: Math.round(scoreEquivalent(mu)),
                lo: Math.round(scoreEquivalent(mu - 1.96 * sd)),
                hi: Math.round(scoreEquivalent(mu + 1.96 * sd)),
                detail: `スコア感度 ${plan.grad[s].toFixed(1)} 点/logit`,
              };
            })}
            domain={[10, 990]}
            formatVal={(v) => `${Math.round(v)}`}
            xTitle="スコア換算（95%信用区間）"
          />
          <div className="muted" style={{ marginTop: 6 }}>
            区間が広いスキルほどデータ不足 → 「実力診断 (CAT)」で効率よく絞れます。
          </div>
        </div>
      </div>

      {/* Status Footer Row */}
      <div className="grid grid-kpi" style={{ marginBottom: 10 }}>
        <div className="kpi-card">
          <div className="kpi-label">累計学習時間</div>
          <div className="kpi-value">{d.total_hours.toFixed(1)} h</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">連続学習日数</div>
          <div className="kpi-value">{d.streak} 日</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">今日の学習</div>
          <div className="kpi-value">{Math.round(d.today_min)} 分</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">復習待ち（期限到来）</div>
          <div className="kpi-value">{totalDue} 問</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">推定語彙カバー</div>
          <div className="kpi-value">{Math.round(d.vocab.est_vocab)} 語</div>
          <div className="kpi-sub">リスト {d.vocab.n_list} 語中 {Math.round(d.vocab.known_list)} 語記憶</div>
        </div>
      </div>
      <div className="muted">
        未出題: {ITEM_TYPE_ORDER.map((t) => `${ITEM_TYPES[t].label.split(' (')[0]} ${remain[t]}`).join(' ・ ')}
      </div>
    </div>
  );
}
