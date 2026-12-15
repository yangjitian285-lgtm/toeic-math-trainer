import { Headphones, BookOpenText, Timer } from 'lucide-react';
import { createDrillSession, DrillRunner, type DrillSessionState } from '../components/DrillRunner';
import type { Engine } from '../math/engine';

interface Props {
  engine: Engine;
  session: DrillSessionState | null;
  onUpdateSession: (s: DrillSessionState | null) => void;
  onDataChanged: () => void;
}

function fmtMin(sec: number): string {
  return `${Math.floor(sec / 60)} 分 ${Math.round(sec % 60)} 秒`;
}

export function MockPage({ engine, session, onUpdateSession, onDataChanged }: Props) {
  if (session) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">ミニ模試</h1>
        </div>
        <DrillRunner engine={engine} session={session} onUpdateSession={onUpdateSession} onDataChanged={onDataChanged} />
      </div>
    );
  }

  const seed = Math.floor(Date.now() / 60000);
  const planL = engine.buildMock('L', seed);
  const planR = engine.buildMock('R', seed);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">ミニ模試（本番形式）</h1>
          <div className="page-caption">
            本番の約 1/4 の分量を本番と同じルール（音声は 1 回・リーディングは制限時間つき）で解き、Part 別の失点と時間配分を確認します。
          </div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2 className="section-title title-icon">
            <Headphones size={18} /> リスニング
          </h2>
          <p style={{ fontSize: '0.9rem' }}>
            Part 1 ×2・Part 2 ×7・Part 3 ×3 セット・Part 4 ×2 セット（{planL.nQuestions} 問）。
            <strong>音声は 1 回だけ再生</strong>し、Part 3・4 は再生前に設問を先読みします。
          </p>
          <ul className="tight-list">
            <li>Part 2 は冒頭の疑問詞（When / Where / Who…）に全集中</li>
            <li>Part 3・4 は音声が流れる前に 3 問の設問を読み、「誰が・何を・いつ」を頭に置く</li>
            <li>わからない問題は即マークして次の先読みへ（引きずらない）</li>
          </ul>
          <button
            type="button"
            className="btn btn-primary"
            disabled={planL.units.length === 0}
            onClick={() => onUpdateSession(createDrillSession('mock-L', planL.units, null, { mock: 'L' }))}
          >
            リスニング模試を開始
          </button>
        </div>

        <div className="card">
          <h2 className="section-title title-icon">
            <BookOpenText size={18} /> リーディング（制限時間つき）
          </h2>
          <p style={{ fontSize: '0.9rem' }}>
            Part 5 ×8・Part 6 ×1 セット・Part 7 ×3 セット（{planR.nQuestions} 問）。
            制限時間 <strong>{fmtMin(planR.limitSec ?? 0)}</strong>（Part 5: 20 秒 / Part 6: 30 秒 / Part 7: 60 秒 × 問数）。
          </p>
          <ul className="tight-list">
            <li>Part 5 は 1 問 20 秒。迷ったら勘でマークして先へ</li>
            <li>Part 7 は設問を先に読み、答えの根拠がありそうな場所を探す</li>
            <li>時間切れの問題は不正解として集計（本番では必ず塗る）</li>
          </ul>
          <button
            type="button"
            className="btn btn-primary"
            disabled={planR.units.length === 0}
            onClick={() =>
              onUpdateSession(createDrillSession('mock-R', planR.units, null, { mock: 'R', limitSec: planR.limitSec, pace: true }))
            }
          >
            <Timer size={16} /> リーディング模試を開始
          </button>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2 className="section-title">公式問題集・市販模試の結果は「学習記録・模試」へ</h2>
        <p className="muted" style={{ margin: 0 }}>
          アプリ内の問題は公式テストと難易度が等化されていないため、ミニ模試の換算点は参考値です。公式問題集の結果（Part 別の正答数・L/R スコア）を記録すると、
          カルマンフィルタが予測を補正し、配分モデルも更新されます。公式問題集は「1 周目: 本番形式 → 2 周目: 精読・音読 → 3 周目: 時間短縮」の 3 周が定番です。
        </p>
      </div>
    </div>
  );
}
