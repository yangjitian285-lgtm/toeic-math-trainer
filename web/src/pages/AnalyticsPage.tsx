import { useState } from 'react';
import {
  ForgettingCurveChart,
  IntervalPlotChart,
  MultiLineChart,
  PALETTE,
  ReliabilityChart,
  StackedBarChart,
  TrendChart,
} from '../components/Charts';
import { MathFormula } from '../components/MathFormula';
import {
  CAUSE_LABELS,
  ITEM_TYPE_ORDER,
  ITEM_TYPES,
  LAMBDA_PRIOR,
  SKILL_LABELS,
  SKILLS,
  type CauseKey,
  type ItemTypeKey,
} from '../math/config';
import { type Engine, todayStr } from '../math/engine';
import { retrievability } from '../math/memory';
import { scoreEquivalent, scoreGradient } from '../math/scoring';
import { betaPPF, calibTable } from '../math/stats';

type AnalyticsTab = 'traj' | 'rates' | 'calib' | 'forget' | 'weak' | 'cause' | 'train' | 'rt' | 'time';

const PACE: Partial<Record<ItemTypeKey, number>> = { vocab: 3, part5: 20, part6: 30, part7: 60 };
const TIME_GROUP: Record<string, string> = {
  vocab: '単語',
  part1: 'リスニング',
  part2: 'リスニング',
  part3: 'リスニング',
  part4: 'リスニング',
  part5: 'リーディング',
  part6: 'リーディング',
  part7: 'リーディング',
  external: '外部の問題演習',
  study: 'その他の学習',
  dictation: 'トレーニング',
  shadowing: 'トレーニング',
  speed: 'トレーニング',
};
const TIME_ORDER = ['単語', 'リスニング', 'リーディング', 'トレーニング', '外部の問題演習', 'その他の学習'];

