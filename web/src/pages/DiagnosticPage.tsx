import { useState } from 'react';
import { Play } from 'lucide-react';
import { createDrillSession, DrillRunner, type DrillSessionState } from '../components/DrillRunner';
import { MathFormula } from '../components/MathFormula';
import { DIAG_UNITS, SKILL_LABELS, SKILLS } from '../math/config';
import type { Engine } from '../math/engine';
import { predictWithUncertainty, scoreEquivalent, scoreGradient } from '../math/scoring';

interface Props {
  engine: Engine;
  session: DrillSessionState | null;
  onUpdateSession: (s: DrillSessionState | null) => void;
  onDataChanged: () => void;
}

export function DiagnosticPage({ engine, session, onUpdateSession, onDataChanged }: Props) {
  const [nUnits, setNUnits] = useState(DIAG_UNITS);
  const [warn, setWarn] = useState('');

  if (session) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">実力診断（適応型テスト / CAT）</h1>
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

  const day = Date.now() / 86400000;
  const [theta, variance] = engine.thetaEff(day);
  const [mean, sd] = predictWithUncertainty(theta, variance);
  const grad = scoreGradient(theta);

  const start = () => {
    setWarn('');
    const first = engine.nextDiagUnit(new Set(), Math.floor(Date.now() / 1000));
    if (!first) {
      setWarn('未出題の問題が残っていません。');
      return;
    }
    onUpdateSession(createDrillSession('diag', [first], nUnits));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">実力診断（適応型テスト / CAT）</h1>
          <div className="page-caption">1秒あたりにスコア予測の分散を最も減らす問題を逐次選択し、短時間で現在地を精密測定します。</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <p style={{ marginTop: 0, fontSize: '0.92rem' }}>
          各問題を解くと能力の事後分布がベイズ更新されます。CAT モードでは次式による「1秒あたりのスコア予測分散の減少量」が最大になる未出題ユニットを選びます。
        </p>
        <MathFormula
          block
          tex={String.raw`\Delta\mathrm{Var}[\text{Score}] \approx \frac{(G^\top\Sigma w_i)^2\, I_i}{1 + I_i\, w_i^\top\Sigma w_i}`}
        />
        <div className="muted">
          <MathFormula tex="G" />: スコア感度 ・ <MathFormula tex="\Sigma" />: 能力の事後共分散 ・ <MathFormula tex="w_i" />: 問題 <MathFormula tex="i" /> のスキル重み ・ <MathFormula tex="I_i" />: フィッシャー情報量
        </div>
      </div>

      <div className="grid grid-32">
        <div className="card">
          <h2 className="section-title">現在の不確実性（スキル別）</h2>
          <div className="kpi-card" style={{ marginBottom: 14 }}>
            <div className="kpi-label">現在の推定スコア（練習データ）</div>
            <div className="kpi-value">{Math.round(mean)} 点</div>
            <div className="kpi-sub">95%信用区間 ±{Math.round(1.96 * sd)} 点</div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>スキル</th>
                  <th>スコア換算</th>
                  <th>事後 SD (logit)</th>
                  <th>予測分散への寄与 (点²)</th>
                </tr>
              </thead>
              <tbody>
                {SKILLS.map((k) => (
                  <tr key={k}>
                    <td>{SKILL_LABELS[k]}</td>
                    <td>{Math.round(scoreEquivalent(theta[k]))}</td>
                    <td>{Math.sqrt(variance[k]).toFixed(2)}</td>
                    <td>{Math.round(grad[k] * grad[k] * variance[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <h2 className="section-title">診断の設定</h2>
            <div className="field" style={{ marginTop: 12 }}>
              <label>出題ユニット数: <strong>{nUnits}</strong>（セット問題は1ユニットで複数問）</label>
              <input
                type="range"
                min={5}
                max={40}
                value={nUnits}
                onChange={(e) => setNUnits(Number(e.target.value))}
              />
            </div>
            <p className="muted" style={{ marginTop: 10 }}>
              まだ解いていない問題だけが選ばれ、解答結果は通常の学習履歴・FSRS にもそのまま反映されます。
            </p>
            {warn && <div className="alert alert-warn">{warn}</div>}
          </div>
          <button type="button" className="btn btn-primary" style={{ padding: '12px 18px' }} onClick={start}>
            <Play size={16} /> 診断を開始
          </button>
        </div>
      </div>
    </div>
  );
}
