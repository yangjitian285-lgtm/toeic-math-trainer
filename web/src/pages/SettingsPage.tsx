import { useRef, useState } from 'react';
import { Download, RefreshCw, Trash2, Upload } from 'lucide-react';
import type { AppSettings } from '../math/config';
import type { Engine } from '../math/engine';
import { EVENT_TABLES } from '../math/storage';

interface Props {
  engine: Engine;
  onDataChanged: () => void;
}

export function SettingsPage({ engine, onDataChanged }: Props) {
  const [form, setForm] = useState<AppSettings>({ ...engine.S });
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const setField = <K extends keyof AppSettings>(key: K, val: AppSettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    engine.updateSettings(form);
    onDataChanged();
    setMsg({ kind: 'success', text: '設定を保存しました（初期状態を変更した場合は全モデルを再計算しました）。' });
  };

  const exportBackup = () => {
    const json = engine.store.exportJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toeic_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsvAll = () => {
    const sections: string[] = [];
    for (const t of EVENT_TABLES) {
      const rows = engine.store.rows(t);
      sections.push(`# ${t} (${rows.length})`);
      if (rows.length > 0) {
        const keys = Object.keys(rows[0]);
        sections.push(keys.join(','));
        for (const r of rows) {
          sections.push(keys.map((k) => `"${String((r as unknown as Record<string, unknown>)[k] ?? '').replace(/"/g, '""')}"`).join(','));
        }
      }
      sections.push('');
    }
    const blob = new Blob(['\uFEFF' + sections.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `toeic_events_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        engine.store.importJSON(String(reader.result));
        engine.rebuild();
        setForm({ ...engine.S });
        onDataChanged();
        setMsg({ kind: 'success', text: 'バックアップを復元し、全モデルを再計算しました。' });
      } catch (err) {
        setMsg({ kind: 'error', text: `復元に失敗しました: ${err instanceof Error ? err.message : String(err)}` });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleReset = () => {
    if (!window.confirm('すべての学習履歴・設定を初期化します。バックアップを取りましたか？')) return;
    engine.store.resetAll();
    engine.rebuild();
    setForm({ ...engine.S });
    onDataChanged();
    setMsg({ kind: 'success', text: 'すべてのデータを初期化しました。' });
  };

  const partKeys: (keyof AppSettings)[] = [
    'part1_session_size',
    'part2_session_size',
    'part3_session_size',
    'part4_session_size',
    'part5_session_size',
    'part6_session_size',
    'part7_session_size',
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">設定・データ</h1>
          <div className="page-caption">学習データはブラウザ内（localStorage）に自動保存されます。JSON でスマホ↔PC 間のバックアップ移行も可能です。</div>
        </div>
      </div>

      {msg && <div className={`alert ${msg.kind === 'success' ? 'alert-success' : 'alert-error'}`}>{msg.text}</div>}

      <form className="card" onSubmit={handleSave} style={{ marginBottom: 16 }}>
        <h2 className="section-title">目標</h2>
        <div className="grid grid-4" style={{ marginBottom: 16 }}>
          <div className="field">
            <label>目標スコア</label>
            <input className="input" type="number" min={10} max={990} step={5} value={form.target_score} onChange={(e) => setField('target_score', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>試験日</label>
            <input className="input" type="date" value={form.exam_date} onChange={(e) => setField('exam_date', e.target.value)} />
          </div>
          <div className="field">
            <label>1日の学習時間（分）</label>
            <input className="input" type="number" min={0} max={600} step={5} value={form.daily_minutes} onChange={(e) => setField('daily_minutes', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>必要時間の基準確率: {Math.round(form.target_prob * 100)}%</label>
            <input type="range" min={0.5} max={0.95} step={0.05} value={form.target_prob} onChange={(e) => setField('target_prob', Number(e.target.value))} />
          </div>
        </div>

        <h2 className="section-title">初期状態（変更すると全データを再計算）</h2>
        <div className="grid grid-3" style={{ marginBottom: 16 }}>
          <div className="field">
            <label>学習開始時のスコア</label>
            <input className="input" type="number" min={10} max={990} step={5} value={form.initial_score} onChange={(e) => setField('initial_score', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>学習開始日</label>
            <input className="input" type="date" value={form.initial_date} onChange={(e) => setField('initial_date', e.target.value)} />
          </div>
          <div className="field">
            <label>TOEIC 必要語彙数の想定</label>
            <input className="input" type="number" min={1000} max={10000} step={500} value={form.n_target_vocab} onChange={(e) => setField('n_target_vocab', Number(e.target.value))} />
          </div>
        </div>

        <h2 className="section-title">学習・出題設定</h2>
        <div className="grid grid-4" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>目標保持率 (FSRS): {Math.round(form.desired_retention * 100)}%</label>
            <input type="range" min={0.8} max={0.97} step={0.01} value={form.desired_retention} onChange={(e) => setField('desired_retention', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>1セッションの新出単語数</label>
            <input className="input" type="number" min={0} max={50} value={form.new_words_per_session} onChange={(e) => setField('new_words_per_session', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>音声の話速: {form.tts_rate.toFixed(2)}x</label>
            <input type="range" min={0.6} max={1.4} step={0.05} value={form.tts_rate} onChange={(e) => setField('tts_rate', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>速読の目標: {form.wpm_target} wpm</label>
            <input type="range" min={80} max={250} step={5} value={form.wpm_target} onChange={(e) => setField('wpm_target', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>単語の瞬発力モード: 制限 {form.vocab_time_limit} 秒</label>
            <input type="range" min={1} max={8} step={0.5} value={form.vocab_time_limit} onChange={(e) => setField('vocab_time_limit', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>記憶の個人化倍率 k（データ分析 → 忘却曲線 で推定・適用）</label>
            <input className="input" type="number" min={0.2} max={5} step={0.05} value={form.fsrs_scale} onChange={(e) => setField('fsrs_scale', Number(e.target.value))} />
          </div>
          <div className="field">
            <label>単語: 1セッションの問題数</label>
            <input className="input" type="number" min={5} max={100} value={form.vocab_session_size} onChange={(e) => setField('vocab_session_size', Number(e.target.value))} />
          </div>
        </div>

        <div className="muted" style={{ marginBottom: 8 }}>Part 別 1セッションの出題数（Part 3/4/6/7 はセット数）</div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', marginBottom: 16 }}>
          {partKeys.map((k, idx) => (
            <div className="field" key={k}>
              <label>Part {idx + 1}</label>
              <input
                className="input"
                type="number"
                min={1}
                max={50}
                value={Number(form[k])}
                onChange={(e) => setField(k, Number(e.target.value))}
              />
            </div>
          ))}
        </div>

        <button type="submit" className="btn btn-primary">設定を保存</button>
      </form>

      <div className="card">
        <h2 className="section-title">バックアップ・データ管理</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          別端末（PC ↔ スマホ）へ引き継ぐ場合は「JSON バックアップ書き出し」したファイルをもう一方の端末で読み込んでください。
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-primary" onClick={exportBackup}>
            <Download size={15} /> JSON バックアップ書き出し
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> JSON から復元
          </button>
          <input ref={fileRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={handleImport} />
          <button type="button" className="btn" onClick={exportCsvAll}>
            <Download size={15} /> 全イベント CSV 書き出し
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              engine.rebuild();
              onDataChanged();
              setMsg({ kind: 'success', text: '全イベントを時系列再生してモデルを再計算しました。' });
            }}
          >
            <RefreshCw size={15} /> モデルを再計算
          </button>
          <button type="button" className="btn btn-danger" onClick={handleReset}>
            <Trash2 size={15} /> データを初期化
          </button>
        </div>
      </div>
    </div>
  );
}
