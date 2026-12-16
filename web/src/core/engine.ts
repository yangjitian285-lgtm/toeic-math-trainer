import { ALL_ITEMS, ITEM_BY_REF, STAGES, type DeckKey, type StageKey, type StudyItem } from './content';
import { cardR, newCard, reviewCard, type Card, type Grade } from './memory';
import { Store, type PracticeKind, type PracticeRow, type ReviewRow, type Settings } from './store';

/** 安定度（想起確率 90% を保てる日数の目安）がこの日数以上なら「定着」とみなす */
export const MASTERED_DAYS = 21;
const REVIEW_MS_CAP = 90_000;
const PRACTICE_S_CAP = 1800;

export const TIME_GROUPS = ['単語', '文法', '例文・フレーズ', '数字・記号', 'リスニング', '発表・質疑'] as const;
export type TimeGroup = (typeof TIME_GROUPS)[number];

const DECK_TIME: Record<DeckKey, TimeGroup> = {
  vocab: '単語',
  grammar: '文法',
  sentence: '例文・フレーズ',
  phrase: '例文・フレーズ',
  reading: '数字・記号',
  qa: '発表・質疑',
};
const PRACTICE_TIME: Record<PracticeKind, TimeGroup> = {
  listening: 'リスニング',
  shadowing: 'リスニング',
  dictation: 'リスニング',
  rehearsal: '発表・質疑',
  speaking: '発表・質疑',
};