export function AnalyticsPage({ engine, onDataChanged }: { engine: Engine; onDataChanged?: () => void }) {
  const [tab, setTab] = useState<AnalyticsTab>('traj');
  const [weakType, setWeakType] = useState<string>('all');

  const day = Date.now() / 86400000;
  const [theta, variance] = engine.thetaEff(day);
  const attempts = engine.store.rows('attempts');

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">データ分析</h1>
          <div className="page-caption">数理モデルの推定値・較正・忘却曲線・弱点をデータで検証できます。</div>
        </div>
      </div>

      <div className="tabs">
        {([
          ['traj', '能力の推移'],
          ['rates', '学習速度'],
          ['calib', 'モデルの較正'],
          ['forget', '忘却曲線'],
          ['weak', '弱点分析'],
          ['cause', '失点原因'],
          ['train', 'トレーニング'],
          ['rt', '解答時間'],
          ['time', '学習時間'],
        ] as [AnalyticsTab, string][]).map(([k, label]) => (
          <button key={k} type="button" className={`tab-btn ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {/* 1. 能力の推移 */}
      {tab === 'traj' && (() => {
        const today = todayStr();
        const dates = new Set([...engine.snapshotRows.map((r) => r.date), today]);
        const series = SKILLS.map((k, idx) => {
          const pts = engine.snapshotRows
            .filter((r) => r.skill === k)
            .map((r) => ({ date: r.date, value: scoreEquivalent(r.mu) }));
          pts.push({ date: today, value: scoreEquivalent(theta[k]) });
          return { name: SKILL_LABELS[k], color: PALETTE[idx], points: pts };
        });
        const v = engine.vocabEffective(day);

        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>各スキルの能力（事後平均）を日ごとにスナップショットし、スコア換算で表示します。</p>
            {dates.size < 2 ? (
              <div className="alert alert-info">2日以上学習すると推移グラフが表示されます。現在の値は下の表を参照してください。</div>
            ) : (
              <MultiLineChart series={series} />
            )}
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>スキル</th>
                    <th>スコア換算</th>
                    <th>95% 下限</th>
                    <th>95% 上限</th>
                    <th>θ</th>
                    <th>事後 SD</th>
                    <th>観測数</th>
                    <th>累積学習(h)</th>
                  </tr>
                </thead>
                <tbody>
                  {SKILLS.map((k) => {
                    const sd = Math.sqrt(variance[k]);
                    return (
                      <tr key={k}>
                        <td><strong>{SKILL_LABELS[k]}</strong></td>
                        <td>{Math.round(scoreEquivalent(theta[k]))}</td>
                        <td>{Math.round(scoreEquivalent(theta[k] - 1.96 * sd))}</td>
                        <td>{Math.round(scoreEquivalent(theta[k] + 1.96 * sd))}</td>
                        <td>{theta[k].toFixed(3)}</td>
                        <td>{sd.toFixed(3)}</td>
                        <td>{engine.ability.n_obs[k].toFixed(1)}</td>
                        <td>{engine.hours[k].toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="muted" style={{ marginTop: 10 }}>
              語彙の実効 θ: 初見語ベース θ={v.theta_meas.toFixed(2)} と学習済み語の記憶保持率を混合 → θ_eff={v.theta_eff.toFixed(2)}（推定カバー率 {(v.coverage * 100).toFixed(1)}%）
            </div>
          </div>
        );
      })()}

      {/* 2. 学習速度 */}
      {tab === 'rates' && (() => {
        const rates = engine.learningRatePosteriors(day);
        const grad = scoreGradient(theta);
        const rows = SKILLS.map((k) => {
          const [m, s] = rates[k];
          return {
            skill: k,
            label: SKILL_LABELS[k],
            prior: LAMBDA_PRIOR[k],
            mean: m,
            lo: m - 1.96 * s,
            hi: m + 1.96 * s,
            grad: grad[k],
            val: grad[k] * m,
            hours: engine.hours[k],
          };
        });
        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              学習速度 <MathFormula tex="\lambda_k" />（1時間の学習で能力が何 logit 伸びるか）をベイズ線形回帰で推定。「スコア感度 × λ」がダッシュボード配分の根拠です。
            </p>
            <IntervalPlotChart
              rows={rows.map((r) => ({
                label: r.label,
                mean: r.mean,
                lo: r.lo,
                hi: r.hi,
                prior: r.prior,
                detail: `価値 ${r.val.toFixed(2)} 点/h ・ 累積 ${r.hours.toFixed(1)}h`,
              }))}
              formatVal={(v) => v.toFixed(3)}
              xTitle="λ (logit / 学習時間)  ● 事後平均と95%区間 / ｜ 事前平均"
            />
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>スキル</th>
                    <th>事前平均</th>
                    <th>事後平均</th>
                    <th>95% 区間</th>
                    <th>スコア感度 (点/logit)</th>
                    <th>価値 (点/h)</th>
                    <th>累積学習(h)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.skill}>
                      <td><strong>{r.label}</strong></td>
                      <td>{r.prior.toFixed(4)}</td>
                      <td>{r.mean.toFixed(4)}</td>
                      <td>{r.lo.toFixed(4)} 〜 {r.hi.toFixed(4)}</td>
                      <td>{r.grad.toFixed(1)}</td>
                      <td><strong>{r.val.toFixed(2)}</strong></td>
                      <td>{r.hours.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* 3. モデルの較正 */}
      {tab === 'calib' && (() => {
        const irtCal = engine.calib.filter((c) => c.kind === 'irt');
        const extCal = engine.calib.filter((c) => c.kind === 'ext');
        const ml = engine.memLog;
        const irtRes = irtCal.length >= 20 ? calibTable(irtCal.map((r) => r.p), irtCal.map((r) => r.y)) : null;
        const fsrsRes = ml.length >= 20 ? calibTable(ml.map((r) => r.r), ml.map((r) => r.y)) : null;

        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              予測確率と実際の正答率を比べる信頼性図。点が対角線に近いほど正しく較正されています。BSS &gt; 0 ならベースラインより良い予測です。
            </p>
            <div className="grid grid-2">
              <div className="kpi-card">
                <h3 className="section-title">能力モデル（IRT）: 初見問題</h3>
                {!irtRes ? (
                  <div className="alert alert-info">初見問題 20 問以上で表示（現在 {irtCal.length} 問）。</div>
                ) : (
                  <>
                    <ReliabilityChart bins={irtRes.bins} />
                    <div className="muted">
                      n={irtRes.metrics.n} ・ Brier={irtRes.metrics.brier.toFixed(3)} ・ BSS={irtRes.metrics.bss >= 0 ? '+' : ''}
                      {irtRes.metrics.bss.toFixed(2)} ・ LogLoss={irtRes.metrics.logloss.toFixed(3)} ・ ECE={irtRes.metrics.ece.toFixed(3)}
                    </div>
                  </>
                )}
              </div>
              <div className="kpi-card">
                <h3 className="section-title">記憶モデル（FSRS）: 復習時</h3>
                {!fsrsRes ? (
                  <div className="alert alert-info">復習 20 回以上で表示（現在 {ml.length} 回）。</div>
                ) : (
                  <>
                    <ReliabilityChart bins={fsrsRes.bins} />
                    <div className="muted">
                      n={fsrsRes.metrics.n} ・ Brier={fsrsRes.metrics.brier.toFixed(3)} ・ BSS={fsrsRes.metrics.bss >= 0 ? '+' : ''}
                      {fsrsRes.metrics.bss.toFixed(2)} ・ LogLoss={fsrsRes.metrics.logloss.toFixed(3)} ・ ECE={fsrsRes.metrics.ece.toFixed(3)}
                    </div>
                  </>
                )}
              </div>
            </div>
            {extCal.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <h3 className="section-title">外部演習（Part 単位）: 予測 vs 実際</h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>日時</th><th>Part</th><th>問題数</th><th>予測</th><th>実際</th><th>差</th></tr>
                    </thead>
                    <tbody>
                      {extCal.map((r, idx) => (
                        <tr key={idx}>
                          <td>{new Date(r.ts * 1000).toISOString().slice(0, 10)}</td>
                          <td>{r.type}</td>
                          <td>{r.n ?? '—'}</td>
                          <td>{(r.p * 100).toFixed(1)}%</td>
                          <td>{(r.y * 100).toFixed(1)}%</td>
                          <td>{((r.y - r.p) * 100).toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 4. 忘却曲線 */}
      {tab === 'forget' && (() => {
        const theory = Array.from({ length: 61 }, (_, i) => {
          const x = i * 0.1;
          return { x, r: retrievability(x, 1.0) };
        });
        const ml = engine.memLog;
        const edges = [0, 0.5, 1, 1.5, 2, 3, 4, 6, 100];
        const empirical: { x: number; obs: number; lo: number; hi: number; n: number }[] = [];
        if (ml.length >= 10) {
          for (let i = 0; i < edges.length - 1; i++) {
            const sub = ml.filter((r) => {
              const x = r.elapsed / r.s;
              return x >= edges[i] && x < edges[i + 1];
            });
            if (sub.length > 0) {
              const k = sub.reduce((a, r) => a + r.y, 0);
              const n = sub.length;
              empirical.push({
                x: sub.reduce((a, r) => a + r.elapsed / r.s, 0) / n,
                obs: k / n,
                lo: betaPPF(0.05, k + 1, n - k + 1),
                hi: betaPPF(0.95, k + 1, n - k + 1),
                n,
              });
            }
          }
        }
        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              FSRS の冪乗型忘却曲線 <MathFormula tex="R(t) = (1 + \frac{19}{81}\frac{t}{S})^{-0.5}" /> と実測想起率の比較。
            </p>
            <ForgettingCurveChart theory={theory} empirical={empirical} />
            <div className="muted" style={{ marginTop: 8 }}>
              {ml.length >= 10
                ? '青線 = 理論曲線（FSRS）、橙点 = 実測（90%ベータ信用区間）。実測が系統的に下なら「設定」で目標保持率を上げると効果的です。'
                : `復習データが 10 件以上になると実測値を重ねて表示します（現在 ${ml.length} 件）。`}
            </div>
            {(() => {
              const fit = engine.fsrsFit();
              const cur = engine.S.fsrs_scale;
              return (
                <div style={{ marginTop: 16 }}>
                  <h3 style={{ margin: '0 0 6px' }}>忘却曲線の個人化</h3>
                  <p className="muted" style={{ marginTop: 0 }}>
                    安定度を倍率 <MathFormula tex="k" /> で補正した <MathFormula tex="R = (1 + \frac{19}{81}\frac{t}{kS})^{-0.5}" /> の
                    <MathFormula tex="k" /> を、復習ログの尤度 × 事前分布 <MathFormula tex="\log k \sim N(0, 0.5^2)" /> の最大化で推定します。
                    <MathFormula tex="k>1" /> なら既定より忘れにくい（復習間隔を延ばせる）、<MathFormula tex="k<1" /> なら忘れやすい。
                  </p>
                  {fit ? (
                    <>
                      <div className="grid grid-3" style={{ marginBottom: 10 }}>
                        <div className="kpi-card">
                          <div className="kpi-label">推定倍率 k（95%区間）</div>
                          <div className="kpi-value">{fit.k.toFixed(2)}</div>
                          <div className="muted">{fit.lo.toFixed(2)} 〜 {fit.hi.toFixed(2)}・n={fit.n}</div>
                        </div>
                        <div className="kpi-card">
                          <div className="kpi-label">予測想起率 / 実測正答率</div>
                          <div className="kpi-value">{Math.round(fit.meanPred * 100)}% / {Math.round(fit.meanObs * 100)}%</div>
                        </div>
                        <div className="kpi-card">
                          <div className="kpi-label">現在の設定値</div>
                          <div className="kpi-value">{cur.toFixed(2)}</div>
                          <div className="muted">対数尤度の改善 {fit.llGain.toFixed(1)}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={Math.abs(fit.k - cur) < 0.02}
                        onClick={() => {
                          engine.updateSettings({ fsrs_scale: Math.round(fit.k * 100) / 100 });
                          onDataChanged?.();
                        }}
                      >
                        k = {fit.k.toFixed(2)} を適用（全履歴を再計算）
                      </button>
                    </>
                  ) : (
                    <div className="muted">半日以上空けた復習が 10 件以上たまると推定できます（現在 {ml.length} 件）。</div>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {tab === 'cause' && (() => {
        const cs = engine.causeStats();
        const types = Object.keys(cs.byType) as ItemTypeKey[];
        const causes = Object.keys(CAUSE_LABELS) as CauseKey[];
        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              間違えた直後に付けた「失点原因」の分布（同じ問題は最新のタグのみ）。原因ごとに効く練習が違うため、多い原因から潰すのが最短です。
            </p>
            {cs.total === 0 ? (
              <div className="alert alert-info">まだタグがありません。ドリルで間違えた問題の下に出る「なぜ間違えた？」を 1 タップしてください。</div>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>原因</th><th>件数</th><th>割合</th><th>処方</th></tr>
                    </thead>
                    <tbody>
                      {cs.byCause.filter((c) => c.n > 0).map((c) => (
                        <tr key={c.cause}>
                          <td style={{ fontWeight: 700 }}>{c.label}</td>
                          <td>{c.n}</td>
                          <td>{Math.round(c.share * 100)}%</td>
                          <td style={{ fontSize: '0.84rem' }}>{c.rx}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <h3>問題タイプ別</h3>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th>タイプ</th>{causes.map((c) => <th key={c} style={{ fontSize: '0.72rem' }}>{CAUSE_LABELS[c]}</th>)}</tr>
                    </thead>
                    <tbody>
                      {types.map((t) => (
                        <tr key={t}>
                          <td>{ITEM_TYPES[t]?.label ?? t}</td>
                          {causes.map((c) => <td key={c}>{cs.byType[t][c] ?? ''}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        );
      })()}

      {tab === 'train' && (() => {
        const sp = engine.trainingRows('speed');
        const dc = engine.trainingRows('dictation');
        const sh = engine.trainingRows('shadowing');
        const wpm = engine.currentWpm();
        const mins = (rows: { seconds: number }[]) => rows.reduce((a, r) => a + r.seconds, 0) / 60;
        const dcFunc = dc.reduce((a, r) => a + (JSON.parse(r.detail || '{}').func ?? 0), 0);
        const dcCont = dc.reduce((a, r) => a + (JSON.parse(r.detail || '{}').content ?? 0), 0);
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid grid-3">
              <div className="kpi-card">
                <div className="kpi-label">速読</div>
                <div className="kpi-value">{wpm ? `${Math.round(wpm)} wpm` : '未計測'}</div>
                <div className="muted">{sp.length} 回・{mins(sp).toFixed(0)} 分</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">ディクテーション</div>
                <div className="kpi-value">
                  {dc.length > 0 ? `${Math.round((100 * dc.reduce((a, r) => a + r.n_correct, 0)) / Math.max(dc.reduce((a, r) => a + r.n_words, 0), 1))}%` : '—'}
                </div>
                <div className="muted">{dc.length} 文・機能語の誤り {dcFunc} / 内容語 {dcCont}</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">シャドーイング</div>
                <div className="kpi-value">{sh.length} 回</div>
                <div className="muted">{mins(sh).toFixed(0)} 分</div>
              </div>
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>読解速度の推移</h3>
              {sp.length > 0 ? (
                <TrendChart
                  points={sp.map((r) => ({ label: r.date, value: r.wpm ?? 0, sub: `理解度 ${r.n_correct}/${r.n_q}・${r.n_words} 語` }))}
                  target={engine.S.wpm_target}
                  targetLabel={`目標 ${engine.S.wpm_target} wpm`}
                  unit="wpm"
                />
              ) : (
                <div className="muted">「トレーニング → 速読」で計測すると推移を表示します。</div>
              )}
            </div>
            <div className="card">
              <h3 style={{ marginTop: 0 }}>ディクテーション正答率の推移（10 文ごとの平均）</h3>
              {dc.length > 0 ? (
                <TrendChart
                  points={Array.from({ length: Math.ceil(dc.length / 10) }, (_, i) => {
                    const chunk = dc.slice(i * 10, i * 10 + 10);
                    const acc = chunk.reduce((a, r) => a + r.n_correct, 0) / Math.max(chunk.reduce((a, r) => a + r.n_words, 0), 1);
                    return { label: chunk[chunk.length - 1].date, value: acc * 100, sub: `${chunk.length} 文` };
                  })}
                  target={90}
                  targetLabel="目安 90%"
                  unit="%"
                  yMax={100}
                  color={PALETTE[2]}
                />
              ) : (
                <div className="muted">「トレーニング → ディクテーション」を行うと推移を表示します。</div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 5. 弱点分析 */}
      {tab === 'weak' && (() => {
        if (attempts.length === 0) {
          return <div className="alert alert-info">データがまだ足りません。ドリルを解くと表示されます。</div>;
        }
        const enriched = attempts
          .map((a) => {
            const it = engine.items[a.item_id];
            if (!it) return null;
            return { type: it.type, category: it.category, level: it.level, ok: a.correct === 1 && a.guessed === 0 ? 1 : 0 };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        const availTypes = ITEM_TYPE_ORDER.filter((t) => enriched.some((e) => e.type === t));
        const activeType = weakType === 'all' || availTypes.includes(weakType as ItemTypeKey) ? weakType : 'all';
        const filtered = activeType === 'all' ? enriched : enriched.filter((e) => e.type === activeType);
        const byKey = new Map<string, { k: number; n: number }>();
        for (const r of filtered) {
          const key = activeType === 'all' ? r.type : r.category;
          const prev = byKey.get(key) ?? { k: 0, n: 0 };
          prev.k += r.ok;
          prev.n += 1;
          byKey.set(key, prev);
        }
        const rows = Array.from(byKey.entries())
          .map(([key, { k, n }]) => ({
            label: activeType === 'all' ? ITEM_TYPES[key as ItemTypeKey].label : key,
            mean: (k + 1) / (n + 2),
            lo: betaPPF(0.05, k + 1, n - k + 1),
            hi: betaPPF(0.95, k + 1, n - k + 1),
            detail: `正解 ${k} / 解答 ${n}`,
          }))
          .sort((a, b) => a.mean - b.mean);

        const byLv = new Map<number, { k: number; n: number }>();
        for (const r of filtered) {
          const prev = byLv.get(r.level) ?? { k: 0, n: 0 };
          prev.k += r.ok;
          prev.n += 1;
          byLv.set(r.level, prev);
        }
        const lvRows = Array.from(byLv.entries()).sort((a, b) => a[0] - b[0]);

        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              カテゴリ別の正答率をベータ事後分布 Beta(1+正解, 1+不正解) で推定し、90%信用区間つきで弱い順に並べます。
            </p>
            <div className="field" style={{ maxWidth: 260, marginBottom: 12 }}>
              <label>種類</label>
              <select className="select" value={activeType} onChange={(e) => setWeakType(e.target.value)}>
                <option value="all">(すべての問題)</option>
                {availTypes.map((t) => <option key={t} value={t}>{ITEM_TYPES[t].label}</option>)}
              </select>
            </div>
            <IntervalPlotChart rows={rows} domain={[0, 1]} formatVal={(v) => `${Math.round(v * 100)}%`} xTitle="正答率（事後平均と90%信用区間）" />
            <h3 className="section-title" style={{ marginTop: 18 }}>レベル別の正答率</h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>レベル</th><th>正解</th><th>解答数</th><th>正答率</th></tr>
                </thead>
                <tbody>
                  {lvRows.map(([lv, { k, n }]) => (
                    <tr key={lv}>
                      <td>Lv.{lv}</td>
                      <td>{k}</td>
                      <td>{n}</td>
                      <td>{((100 * k) / n).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* 6. 解答時間 */}
      {tab === 'rt' && (() => {
        if (attempts.length === 0) {
          return <div className="alert alert-info">データがまだ足りません。ドリルを解くと表示されます。</div>;
        }
        const grouped = new Map<ItemTypeKey, number[]>();
        for (const a of attempts) {
          const it = engine.items[a.item_id];
          if (!it) continue;
          const sec = Math.min(a.rt_ms / 1000, 180);
          const arr = grouped.get(it.type) ?? [];
          arr.push(sec);
          grouped.set(it.type, arr);
        }
        const rows = ITEM_TYPE_ORDER.filter((t) => grouped.has(t)).map((t) => {
          const arr = [...grouped.get(t)!].sort((a, b) => a - b);
          const mid = Math.floor(arr.length / 2);
          const median = arr.length % 2 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
          const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
          return {
            type: t,
            label: ITEM_TYPES[t].label,
            median,
            mean,
            min: arr[0],
            max: arr[arr.length - 1],
            count: arr.length,
            target: PACE[t],
          };
        });
        return (
          <div className="card">
            <p className="muted" style={{ marginTop: 0 }}>
              タイプ別の解答時間（1問あたり、180秒で打ち切り）の分布と目標ペースを比較します。
            </p>
            <IntervalPlotChart
              rows={rows.map((r) => ({
                label: r.label,
                mean: r.median,
                lo: r.min,
                hi: r.max,
                prior: r.target,
                detail: `中央値 ${r.median.toFixed(1)}秒 / 平均 ${r.mean.toFixed(1)}秒 (n=${r.count})`,
              }))}
              formatVal={(v) => `${Math.round(v)}秒`}
              xTitle="解答時間（● 中央値 ・ 線 最小〜最大 ・ ｜ 目標ペース）"
            />
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="data-table">
                <thead>
                  <tr><th>種類</th><th>中央値(秒)</th><th>平均(秒)</th><th>解答数</th><th>目標(秒)</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.type}>
                      <td><strong>{r.label}</strong></td>
                      <td>{r.median.toFixed(1)}</td>
                      <td>{r.mean.toFixed(1)}</td>
                      <td>{r.count}</td>
                      <td>{r.target ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="muted" style={{ marginTop: 8 }}>リスニング問題の時間には音声の再生時間が含まれます。</div>
          </div>
        );
      })()}

      {/* 7. 学習時間 */}
      {tab === 'time' && (() => {
        const dates = Object.keys(engine.dayMinutes).sort();
        if (dates.length === 0) {
          return <div className="alert alert-info">学習記録がまだありません。</div>;
        }
        const totals: Record<string, number> = Object.fromEntries(TIME_ORDER.map((g) => [g, 0]));
        const dayRows = dates.map((d) => {
          const vals: Record<string, number> = {};
          let tot = 0;
          for (const [act, mins] of Object.entries(engine.dayMinutes[d])) {
            const g = TIME_GROUP[act] ?? 'その他の学習';
            vals[g] = (vals[g] ?? 0) + mins;
            totals[g] = (totals[g] ?? 0) + mins;
            tot += mins;
          }
          return { date: d, values: vals, total: tot };
        });
        return (
          <div className="card">
            <h3 className="section-title">日別の学習時間</h3>
            <StackedBarChart days={dayRows} groups={TIME_ORDER} />
            <div className="muted" style={{ marginTop: 10 }}>
              {TIME_ORDER.map((g) => `${g}: ${(totals[g] / 60).toFixed(1)}h`).join(' ・ ')} ・ <strong>合計 {engine.totalHours.toFixed(1)}h</strong>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
