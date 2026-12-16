import type { DeckKey, StageKey } from './content';

/** 練習の種類（間隔反復以外の記録） */
export type PracticeKind = 'listening' | 'shadowing' | 'dictation' | 'rehearsal' | 'speaking';

export const PRACTICE_LABELS: Record<PracticeKind, string> = {
  listening: 'リスニング（設問）',
  shadowing: 'シャドーイング',
  dictation: 'ディクテーション',
  rehearsal: '発表の通し練習',
  speaking: '発表・質疑のスピーキング',
};

/** 間隔反復の 1 回分の復習 */
export interface ReviewRow {
  id: number;
  ts: number; // unix 秒
  ref: string;
  deck: DeckKey;
  mode: string;
  grade: 1 | 2 | 3 | 4;
  ms: number; // 所要時間
}

/** リスニング・シャドーイング・発表練習など 1 回分 */
export interface PracticeRow {
  id: number;
  ts: number;
  kind: PracticeKind;
  ref: string;
  score: number; // 0〜1（なければ -1）
  n: number; // 語数・設問数など
  seconds: number;
  detail: string;
}

export interface Settings {
  retention: number;
  newPerDay: number;
  rate: number;
  goalMinutes: number;
  focus: StageKey[];
  talkDate: string; // 発表予定日 YYYY-MM-DD（空なら未設定）
  autoplay: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  retention: 0.9,
  newPerDay: 20,
  rate: 1.0,
  goalMinutes: 30,
  focus: ['basic', 'academic', 'science', 'materials', 'heat', 'am', 'hea', 'charac', 'paper'],
  talkDate: '',
  autoplay: true,
};

interface Payload {
  version: number;
  app: string;
  nextId: { reviews: number; practices: number };
  settings: Partial<Settings>;
  reviews: ReviewRow[];
  practices: PracticeRow[];
  notes: Record<string, string>;
}

export const STORAGE_KEY = 'research_english_v1';
const APP_ID = 'research-english-trainer';

function emptyPayload(): Payload {
  return { version: 1, app: APP_ID, nextId: { reviews: 1, practices: 1 }, settings: {}, reviews: [], practices: [], notes: {} };
}

function sanitize(parsed: Partial<Payload>): Payload {
  const reviews = Array.isArray(parsed.reviews) ? parsed.reviews : [];
  const practices = Array.isArray(parsed.practices) ? parsed.practices : [];
  const maxId = (arr: { id?: number }[]) => arr.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
  return {
    version: 1,
    app: APP_ID,
    nextId: {
      reviews: Math.max(parsed.nextId?.reviews ?? 1, maxId(reviews)),
      practices: Math.max(parsed.nextId?.practices ?? 1, maxId(practices)),
    },
    settings: { ...(parsed.settings ?? {}) },
    reviews,
    practices,
    notes: parsed.notes && typeof parsed.notes === 'object' ? { ...parsed.notes } : {},
  };
}

/** ブラウザ内（localStorage）の学習記録。storageKey=null ならメモリのみ（テスト用）。 */
export class Store {
  private data: Payload;
  private readonly key: string | null;

  constructor(storageKey: string | null = STORAGE_KEY) {
    this.key = storageKey;
    this.data = this.load();
  }

  private load(): Payload {
    if (!this.key || typeof window === 'undefined' || !window.localStorage) return emptyPayload();
    try {
      const raw = window.localStorage.getItem(this.key);
      return raw ? sanitize(JSON.parse(raw) as Partial<Payload>) : emptyPayload();
    } catch {
      return emptyPayload();
    }
  }

  private save(): void {
    if (!this.key || typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      // 容量超過などは無視
    }
  }

  settings(): Settings {
    return { ...DEFAULT_SETTINGS, ...this.data.settings };
  }

  setSettings(values: Partial<Settings>): void {
    this.data.settings = { ...this.data.settings, ...values };
    this.save();
  }

  addReview(row: Omit<ReviewRow, 'id'>): ReviewRow {
    const full = { ...row, id: this.data.nextId.reviews++ };
    this.data.reviews.push(full);
    this.save();
    return full;
  }

  addPractice(row: Omit<PracticeRow, 'id'>): PracticeRow {
    const full = { ...row, id: this.data.nextId.practices++ };
    this.data.practices.push(full);
    this.save();
    return full;
  }

  deletePractice(id: number): void {
    this.data.practices = this.data.practices.filter((r) => r.id !== id);
    this.save();
  }

  reviews(): ReviewRow[] {
    return [...this.data.reviews].sort((a, b) => a.ts - b.ts || a.id - b.id);
  }

  practices(): PracticeRow[] {
    return [...this.data.practices].sort((a, b) => a.ts - b.ts || a.id - b.id);
  }

  note(key: string): string | null {
    return this.data.notes[key] ?? null;
  }

  setNote(key: string, value: string | null): void {
    if (value === null) delete this.data.notes[key];
    else this.data.notes[key] = value;
    this.save();
  }

  exportJSON(): string {
    return JSON.stringify(this.data, null, 2);
  }

  importJSON(text: string): void {
    const parsed = JSON.parse(text) as Partial<Payload>;
    if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.reviews) && !Array.isArray(parsed.practices))) {
      throw new Error('このアプリのバックアップファイルではありません');
    }
    this.data = sanitize(parsed);
    this.save();
  }

  resetAll(): void {
    this.data = emptyPayload();
    this.save();
  }
}
