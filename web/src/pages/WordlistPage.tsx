import { useMemo, useState } from 'react';
import { Download, Volume2 } from 'lucide-react';
import type { Engine } from '../math/engine';
import { speakSegments } from '../utils/tts';

export function WordlistPage({ engine, version }: { engine: Engine; version: number }) {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<string>('all');

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => engine.vocabTable(), [engine, version]);
  const v = engine.vocabEffective(Date.now() / 86400000);
  const levels = useMemo(() => Array.from(new Set(rows.map((r) => r.level))).sort((a, b) => a - b), [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (q && !r.word.toLowerCase().includes(q) && !r.meaning.includes(query.trim())) return false;
      if (levelFilter !== 'all' && r.level !== Number(levelFilter)) return false;
      if (stateFilter !== 'all' && r.state !== stateFilter) return false;
      return true;
    });
  }, [rows, query, levelFilter, stateFilter]);

  const nMastered = rows.filter((r) => r.state === '定着').length;
  const nLearning = rows.filter((r) => r.state === '学習中').length;

  const downloadCsv = () => {
    const header = ['word', 'pos', 'meaning', 'level', 'state', 'p_know', 'stability', 'due', 'lapses', 'example'];
    const esc = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filtered.map((r) =>
        [r.word, r.pos, r.meaning, r.level, r.state, r.p_know.toFixed(3), r.stability?.toFixed(1) ?? '', r.due ?? '', r.lapses, r.example]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wordlist.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">単語帳</h1>
          <div className="page-caption">
            既知確率 = 学習済み語は FSRS の想起確率、未学習語は IRT による既知確率の推定です。
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={downloadCsv}>
          <Download size={14} /> CSV 書き出し
        </button>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="kpi-card">
          <div className="kpi-label">収録語数</div>
          <div className="kpi-value">{rows.length} 語</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">定着（安定度 21日以上）</div>
          <div className="kpi-value">{nMastered} 語</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">学習中</div>
          <div className="kpi-value">{nLearning} 語</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">推定既知語（リスト内）</div>
          <div className="kpi-value">{Math.round(v.known_list)} 語</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="grid grid-3">
          <div className="field">
            <label>検索（英語・日本語）</label>
            <input
              className="input"
              placeholder="例: revenue / 契約"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="field">
            <label>レベル</label>
            <select className="select" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
              <option value="all">すべて</option>
              {levels.map((lv) => <option key={lv} value={lv}>Lv.{lv}</option>)}
            </select>
          </div>
          <div className="field">
            <label>記憶状態</label>
            <select className="select" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
              <option value="all">すべて</option>
              <option value="未学習">未学習</option>
              <option value="学習中">学習中</option>
              <option value="定着">定着</option>
            </select>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="muted" style={{ marginBottom: 8 }}>{filtered.length} 語表示</div>
        <div className="table-wrap" style={{ maxHeight: 540, overflowY: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>音声</th>
                <th>単語</th>
                <th>品詞</th>
                <th>意味</th>
                <th>Lv</th>
                <th>状態</th>
                <th style={{ minWidth: 110 }}>既知確率</th>
                <th>安定度(日)</th>
                <th>次回復習</th>
                <th>例文</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="発音・例文を再生"
                      onClick={() =>
                        speakSegments(
                          [{ text: r.word, voice: 'W', pause: 500 }, ...(r.example ? [{ text: r.example, voice: 'W' }] : [])],
                          engine.S.tts_rate,
                          0,
                          () => {}
                        )
                      }
                    >
                      <Volume2 size={13} />
                    </button>
                  </td>
                  <td><strong>{r.word}</strong></td>
                  <td>{r.pos}</td>
                  <td>{r.meaning}</td>
                  <td>{r.level}</td>
                  <td>
                    <span className={`pill ${r.state === '定着' ? 'pill-green' : r.state === '学習中' ? 'pill-blue' : 'pill-gray'}`}>
                      {r.state}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div className="prog-track" style={{ width: 58 }}>
                        <div className="prog-fill" style={{ width: `${Math.round(r.p_know * 100)}%` }} />
                      </div>
                      <span style={{ fontSize: '0.78rem' }}>{Math.round(r.p_know * 100)}%</span>
                    </div>
                  </td>
                  <td>{r.stability !== null ? r.stability.toFixed(1) : '—'}</td>
                  <td>{r.due ?? '—'}</td>
                  <td style={{ maxWidth: 260, fontSize: '0.8rem', color: 'var(--text-muted)' }}>{r.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
