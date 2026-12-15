import { useState } from 'react';
import { Play } from 'lucide-react';
import { createDrillSession, DrillRunner, LETTERS, type DrillSessionState } from '../components/DrillRunner';
import { ITEM_TYPE_ORDER, ITEM_TYPES, type ItemTypeKey } from '../math/config';
import type { Engine } from '../math/engine';

interface Props {
  engine: Engine;
  session: DrillSessionState | null;
  onUpdateSession: (s: DrillSessionState | null) => void;
  onDataChanged: () => void;
}

export function NotebookPage({ engine, session, onUpdateSession, onDataChanged }: Props) {
  const [selectedType, setSelectedType] = useState<string>('all');
  const [onlyLastWrong, setOnlyLastWrong] = useState(false);
  const [count, setCount] = useState(15);

  if (session) {
    return (
      <div>
        <div className="page-header">
          <h1 className="page-title">間違いノート（復習中）</h1>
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

  let rows = engine.mistakes(selectedType === 'all' ? undefined : [selectedType as ItemTypeKey]);
  if (onlyLastWrong) rows = rows.filter((r) => !r.last_correct);

  const startReview = () => {
    const units = engine.buildSession('mistakes', {
      size: count,
      itemIds: rows.map((r) => r.item_id),
      seed: Math.floor(Date.now() / 1000),
    });
    if (units.length > 0) onUpdateSession(createDrillSession('mistakes', units));
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">間違いノート</h1>
          <div className="page-caption">直近不正解 → 誤答率が高い → 想起確率が低い順に自動で弱点を整理します。</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
          <div className="field" style={{ minWidth: 200 }}>
            <label>種類で絞り込み</label>
            <select className="select" value={selectedType} onChange={(e) => setSelectedType(e.target.value)}>
              <option value="all">すべて</option>
              {ITEM_TYPE_ORDER.map((t) => (
                <option key={t} value={t}>{ITEM_TYPES[t].label}</option>
              ))}
            </select>
          </div>
          <label className="toggle-wrap" style={{ paddingBottom: 8 }}>
            <input type="checkbox" checked={onlyLastWrong} onChange={(e) => setOnlyLastWrong(e.target.checked)} />
            直近も不正解のものだけ
          </label>
          {rows.length > 0 && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginLeft: 'auto' }}>
              <div className="field" style={{ width: 90 }}>
                <label>出題数</label>
                <input
                  className="input"
                  type="number"
                  min={5}
                  max={50}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Number(e.target.value)))}
                />
              </div>
              <button type="button" className="btn btn-primary" onClick={startReview}>
                <Play size={14} /> まとめて復習
              </button>
            </div>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="alert alert-info">まだ間違えた問題はありません。ドリルを解くとここに自動で集まります。</div>
      ) : (
        <>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="muted" style={{ marginBottom: 10 }}>{rows.length} 問該当</div>
            <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>直近</th>
                    <th>種類</th>
                    <th>分類</th>
                    <th>Lv</th>
                    <th>誤答/解答</th>
                    <th>想起確率</th>
                    <th>次回復習</th>
                    <th>最終解答日</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.item_id}>
                      <td>
                        <span className={`pill ${r.last_correct ? 'pill-green' : 'pill-red'}`}>
                          {r.last_correct ? '○' : '×'}
                        </span>
                      </td>
                      <td>{ITEM_TYPES[r.type].label.split(' (')[0]}</td>
                      <td>{r.category}</td>
                      <td>{r.level}</td>
                      <td>{r.wrong} / {r.attempts}</td>
                      <td>{r.r_now !== null ? `${Math.round(r.r_now * 100)}%` : '—'}</td>
                      <td>{r.due ?? '—'}</td>
                      <td>{r.last_date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2 className="section-title">解説を読み直す（上位 40 問）</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {rows.slice(0, 40).map((r) => {
                const s = engine.itemSummary(r.item_id);
                return (
                  <details key={r.item_id} style={{ border: '1px solid var(--border)', borderRadius: 9, padding: '9px 13px' }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}>
                      {r.last_correct ? '○' : '×'} [{ITEM_TYPES[r.type].label.split(' (')[0]}] {s.question.slice(0, 65)}
                    </summary>
                    <div style={{ marginTop: 10 }}>
                      {s.context && <div className="passage">{s.context}</div>}
                      <div style={{ fontWeight: 700, marginBottom: 6 }}>{s.question}</div>
                      {s.choices ? (
                        s.choices.map((ch, i) => (
                          <div key={i} style={{ fontSize: '0.88rem', fontWeight: ch === s.answer ? 700 : 400 }}>
                            {ch === s.answer ? '✅' : '・'} ({LETTERS[i]}) {ch}
                          </div>
                        ))
                      ) : (
                        <div><strong>答え:</strong> {s.answer}</div>
                      )}
                      {s.explanation && <div className="alert alert-info" style={{ marginTop: 8 }}>{s.explanation}</div>}
                    </div>
                  </details>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