// --------------------------------------------------------------------------- 日付ユーティリティ（ローカル時刻）
function pad(n: number): string {
  return String(n).padStart(2, '0');
}
export function dateStr(tsSec: number): string {
  const d = new Date(tsSec * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function nowSec(): number {
  return Date.now() / 1000;
}
export function todayStr(): string {
  return dateStr(nowSec());
}
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n, 12);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}
export function daysBetween(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// --------------------------------------------------------------------------- エンジン
export interface CardState extends Card {
  firstTs: number;
  lastGrade: Grade;
}

export interface DeckStats {
  total: number;
  seen: number;
  learning: number;
  mastered: number;
  due: number;
}

export interface QueueOptions {
  deck: DeckKey;
  groups?: string[];
  size: number;
  /** 新出項目の上限（省略時は 1 日の新出上限の残り） */
  newLimit?: number;
  /** 新出項目をグループ（段階・場面）間で順番に混ぜる */
  interleave?: boolean;
  /** 未学習のみ / 復習のみ */
  only?: 'new' | 'due';
}

/**
 * 学習記録（復習イベント）を時系列で再生して、FSRS のカード状態を再構築する。
 * TOEIC 版のスコア予測モデルは持たず、「忘れる直前に復習する」ことと「段階ごとの定着度」に集中する。
 */
export class Engine {
  readonly store: Store;
  private cards = new Map<string, CardState>();
  private retained = { n: 0, ok: 0 };

  constructor(store: Store = new Store()) {
    this.store = store;
    this.rebuild();
  }

  settings(): Settings {
    return this.store.settings();
  }

  setSettings(values: Partial<Settings>): void {
    this.store.setSettings(values);
    this.rebuild();
  }

  rebuild(): void {
    this.cards.clear();
    this.retained = { n: 0, ok: 0 };
    for (const r of this.store.reviews()) this.apply(r);
  }

  private apply(r: ReviewRow): CardState {
    const now = r.ts / 86400;
    const retention = this.settings().retention;
    const prev = this.cards.get(r.ref);
    let next: CardState;
    if (!prev) {
      next = { ...newCard(r.ref, r.grade, now, retention), firstTs: r.ts, lastGrade: r.grade };
    } else {
      const elapsed = now - prev.last_review;
      if (elapsed >= 0.5) {
        this.retained.n += 1;
        if (r.grade > 1) this.retained.ok += 1;
      }
      const [c] = reviewCard(prev, r.grade, now, retention);
      next = { ...c, firstTs: prev.firstTs, lastGrade: r.grade };
    }
    this.cards.set(r.ref, next);
    return next;
  }

  // ------------------------------------------------------------------ 記録
  review(ref: string, mode: string, grade: Grade, ms: number): CardState {
    const item = ITEM_BY_REF[ref];
    const row = this.store.addReview({
      ts: nowSec(),
      ref,
      deck: item?.deck ?? 'vocab',
      mode,
      grade,
      ms: Math.max(0, Math.min(ms, REVIEW_MS_CAP)),
    });
    return this.apply(row);
  }

  practice(kind: PracticeKind, ref: string, score: number, n: number, seconds: number, detail: Record<string, unknown> = {}): PracticeRow {
    return this.store.addPractice({
      ts: nowSec(),
      kind,
      ref,
      score,
      n,
      seconds: Math.max(0, Math.min(seconds, PRACTICE_S_CAP)),
      detail: JSON.stringify(detail),
    });
  }

  // ------------------------------------------------------------------ カード
  card(ref: string): CardState | undefined {
    return this.cards.get(ref);
  }

  recall(ref: string, now = nowSec()): number | null {
    const c = this.cards.get(ref);
    return c ? cardR(c, now / 86400) : null;
  }

  isDue(ref: string, now = nowSec()): boolean {
    const c = this.cards.get(ref);
    return Boolean(c && c.due <= now / 86400);
  }

  private pool(deck: DeckKey, groups?: string[]): StudyItem[] {
    const g = groups && groups.length > 0 ? new Set(groups) : null;
    return ALL_ITEMS.filter((i) => i.deck === deck && (!g || g.has(i.group)));
  }

  /** 復習期限が来た項目（忘れかけている順） */
  due(deck: DeckKey, groups?: string[], now = nowSec()): StudyItem[] {
    const day = now / 86400;
    return this.pool(deck, groups)
      .filter((i) => {
        const c = this.cards.get(i.ref);
        return c && c.due <= day;
      })
      .sort((a, b) => (this.recall(a.ref, now) ?? 0) - (this.recall(b.ref, now) ?? 0));
  }

  unseen(deck: DeckKey, groups?: string[]): StudyItem[] {
    return this.pool(deck, groups).filter((i) => !this.cards.has(i.ref));
  }

  /** 今日はじめて学習した項目数 */
  newToday(deck?: DeckKey): number {
    const today = todayStr();
    let n = 0;
    for (const c of this.cards.values()) {
      if (dateStr(c.firstTs) !== today) continue;
      if (deck && ITEM_BY_REF[c.item_id]?.deck !== deck) continue;
      n++;
    }
    return n;
  }

  newRemaining(deck: DeckKey): number {
    return Math.max(0, this.settings().newPerDay - this.newToday(deck));
  }

  buildQueue(opts: QueueOptions): StudyItem[] {
    const out: StudyItem[] = [];
    if (opts.only !== 'new') out.push(...this.due(opts.deck, opts.groups).slice(0, opts.size));
    if (opts.only === 'due') return out;
    const room = opts.size - out.length;
    const newCap = Math.min(room, opts.newLimit ?? (opts.only === 'new' ? opts.size : this.newRemaining(opts.deck)));
    if (newCap <= 0) return out;
    const fresh = this.unseen(opts.deck, opts.groups);
    if (!opts.interleave) {
      out.push(...fresh.slice(0, newCap));
      return out;
    }
    // グループ間で 1 つずつ順番に取り出す（基礎と研究語彙を同時並行で進める）
    const byGroup = new Map<string, StudyItem[]>();
    for (const it of fresh) {
      const arr = byGroup.get(it.group) ?? [];
      arr.push(it);
      byGroup.set(it.group, arr);
    }
    const lists = [...byGroup.values()];
    let k = 0;
    while (out.length < opts.size && k < newCap && lists.some((l) => l.length > 0)) {
      for (const l of lists) {
        if (k >= newCap) break;
        const it = l.shift();
        if (it) {
          out.push(it);
          k++;
        }
      }
    }
    return out;
  }

  stats(deck: DeckKey, groups?: string[], now = nowSec()): DeckStats {
    const day = now / 86400;
    const pool = this.pool(deck, groups);
    let seen = 0;
    let mastered = 0;
    let due = 0;
    for (const it of pool) {
      const c = this.cards.get(it.ref);
      if (!c) continue;
      seen++;
      if (c.stability >= MASTERED_DAYS) mastered++;
      if (c.due <= day) due++;
    }
    return { total: pool.length, seen, learning: seen - mastered, mastered, due };
  }

  stageStats(stage: StageKey): DeckStats {
    return this.stats('vocab', [stage]);
  }

  /** 段階の進み具合 0〜1（学習済み 0.4 + 定着 0.6 の重み） */
  stageProgress(stage: StageKey): number {
    const s = this.stageStats(stage);
    return s.total > 0 ? (0.4 * s.seen + 0.6 * s.mastered) / s.total : 0;
  }

  /** 推奨する現在の段階（定着率 50% 未満の最初の研究段階） */
  currentStage(): StageKey {
    for (const st of STAGES) {
      if (st.key === 'basic') continue;
      const s = this.stageStats(st.key);
      if (s.mastered / Math.max(s.total, 1) < 0.5) return st.key;
    }
    return 'paper';
  }

  totalDue(): number {
    const now = nowSec() / 86400;
    let n = 0;
    for (const c of this.cards.values()) if (c.due <= now) n++;
    return n;
  }

  /** 実測の保持率（半日以上空けた復習で思い出せた割合） */
  measuredRetention(): { n: number; rate: number } {
    return { n: this.retained.n, rate: this.retained.n > 0 ? this.retained.ok / this.retained.n : 0 };
  }

  // ------------------------------------------------------------------ 練習の記録
  practices(kind?: PracticeKind, ref?: string): PracticeRow[] {
    return this.store.practices().filter((p) => (!kind || p.kind === kind) && (!ref || p.ref === ref));
  }

  best(kind: PracticeKind, ref: string): number | null {
    const rows = this.practices(kind, ref).filter((r) => r.score >= 0);
    return rows.length ? Math.max(...rows.map((r) => r.score)) : null;
  }

  // ------------------------------------------------------------------ 学習時間
  minutesByDay(): Map<string, Record<TimeGroup, number>> {
    const m = new Map<string, Record<TimeGroup, number>>();
    const add = (ts: number, g: TimeGroup, min: number) => {
      const d = dateStr(ts);
      const rec = m.get(d) ?? (Object.fromEntries(TIME_GROUPS.map((k) => [k, 0])) as Record<TimeGroup, number>);
      rec[g] += min;
      m.set(d, rec);
    };
    for (const r of this.store.reviews()) add(r.ts, DECK_TIME[r.deck] ?? '単語', r.ms / 60000);
    for (const p of this.store.practices()) add(p.ts, PRACTICE_TIME[p.kind] ?? 'リスニング', p.seconds / 60);
    return m;
  }

  todayMinutes(): number {
    const rec = this.minutesByDay().get(todayStr());
    return rec ? Object.values(rec).reduce((a, b) => a + b, 0) : 0;
  }

  totalMinutes(): number {
    let t = 0;
    for (const rec of this.minutesByDay().values()) t += Object.values(rec).reduce((a, b) => a + b, 0);
    return t;
  }

  /** 連続学習日数（今日まだなら昨日までで数える） */
  streak(): number {
    const days = this.minutesByDay();
    let d = todayStr();
    if (!days.has(d)) d = addDays(d, -1);
    let n = 0;
    while (days.has(d)) {
      n++;
      d = addDays(d, -1);
    }
    return n;
  }

  activeDays(): number {
    return this.minutesByDay().size;
  }
}
