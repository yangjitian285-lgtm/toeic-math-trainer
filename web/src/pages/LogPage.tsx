import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { PARTS, SKILL_LABELS, SKILLS, type PartKey, type SkillKey } from '../math/config';
import { type Engine, todayStr } from '../math/engine';
import type { EventTableName } from '../math/storage';

interface Props {
  engine: Engine;
  onDataChanged: () => void;
}

type LogTab = 'external' | 'scores' | 'study' | 'history';

export function LogPage({ engine, onDataChanged }: Props) {
  const [tab, setTab] = useState<LogTab>('external');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // External form
  const [extDate, setExtDate] = useState(todayStr());
  const [extPart, setExtPart] = useState<PartKey>('P5');
  const [extMin, setExtMin] = useState(20);
  const [extTotal, setExtTotal] = useState(25);
  const [extCorrect, setExtCorrect] = useState(15);
  const [extNote, setExtNote] = useState('');

  // Score form
  const [scDate, setScDate] = useState(todayStr());
  const [scKind, setScKind] = useState<'mock' | 'official'>('mock');
  const [scL, setScL] = useState(230);
  const [scR, setScR] = useState(170);
  const [scNote, setScNote] = useState('');

  // Study form
  const [stDate, setStDate] = useState(todayStr());
  const [stSkill, setStSkill] = useState<SkillKey>('listen_long');
  const [stMin, setStMin] = useState(30);
  const [stNote, setStNote] = useState('');

  // History
  const [histTable, setHistTable] = useState<EventTableName>('external_logs');

  const submitExt = (e: React.FormEvent) => {
    e.preventDefault();
    if (extCorrect > extTotal) {
      setMsg({ kind: 'error', text: '正解数が問題数を超えています。' });
      return;
    }
    const res = engine.addExternal(extDate, extPart, extCorrect, extTotal, extMin, extNote);
    onDataChanged();
    const extra = res ? ` モデルの事前予測正答率は ${Math.round(res.p_pred * 100)}% でした。` : '';
    setMsg({ kind: 'success', text: `記録しました（正答率 ${Math.round((100 * extCorrect) / extTotal)}%）。${extra}` });
    setExtNote('');
  };

  const submitScore = (e: React.FormEvent) => {
    e.preventDefault();
    engine.addScore(scDate, scKind, scL, scR, scNote);
    onDataChanged();
    const k = engine.dashboard().kalman;
    setMsg({
      kind: 'success',
      text: `記録しました（合計 ${scL + scR} 点）。更新後の推定スコア: ${Math.round(k.mean)} ± ${Math.round(1.96 * k.sd)} 点`,
    });
    setScNote('');
  };

  const submitStudy = (e: React.FormEvent) => {
    e.preventDefault();
    engine.addStudy(stDate, stSkill, stMin, stNote);
    onDataChanged();
    setMsg({ kind: 'success', text: '学習時間を記録しました。' });
    setStNote('');
  };

  const histRows = [...engine.store.rows(histTable)].reverse();

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">学習記録・模試スコア</h1>
          <div className="page-caption">
            公式問題集・単語帳・模試スコアも記録すると、能力推定・学習速度・スコア予測に統合されます。過去日付は自動で全モデルを再計算します。
          </div>
        </div>
      </div>

      <div className="tabs">
        {([
          ['external', '📝 問題演習の結果'],
          ['scores', '🏆 模試・公式スコア'],
          ['study', '⏱ 学習時間のみ'],
          ['history', '🗂 履歴・削除'],
        ] as [LogTab, string][]).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={`tab-btn ${tab === k ? 'active' : ''}`}
            onClick={() => {
              setTab(k);
              setMsg(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {msg && <div className={`alert ${msg.kind === 'success' ? 'alert-success' : 'alert-error'}`}>{msg.text}</div>}

      {tab === 'external' && (
        <form className="card" onSubmit={submitExt}>
          <p className="muted" style={{ marginTop: 0 }}>
            公式問題集などを Part 単位で解いたら正解数と所要時間を入力してください（二項観測として IRT をベイズ更新）。
          </p>
          <div className="grid grid-3" style={{ marginBottom: 14 }}>
            <div className="field">
              <label>日付</label>
              <input className="input" type="date" value={extDate} onChange={(e) => setExtDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>Part</label>
              <select className="select" value={extPart} onChange={(e) => setExtPart(e.target.value as PartKey)}>
                {PARTS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
            </div>
            <div className="field">
              <label>所要時間（分）</label>
              <input className="input" type="number" min={1} max={300} value={extMin} onChange={(e) => setExtMin(Number(e.target.value))} required />
            </div>
            <div className="field">
              <label>問題数</label>
              <input className="input" type="number" min={1} max={200} value={extTotal} onChange={(e) => setExtTotal(Number(e.target.value))} required />
            </div>
            <div className="field">
              <label>正解数</label>
              <input className="input" type="number" min={0} max={200} value={extCorrect} onChange={(e) => setExtCorrect(Number(e.target.value))} required />
            </div>
            <div className="field">
              <label>教材メモ</label>
              <input className="input" placeholder="公式問題集10 TEST1 など" value={extNote} onChange={(e) => setExtNote(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn btn-primary">記録する</button>
        </form>
      )}

      {tab === 'scores' && (
        <form className="card" onSubmit={submitScore}>
          <p className="muted" style={{ marginTop: 0 }}>
            公式 TOEIC や模試の換算スコアを入力します。カルマンフィルタが測定誤差（公式 ±30点・模試 ±40点）を考慮して更新します。
          </p>
          <div className="grid grid-4" style={{ marginBottom: 14 }}>
            <div className="field">
              <label>受験日</label>
              <input className="input" type="date" value={scDate} onChange={(e) => setScDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>種類</label>
              <select className="select" value={scKind} onChange={(e) => setScKind(e.target.value as 'mock' | 'official')}>
                <option value="mock">模試</option>
                <option value="official">公式TOEIC</option>
              </select>
            </div>
            <div className="field">
              <label>Listening (5〜495)</label>
              <input className="input" type="number" min={5} max={495} step={5} value={scL} onChange={(e) => setScL(Number(e.target.value))} required />
            </div>
            <div className="field">
              <label>Reading (5〜495)</label>
              <input className="input" type="number" min={5} max={495} step={5} value={scR} onChange={(e) => setScR(Number(e.target.value))} required />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label>メモ</label>
            <input className="input" placeholder="公式問題集10 TEST2 など" value={scNote} onChange={(e) => setScNote(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary">記録する（合計 {scL + scR} 点）</button>
        </form>
      )}

      {tab === 'study' && (
        <form className="card" onSubmit={submitStudy}>
          <p className="muted" style={{ marginTop: 0 }}>
            単語帳・シャドーイング・音読・精読など正誤を伴わない学習時間を記録します（学習速度 λ の推定に使用）。
          </p>
          <div className="grid grid-3" style={{ marginBottom: 14 }}>
            <div className="field">
              <label>日付</label>
              <input className="input" type="date" value={stDate} onChange={(e) => setStDate(e.target.value)} required />
            </div>
            <div className="field">
              <label>スキル</label>
              <select className="select" value={stSkill} onChange={(e) => setStSkill(e.target.value as SkillKey)}>
                {SKILLS.map((k) => <option key={k} value={k}>{SKILL_LABELS[k]}</option>)}
              </select>
            </div>
            <div className="field">
              <label>時間（分）</label>
              <input className="input" type="number" min={1} max={600} value={stMin} onChange={(e) => setStMin(Number(e.target.value))} required />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label>内容メモ</label>
            <input className="input" placeholder="金のフレーズ 1-200 / Part3 シャドーイング 等" value={stNote} onChange={(e) => setStNote(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary">記録する</button>
        </form>
      )}

      {tab === 'history' && (
        <div className="card">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {([
              ['external_logs', '問題演習'],
              ['scores', 'スコア'],
              ['study_logs', '学習時間'],
              ['attempts', 'アプリ内の解答'],
            ] as [EventTableName, string][]).map(([t, label]) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${histTable === t ? 'btn-primary' : ''}`}
                onClick={() => setHistTable(t)}
              >
                {label} ({engine.store.rows(t).length})
              </button>
            ))}
          </div>

          {histRows.length === 0 ? (
            <div className="alert alert-info">記録はまだありません。</div>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>日時</th>
                    <th>内容</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {histRows.slice(0, 100).map((r) => {
                    const dtStr = new Date(r.ts * 1000).toLocaleString('ja-JP', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    let desc = '';
                    if (histTable === 'external_logs') {
                      const e = r as { part: string; correct: number; total: number; minutes: number; note: string };
                      desc = `${e.part} ・ ${e.correct}/${e.total} 問 ・ ${e.minutes}分 ${e.note ? `(${e.note})` : ''}`;
                    } else if (histTable === 'scores') {
                      const s = r as { kind: string; listening: number; reading: number; note: string };
                      desc = `${s.kind === 'official' ? '公式' : '模試'} ・ 合計 ${s.listening + s.reading}点 (L ${s.listening} / R ${s.reading}) ${s.note ? `(${s.note})` : ''}`;
                    } else if (histTable === 'study_logs') {
                      const s = r as { skill: SkillKey; minutes: number; note: string };
                      desc = `${SKILL_LABELS[s.skill]} ・ ${s.minutes}分 ${s.note ? `(${s.note})` : ''}`;
                    } else {
                      const a = r as { item_id: string; item_type: string; correct: number; guessed: number; rt_ms: number };
                      desc = `${a.item_id} (${a.item_type}) ・ ${a.correct && !a.guessed ? '○' : '×'} ・ ${(a.rt_ms / 1000).toFixed(1)}秒`;
                    }
                    return (
                      <tr key={r.id}>
                        <td>{r.id}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{dtStr}</td>
                        <td>{desc}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              engine.deleteEvent(histTable, r.id);
                              onDataChanged();
                              setMsg({ kind: 'success', text: `ID ${r.id} を削除し、全モデルを再計算しました。` });
                            }}
                          >
                            <Trash2 size={13} /> 削除
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
