import type { AppSettings, CauseKey, ItemTypeKey, PartKey, SkillKey, TrainingKind } from './config';

export type EventTableName = 'attempts' | 'external_logs' | 'study_logs' | 'scores' | 'trainings' | 'tags';
export const EVENT_TABLES: readonly EventTableName[] = [
  'attempts',
  'external_logs',
  'study_logs',
  'scores',
  'trainings',
  'tags',
] as const;

export interface AttemptEvent {
  id: number;
  ts: number; // unix seconds
  item_id: string;
  item_type: ItemTypeKey;
  correct: 0 | 1;
  guessed: 0 | 1;
  rt_ms: number;
  choice: number | null;
  session: string;
}

export interface ExternalLogEvent {
  id: number;
  ts: number;
  part: PartKey;
  correct: number;
  total: number;
  minutes: number;
  note: string;
}

export interface StudyLogEvent {
  id: number;
  ts: number;
  skill: SkillKey;
  minutes: number;
  note: string;
}

export interface ScoreEvent {
  id: number;
  ts: number;
  kind: 'mock' | 'official';
  listening: number;
  reading: number;
  note: string;
}

/** ディクテーション・シャドーイング・速読などのトレーニング 1 回分。 */
export interface TrainingEvent {
  id: number;
  ts: number;
  kind: TrainingKind;
  ref: string; // 素材 ID
  n_words: number; // 素材の語数
  n_correct: number; // 正しく書けた/言えた語数（速読では理解問題の正答数）
  n_q: number; // 速読の理解問題数（その他は 0）
  seconds: number; // 所要時間
  rate: number; // 音声の再生速度（速読では 0）
  detail: string; // JSON 文字列（誤りの内訳など）
}

/** 間違えた問題に付けた失点原因タグ。 */
export interface TagEvent {
  id: number;
  ts: number;
  item_id: string;
  cause: CauseKey;
}

export type AnyEventRow = AttemptEvent | ExternalLogEvent | StudyLogEvent | ScoreEvent | TrainingEvent | TagEvent;

export interface StorePayload {
  version: number;
  nextId: Record<EventTableName, number>;
  settings: Partial<AppSettings>;
  attempts: AttemptEvent[];
  external_logs: ExternalLogEvent[];
  study_logs: StudyLogEvent[];
  scores: ScoreEvent[];
  trainings: TrainingEvent[];
  tags: TagEvent[];
}

const STORAGE_KEY = 'toeic_math_trainer_v1';

function emptyPayload(): StorePayload {
  return {
    version: 1,
    nextId: { attempts: 1, external_logs: 1, study_logs: 1, scores: 1, trainings: 1, tags: 1 },
    settings: {},
    attempts: [],
    external_logs: [],
    study_logs: [],
    scores: [],
    trainings: [],
    tags: [],
  };
}

export class EventStore {
  private data: StorePayload;
  private storageKey: string | null;

  constructor(storageKey: string | null = STORAGE_KEY) {
    this.storageKey = storageKey;
    this.data = this.load();
  }

  private load(): StorePayload {
    if (!this.storageKey || typeof window === 'undefined' || !window.localStorage) {
      return emptyPayload();
    }
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return emptyPayload();
      const parsed = JSON.parse(raw) as Partial<StorePayload>;
      const base = emptyPayload();
      return {
        version: parsed.version ?? 1,
        nextId: { ...base.nextId, ...(parsed.nextId ?? {}) },
        settings: { ...(parsed.settings ?? {}) },
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        external_logs: Array.isArray(parsed.external_logs) ? parsed.external_logs : [],
        study_logs: Array.isArray(parsed.study_logs) ? parsed.study_logs : [],
        scores: Array.isArray(parsed.scores) ? parsed.scores : [],
        trainings: Array.isArray(parsed.trainings) ? parsed.trainings : [],
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      };
    } catch {
      return emptyPayload();
    }
  }

  private save(): void {
    if (!this.storageKey || typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(this.data));
    } catch {
      // ignore quota errors gracefully
    }
  }

  getSettings(): Partial<AppSettings> {
    return { ...this.data.settings };
  }

  setSettings(values: Partial<AppSettings>): void {
    this.data.settings = { ...this.data.settings, ...values };
    this.save();
  }

  insert<T extends EventTableName>(
    table: T,
    row: Omit<StorePayload[T][number], 'id'>
  ): number {
    const id = this.data.nextId[table]++;
    const full = { ...row, id } as StorePayload[T][number];
    (this.data[table] as StorePayload[T][number][]).push(full);
    this.save();
    return id;
  }

  delete(table: EventTableName, rowId: number): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.data[table] = (this.data[table] as any[]).filter((r) => r.id !== rowId) as any;
    this.save();
  }

  rows<T extends EventTableName>(table: T): StorePayload[T] {
    const arr = [...this.data[table]] as StorePayload[T];
    arr.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.id - b.id));
    return arr;
  }

  allEvents(): { table: EventTableName; row: AnyEventRow }[] {
    const order: Record<EventTableName, number> = {
      attempts: 0,
      external_logs: 1,
      study_logs: 2,
      trainings: 3,
      tags: 4,
      scores: 5,
    };
    const out: { table: EventTableName; row: AnyEventRow }[] = [];
    for (const t of EVENT_TABLES) {
      for (const r of this.data[t]) out.push({ table: t, row: r });
    }
    out.sort((a, b) => {
      if (a.row.ts !== b.row.ts) return a.row.ts - b.row.ts;
      if (order[a.table] !== order[b.table]) return order[a.table] - order[b.table];
      return a.row.id - b.row.id;
    });
    return out;
  }

  firstTs(): number | null {
    let min: number | null = null;
    for (const t of EVENT_TABLES) {
      for (const r of this.data[t]) {
        if (min === null || r.ts < min) min = r.ts;
      }
    }
    return min;
  }

  exportJSON(): string {
    return JSON.stringify(this.data, null, 2);
  }

  importJSON(jsonText: string): void {
    const parsed = JSON.parse(jsonText) as Partial<StorePayload>;
    if (!parsed || typeof parsed !== 'object') throw new Error('無効なバックアップデータです');
    const base = emptyPayload();
    const attempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
    const external_logs = Array.isArray(parsed.external_logs) ? parsed.external_logs : [];
    const study_logs = Array.isArray(parsed.study_logs) ? parsed.study_logs : [];
    const scores = Array.isArray(parsed.scores) ? parsed.scores : [];
    const trainings = Array.isArray(parsed.trainings) ? parsed.trainings : [];
    const tags = Array.isArray(parsed.tags) ? parsed.tags : [];
    const maxId = (arr: { id?: number }[]) => arr.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
    this.data = {
      version: 1,
      nextId: {
        attempts: Math.max(parsed.nextId?.attempts ?? 1, maxId(attempts)),
        external_logs: Math.max(parsed.nextId?.external_logs ?? 1, maxId(external_logs)),
        study_logs: Math.max(parsed.nextId?.study_logs ?? 1, maxId(study_logs)),
        scores: Math.max(parsed.nextId?.scores ?? 1, maxId(scores)),
        trainings: Math.max(parsed.nextId?.trainings ?? 1, maxId(trainings)),
        tags: Math.max(parsed.nextId?.tags ?? 1, maxId(tags)),
      },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      attempts,
      external_logs,
      study_logs,
      scores,
      trainings,
      tags,
    };
    this.save();
  }

  resetAll(): void {
    this.data = emptyPayload();
    this.save();
  }
}
