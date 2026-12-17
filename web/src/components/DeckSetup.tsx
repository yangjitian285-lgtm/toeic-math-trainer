import { useState } from 'react';
import { Play } from 'lucide-react';
import type { DeckKey, StudyItem } from '../core/content';
import type { Engine } from '../core/engine';
import { MODE_LABELS, type CardMode } from './CardSession';

export interface GroupOption {
  key: string;
  label: string;
}

interface Props {
  engine: Engine;
  deck: DeckKey;
  groups: GroupOption[];
  defaultGroups?: string[];
  modes: CardMode[];
  defaultMode?: CardMode;
  /** 新出をグループ間で交互に混ぜる */
  interleave?: boolean;
  title: string;
  description?: React.ReactNode;
  /** rebuild: 同じ条件で次の出題を作り直す（「続けて学習」用） */
  onStart: (items: StudyItem[], mode: CardMode, rebuild: () => StudyItem[]) => void;
  version: number;
}

const SIZES = [10, 20, 30, 50];

export function DeckSetup({ engine, deck, groups, defaultGroups, modes, defaultMode, interleave, title, description, onStart }: Props) {
  const [sel, setSel] = useState<string[]>(defaultGroups ?? groups.map((g) => g.key));
  const [mode, setMode] = useState<CardMode>(defaultMode ?? modes[0]);
  const [size, setSize] = useState(20);
  const [only, setOnly] = useState<'mix' | 'due' | 'new'>('mix');

  const st = engine.stats(deck, sel);
  const newRemaining = engine.newRemaining(deck);
  const build = () =>
    engine.buildQueue({
      deck,
      groups: sel,
      size,
      interleave,
      only: only === 'mix' ? undefined : only,
      newLimit: only === 'new' ? size : undefined,
    });
  const queue = build();

  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));

  return (
    <div className="card">
      <h2 className="section-title">{title}</h2>
      {description && <div className="muted" style={{ marginBottom: 10 }}>{description}</div>}

      {groups.length > 1 && (
        <div className="field">
          <span>範囲（複数選択可）</span>
          <div className="chip-row">
            <button type="button" className="chip" onClick={() => setSel(groups.map((g) => g.key))}>すべて</button>
            <button type="button" className="chip" onClick={() => setSel([])}>解除</button>
            {groups.map((g) => {
              const s = engine.stats(deck, [g.key]);
              return (
                <button key={g.key} type="button" className={`chip ${sel.includes(g.key) ? 'chip-on' : ''}`} onClick={() => toggle(g.key)}>
                  {g.label}
                  <span className="chip-count">
                    {s.mastered}/{s.total}
                    {s.due > 0 ? ` ・復習${s.due}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="form-row">
        <label className="field">
          <span>練習方法</span>
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value as CardMode)}>
            {modes.map((m) => (
              <option key={m} value={m}>{MODE_LABELS[m]}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>出題</span>
          <select className="input" value={only} onChange={(e) => setOnly(e.target.value as typeof only)}>
            <option value="mix">復習 → 新出（おすすめ）</option>
            <option value="due">復習のみ</option>
            <option value="new">新出のみ</option>
          </select>
        </label>
        <label className="field">
          <span>1 回の数</span>
          <select className="input" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="deck-stats">
        <span>選択範囲 {st.total} 項目</span>
        <span>学習済み {st.seen}</span>
        <span>定着 {st.mastered}</span>
        <span className={st.due > 0 ? 'text-warn' : ''}>復習待ち {st.due}</span>
        <span>今日の新出あと {newRemaining}</span>
      </div>

      <button type="button" className="btn btn-primary" disabled={queue.length === 0} onClick={() => onStart(queue, mode, build)}>
        <Play size={16} /> {queue.length > 0 ? `${queue.length} 問スタート` : '出題できる項目がありません'}
      </button>
      {queue.length === 0 && only !== 'new' && st.seen < st.total && (
        <div className="muted" style={{ marginTop: 8, fontSize: '0.85rem' }}>
          今日の新出上限に達しています。「出題: 新出のみ」で続けるか、設定で 1 日の新出数を増やせます。
        </div>
      )}
    </div>
  );
}
