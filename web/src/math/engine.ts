import {
  CAUSE_LABELS,
  CAUSE_RX,
  DEFAULT_SETTINGS,
  ITEM_A,
  ITEM_SD,
  ITEM_TYPE_ORDER,
  ITEM_TYPES,
  LAMBDA_PRIOR,
  MODEL_OBS_INTERVAL_DAYS,
  OBS_SD,
  PART_BY_KEY,
  PLAN_BLOCK_MIN,
  Q_DAY,
  REVIEW_SHARE_CAP,
  L_TABLE,
  PARTS,
  R_TABLE,
  SKILL_LABELS,
  SKILLS,
  TRAINING_WEIGHTS,
  VAR_CAP,
  type AppSettings,
  type CauseKey,
  type ItemTypeKey,
  type PartKey,
  type SkillKey,
  type TrainingKind,
} from './config';
import {
  loadContent,
  vocabChoices,
  type GraphicTable,
  type Item,
  type PassageBlock,
  type QuestionSet,
  type ScriptLine,
} from './content';
import { ScoreKalman } from './forecast';
import { AbilityModel } from './irt';
import { cardR, gradeFromResponse, newCard, reviewCard, type Card, type Grade } from './memory';
import { fitForgettingScale, type ForgetFit } from './fsrsfit';
import { median, paceModel, type PaceResult } from './pace';
import { gain, learningRates, roundBlocks, thompsonValues, waterFill } from './planner';
import { countWords } from './textdiff';
import {
  interp,
  partAccuracy,
  predictScores,
  predictWithUncertainty,
  scoreGradient,
  sigmoid,
  thetaFromTotal,
} from './scoring';
import { SeededRNG } from './stats';
import {
  EventStore,
  type AnyEventRow,
  type AttemptEvent,
  type EventTableName,
  type ExternalLogEvent,
  type ScoreEvent,
  type StudyLogEvent,
  type TagEvent,
  type TrainingEvent,
} from './storage';

export const ACTIVITY: Record<SkillKey, [string, ItemTypeKey[], TrainingKind | null]> = {
  vocab: ['単語ドリル（1 秒で意味が出なければ NG）/ 市販の単語帳', ['vocab'], null],
  grammar: ['Part 5（本番ペース 20 秒/問）・Part 6', ['part5', 'part6'], null],
  listen_short: ['Part 1・2 音声ドリル → 聞き取れない文をディクテーション', ['part2', 'part1'], 'dictation'],
  listen_long: ['Part 3・4（設問先読み）→ 解いた素材でシャドーイング', ['part3', 'part4'], 'shadowing'],
  reading: ['Part 7 読解（1 問 1 分）+ 速読で wpm を計測', ['part7', 'part6'], 'speed'],
};

/** ディクテーション素材（1 文）。 */
export interface DictationItem {
  ref: string;
  text: string;
  voice: string;
  level: number;
  source: string;
  unit: string | null;
  words: number;
}

/** シャドーイング / 速読の素材（1 セット）。 */
export interface MaterialSet {
  ref: string;
  set_id: string;
  type: ItemTypeKey;
  level: number;
  category: string;
  words: number;
  seen: boolean;
  times: number;
  best: number | null;
  last: string | null;
}

export interface TrainingRow extends TrainingEvent {
  date: string;
  acc: number;
  wpm: number | null;
}

export interface LossRow {
  part: PartKey;
  label: string;
  section: 'L' | 'R';
  n: number;
  acc: number;
  lost: number;
  ptsPerQ: number;
  lostPts: number;
}

export interface MockPlan {
  section: 'L' | 'R';
  units: string[];
  nQuestions: number;
  limitSec: number | null;
}

export function toDay(ts: number): number {
  return ts / 86400.0;
}

export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function localDateStr(ts: number): string {
  return formatLocalDate(new Date(ts * 1000));
}

export function todayStr(): string {
  return formatLocalDate(new Date());
}

export function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function addDaysIso(iso: string, delta: number): string {
  const dt = parseLocalDate(iso);
  dt.setDate(dt.getDate() + delta);
  return formatLocalDate(dt);
}

export function diffDaysIso(laterIso: string, earlierIso: string): number {
  const a = parseLocalDate(laterIso).getTime();
  const b = parseLocalDate(earlierIso).getTime();
  return Math.round((a - b) / 86400000);
}

export function dateTs(iso: string, hour = 0): number {
  const d = parseLocalDate(iso);
  d.setHours(hour, 0, 0, 0);
  return d.getTime() / 1000;
}

export function dateOrdinal(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 719163;
}

export interface SnapshotRow {
  date: string;
  skill: SkillKey;
  mu: number;
  sd: number;
  hours: number;
}

export interface CalibRow {
  kind: 'irt' | 'ext';
  type: string;
  p: number;
  y: number;
  n?: number;
  ts: number;
}

export interface MemLogRow {
  type: ItemTypeKey;
  elapsed: number;
  s: number;
  r: number;
  y: number;
  ts: number;
}

export interface KalmanHistRow {
  date: string;
  mean: number;
  sd: number;
  hours: number;
  kind: 'prior' | 'filter' | 'observe';
}

export interface ScoreObsRow {
  date: string;
  kind: 'mock' | 'official';
  L: number;
  R: number;
  total: number;
  model: number;
}

export interface AttemptFeedback {
  first: boolean;
  p_pred?: number;
  r_pred?: number;
  grade: Grade;
  card: Card;
}

export interface PlanRow {
  skill: SkillKey | 'review';
  label: string;
  activity: string;
  minutes: number;
  value: number | null;
  gain: number | null;
  drills: (ItemTypeKey | 'review')[];
  training: TrainingKind | null;
  note: string;
}

export interface UnitQuestion {
  id: string;
  level: number;
  category: string;
  is_new: boolean;
  r_now: number | null;
  prompt: string;
  choices: string[];
  answer: number;
  explanation: string;
  pos?: string;
  meaning?: string;
  example?: string;
}

export interface UnitData {
  unit: string;
  type: ItemTypeKey;
  questions: UnitQuestion[];
  level: number;
  category: string;
  scene?: string;
  audio_question?: string;
  set_id?: string;
  script?: ScriptLine[];
  graphic?: GraphicTable;
  title?: string;
  passage?: string;
  passages?: PassageBlock[];
}

export interface MistakeRow {
  item_id: string;
  type: ItemTypeKey;
  category: string;
  level: number;
  wrong: number;
  attempts: number;
  last_correct: boolean;
  last_date: string;
  r_now: number | null;
  due: string | null;
}

export interface VocabRow {
  id: string;
  word: string;
  pos: string;
  meaning: string;
  level: number;
  state: '未学習' | '学習中' | '定着';
  p_know: number;
  stability: number | null;
  due: string | null;
  lapses: number;
  example: string;
}

export class Engine {
  store: EventStore;
  items: Record<string, Item>;
  sets: Record<string, QuestionSet>;
  vocabIds: string[];
  S!: AppSettings;
  startDay!: number;
  theta0!: number;
  ability!: AbilityModel;
  cards!: Record<string, Card>;
  seen!: Set<string>;
  hours!: Record<SkillKey, number>;
  totalHours!: number;
  dayMinutes!: Record<string, Record<string, number>>;
  snapshots!: Record<SkillKey, [number, number, number][]>;
  snapshotRows!: SnapshotRow[];
  calib!: CalibRow[];
  memLog!: MemLogRow[];
  kalman!: ScoreKalman;
  kHours!: number;
  kDay!: number;
  kalmanHist!: KalmanHistRow[];
  scoreObs!: ScoreObsRow[];
  lastModelObsDay!: number;
  curDate!: string | null;
  lastTs!: number;
  trainingLog!: TrainingEvent[];
  tagLog!: (TagEvent & { type: ItemTypeKey })[];
  private _dictCache: DictationItem[] | null = null;

  constructor(store?: EventStore) {
    this.store = store ?? new EventStore();
    const loaded = loadContent();
    this.items = loaded.items;
    this.sets = loaded.sets;
    this.vocabIds = Object.values(this.items)
      .filter((it) => it.type === 'vocab')
      .map((it) => it.id);
    this._ensureSettings();
    this.rebuild();
  }

  private _ensureSettings(): void {
    const raw = this.store.getSettings();
    const init: Partial<AppSettings> = {};
    const today = todayStr();
    if (!raw.initial_date) {
      const first = this.store.firstTs();
      init.initial_date = first !== null ? localDateStr(first) : today;
    }
    if (!raw.exam_date) {
      init.exam_date = addDaysIso(today, 120);
    }
    if (Object.keys(init).length > 0) this.store.setSettings(init);
  }

  settings(): AppSettings {
    const raw = this.store.getSettings();
    return { ...DEFAULT_SETTINGS, ...raw };
  }

  updateSettings(values: Partial<AppSettings>): void {
    const heavy: (keyof AppSettings)[] = ['initial_score', 'initial_date', 'desired_retention', 'n_target_vocab', 'fsrs_scale'];
    const old = this.settings();
    this.store.setSettings(values);
    const needsRebuild = heavy.some((k) => k in values && String(old[k]) !== String(values[k]));
    if (needsRebuild) this.rebuild();
    else this.S = this.settings();
  }

  rebuild(): void {
    this._ensureSettings();
    const s = (this.S = this.settings());
    this.startDay = toDay(dateTs(s.initial_date));
    this.theta0 = thetaFromTotal(s.initial_score);
    this.ability = new AbilityModel(s.initial_score, this.startDay);
    this.cards = {};
    this.seen = new Set();
    this.hours = { vocab: 0, grammar: 0, listen_short: 0, listen_long: 0, reading: 0 };
    this.totalHours = 0;
    this.dayMinutes = {};
    this.snapshots = { vocab: [], grammar: [], listen_short: [], listen_long: [], reading: [] };
    this.snapshotRows = [];
    this.calib = [];
    this.memLog = [];
    this.kalman = new ScoreKalman(s.initial_score);
    this.kHours = 0;
    this.kDay = this.startDay;
    this.kalmanHist = [
      { date: s.initial_date, mean: this.kalman.s, sd: this.kalman.sd(), hours: 0, kind: 'prior' },
    ];
    this.scoreObs = [];
    this.lastModelObsDay = this.startDay;
    this.curDate = null;
    this.lastTs = 0;
    this.trainingLog = [];
    this.tagLog = [];

    for (const { table, row } of this.store.allEvents()) {
      this._apply(table, row);
    }
  }

  private _apply(table: EventTableName, row: AnyEventRow): AttemptFeedback | { p_pred: number } | null {
    const ts = row.ts;
    this._advance(ts);
    this.lastTs = Math.max(this.lastTs, ts);
    const day = toDay(ts);
    if (table === 'attempts') return this._applyAttempt(row as AttemptEvent, day);
    if (table === 'external_logs') return this._applyExternal(row as ExternalLogEvent, day);
    if (table === 'study_logs') {
      const r = row as StudyLogEvent;
      this._addTime({ [r.skill]: 1.0 }, r.minutes, 'study', ts);
      return null;
    }
    if (table === 'scores') {
      this._applyScore(row as ScoreEvent, day);
      return null;
    }
    if (table === 'trainings') {
      const r = row as TrainingEvent;
      this.trainingLog.push(r);
      this._addTime(TRAINING_WEIGHTS[r.kind] ?? { reading: 1 }, r.seconds / 60, r.kind, ts);
      return null;
    }
    if (table === 'tags') {
      const r = row as TagEvent;
      const it = this.items[r.item_id];
      if (it) this.tagLog.push({ ...r, type: it.type });
      return null;
    }
    return null;
  }

  private _advance(ts: number): void {
    const d = localDateStr(ts);
    if (this.curDate !== null && d !== this.curDate) {
      this._closeDay(this.curDate);
    }
    this.curDate = d;
  }

  private _closeDay(d: string): void {
    const dayEnd = toDay(dateTs(addDaysIso(d, 1)));
    const [theta, variance] = this.thetaEff(dayEnd);
    for (const k of SKILLS) {
      this.snapshots[k].push([this.hours[k], theta[k], variance[k]]);
      this.snapshotRows.push({
        date: d,
        skill: k,
        mu: theta[k],
        sd: Math.sqrt(variance[k]),
        hours: this.hours[k],
      });
    }
    this._kalmanTo(dayEnd);
    if (dayEnd - this.lastModelObsDay >= MODEL_OBS_INTERVAL_DAYS && this.totalHours > 0) {
      const pred = this.modelPrediction(dayEnd);
      this.kalman.update(pred.total_corrected, OBS_SD.model);
      this.lastModelObsDay = dayEnd;
    }
    this.kalmanHist.push({
      date: d,
      mean: this.kalman.s,
      sd: this.kalman.sd(),
      hours: this.totalHours,
      kind: 'filter',
    });
  }

  private _kalmanTo(day: number): void {
    this.kalman.predict(this.totalHours - this.kHours, Math.max(day - this.kDay, 0));
    this.kHours = this.totalHours;
    this.kDay = Math.max(day, this.kDay);
  }

  private _addTime(weights: Partial<Record<SkillKey, number>>, minutes: number, activity: string, ts: number): void {
    const entries = Object.entries(weights) as [SkillKey, number][];
    const wsum = entries.reduce((a, [, w]) => a + w, 0) || 1.0;
    for (const [k, w] of entries) {
      this.hours[k] += (minutes / 60.0) * (w / wsum);
    }
    this.totalHours += minutes / 60.0;
    const d = localDateStr(ts);
    if (!this.dayMinutes[d]) this.dayMinutes[d] = {};
    this.dayMinutes[d][activity] = (this.dayMinutes[d][activity] ?? 0) + minutes;
  }

  private _applyAttempt(row: AttemptEvent, day: number): AttemptFeedback | null {
    const it = this.items[row.item_id];
    if (!it) return null;
    const t = ITEM_TYPES[it.type];
    const rt = row.rt_ms / 1000.0;
    this._addTime(it.weights, (Math.min(rt, t.cap_s) + t.overhead_s) / 60.0, it.type, row.ts);
    const correct = Boolean(row.correct);
    const guessed = Boolean(row.guessed);
    const y = correct && !guessed ? 1 : 0;

    let first = false;
    let p_pred: number | undefined;
    let r_pred: number | undefined;

    if (!this.seen.has(it.id)) {
      this.seen.add(it.id);
      const p = this.ability.update(it.weights, it.b, it.a, it.c, y, 1, day);
      this.calib.push({ kind: 'irt', type: it.type, p, y: correct ? 1 : 0, ts: row.ts });
      first = true;
      p_pred = p;
    }

    const grade = gradeFromResponse(correct, guessed, rt, t.fast_s, t.slow_s);
    const ret = this.S.desired_retention;
    const card = this.cards[it.id];
    if (!card) {
      this.cards[it.id] = newCard(it.id, grade, day, ret, this.S.fsrs_scale);
    } else {
      const elapsed = day - card.last_review;
      const [updated, r] = reviewCard(card, grade, day, ret, this.S.fsrs_scale);
      if (elapsed >= 0.5) {
        this.memLog.push({ type: it.type, elapsed, s: card.stability, r, y, ts: row.ts });
        r_pred = r;
      }
      this.cards[it.id] = updated;
    }

    return { first, p_pred, r_pred, grade, card: this.cards[it.id] };
  }

  private _applyExternal(row: ExternalLogEvent, day: number): { p_pred: number } {
    const part = PART_BY_KEY[row.part];
    const aEff = ITEM_A / Math.sqrt(1 + (Math.PI * ITEM_A * ITEM_A * ITEM_SD * ITEM_SD) / 8);
    const p = this.ability.update(part.weights, part.mu, aEff, part.c, row.correct, row.total, day);
    this.calib.push({
      kind: 'ext',
      type: part.key,
      p,
      y: row.correct / Math.max(row.total, 1),
      n: row.total,
      ts: row.ts,
    });
    this._addTime(part.weights, row.minutes, 'external', row.ts);
    return { p_pred: p };
  }

  private _applyScore(row: ScoreEvent, day: number): void {
    this._kalmanTo(day);
    const total = row.listening + row.reading;
    const model = this.modelPrediction(day).total;
    this.kalman.update(total, OBS_SD[row.kind] ?? OBS_SD.mock);
    const d = localDateStr(row.ts);
    this.scoreObs.push({ date: d, kind: row.kind, L: row.listening, R: row.reading, total, model });
    this.kalmanHist.push({
      date: d,
      mean: this.kalman.s,
      sd: this.kalman.sd(),
      hours: this.totalHours,
      kind: 'observe',
    });
  }

  // ------------------------------------------------------------------ derived state
  varNow(day: number): Record<SkillKey, number> {
    const out = {} as Record<SkillKey, number>;
    for (const k of SKILLS) {
      const b = this.ability.beliefs[k];
      out[k] = Math.min(b.var + Q_DAY * Math.max(day - b.last_day, 0), VAR_CAP);
    }
    return out;
  }

  vocabEffective(day: number): {
    theta_eff: number;
    theta_meas: number;
    known_list: number;
    n_list: number;
    coverage: number;
    est_vocab: number;
  } {
    const th = this.ability.beliefs.vocab.mu;
    const items = this.vocabIds.map((i) => this.items[i]);
    if (items.length === 0) {
      return { theta_eff: th, theta_meas: th, known_list: 0, n_list: 0, coverage: 0, est_vocab: 0 };
    }
    const bg = items.map((it) => sigmoid(it.a * (th - it.b)));
    const known = items.map((it, idx) => (this.cards[it.id] ? cardR(this.cards[it.id], day, this.S.fsrs_scale) : bg[idx]));
    const n = items.length;
    const share = Math.min(n / Math.max(this.S.n_target_vocab, n), 1.0);
    const knownSum = known.reduce((a, b) => a + b, 0);
    const bgSum = bg.reduce((a, b) => a + b, 0);
    const cov = (share * knownSum) / n + ((1 - share) * bgSum) / n;

    let lo = -8.0;
    let hi = 8.0;
    for (let iter = 0; iter < 50; iter++) {
      const mid = (lo + hi) / 2;
      let sum = 0;
      for (const it of items) sum += sigmoid(it.a * (mid - it.b));
      if (sum / n < cov) lo = mid;
      else hi = mid;
    }
    return {
      theta_eff: (lo + hi) / 2,
      theta_meas: th,
      known_list: knownSum,
      n_list: n,
      coverage: cov,
      est_vocab: cov * this.S.n_target_vocab,
    };
  }

  thetaEff(day: number): [Record<SkillKey, number>, Record<SkillKey, number>] {
    const mu = this.ability.mu();
    mu.vocab = this.vocabEffective(day).theta_eff;
    return [mu, this.varNow(day)];
  }

  modelBias(): number {
    if (this.scoreObs.length === 0) return 0;
    const diff = this.scoreObs.reduce((acc, o) => acc + (o.total - o.model), 0);
    return diff / (this.scoreObs.length + 2);
  }

  modelPrediction(day: number): {
    total: number;
    sd: number;
    bias: number;
    total_corrected: number;
    L: number;
    R: number;
  } {
    const [theta, variance] = this.thetaEff(day);
    const [mean, sd] = predictWithUncertainty(theta, variance);
    const sc = predictScores(theta);
    const bias = this.modelBias();
    return { total: mean, sd, bias, total_corrected: mean + bias, L: sc.L, R: sc.R };
  }

  dueCounts(day: number): Record<ItemTypeKey, number> {
    const out = Object.fromEntries(ITEM_TYPE_ORDER.map((t) => [t, 0])) as Record<ItemTypeKey, number>;
    for (const [iid, c] of Object.entries(this.cards)) {
      const it = this.items[iid];
      if (it && c.due <= day) out[it.type] += 1;
    }
    return out;
  }

  learningRatePosteriors(day: number): Record<SkillKey, [number, number]> {
    const [theta, variance] = this.thetaEff(day);
    const snaps = {} as Record<SkillKey, [number, number, number][]>;
    for (const k of SKILLS) {
      snaps[k] = [...this.snapshots[k], [this.hours[k], theta[k], variance[k]]];
    }
    return learningRates(snaps, this.theta0);
  }

  currentKalman(day: number): ScoreKalman {
    const k = this.kalman.clone();
    k.predict(this.totalHours - this.kHours, Math.max(day - this.kDay, 0));
    return k;
  }

  dashboard() {
    const now = Date.now() / 1000;
    const day = toDay(now);
    const today = localDateStr(now);
    const s = this.S;
    const [theta, variance] = this.thetaEff(day);
    const model = this.modelPrediction(day);
    const kal = this.currentKalman(day);
    const daysLeft = Math.max(diffDaysIso(s.exam_date, today), 0);
    const hPerDay = s.daily_minutes / 60.0;
    const examFc = kal.forecast(hPerDay * daysLeft, daysLeft);
    const pReach = kal.probReach(s.target_score, hPerDay * daysLeft, daysLeft);
    const req = kal.requiredMinutesPerDay(s.target_score, daysLeft, s.target_prob);

    const step = Math.max(1, Math.floor(daysLeft / 60));
    const ds: number[] = [];
    for (let d = 0; d <= daysLeft; d += step) ds.push(d);
    if (ds[ds.length - 1] !== daysLeft) ds.push(daysLeft);
    const curve = ds.map((d) => {
      const fc = kal.forecast(hPerDay * d, d);
      return { date: addDaysIso(today, d), mean: fc.median, lo: fc.lo, hi: fc.hi };
    });

    const [gPts, gSd] = kal.gPoints();
    let streak = 0;
    let dCursor = this.dayMinutes[today] ? today : addDaysIso(today, -1);
    while (
      this.dayMinutes[dCursor] &&
      Object.values(this.dayMinutes[dCursor]).reduce((a, b) => a + b, 0) > 0
    ) {
      streak += 1;
      dCursor = addDaysIso(dCursor, -1);
    }

    const todayMin = this.dayMinutes[today]
      ? Object.values(this.dayMinutes[today]).reduce((a, b) => a + b, 0)
      : 0;

    return {
      theta,
      var: variance,
      model,
      parts: partAccuracy(theta),
      kalman: {
        mean: kal.s,
        sd: kal.sd(),
        g: gPts,
        g_sd: gSd,
        hours_to_target: kal.hoursToTarget(s.target_score),
      },
      exam: s.exam_date,
      days_left: daysLeft,
      exam_fc: examFc,
      p_reach: pReach,
      required_min: req,
      curve,
      history: [...this.kalmanHist],
      observations: [...this.scoreObs],
      total_hours: this.totalHours,
      today_min: todayMin,
      streak,
      due: this.dueCounts(day),
      vocab: this.vocabEffective(day),
    };
  }

  planToday(minutes?: number, explore = false) {
    const now = Date.now() / 1000;
    const day = toDay(now);
    const total = minutes ?? this.S.daily_minutes;
    const due = this.dueCounts(day);
    let reviewNeed = 0;
    for (const t of ITEM_TYPE_ORDER) reviewNeed += (due[t] * ITEM_TYPES[t].review_sec) / 60.0;
    const remaining = this.remainingNew();
    let reviewMin = Math.min(reviewNeed, REVIEW_SHARE_CAP * total);
    reviewMin = reviewMin > 0 ? Math.ceil(reviewMin / PLAN_BLOCK_MIN) * PLAN_BLOCK_MIN : 0;
    const free = Math.max(total - reviewMin, 0);
    const [theta] = this.thetaEff(day);
    const grad = scoreGradient(theta);
    const rates = this.learningRatePosteriors(day);
    const meanVals = {} as Record<SkillKey, number>;
    for (const k of SKILLS) meanVals[k] = Math.max(grad[k], 0) * rates[k][0];
    const seed = dateOrdinal(localDateStr(now));
    const tsVals = thompsonValues(grad, rates, seed);
    const alloc = waterFill(explore ? tsVals : meanVals, free);
    const blocks = roundBlocks(alloc, Math.floor(free));

    const rows: PlanRow[] = [];
    if (reviewMin > 0) {
      const detail = ITEM_TYPE_ORDER.filter((t) => due[t] > 0)
        .map((t) => `${t === 'vocab' ? '単語' : ITEM_TYPES[t].part} ${due[t]}`)
        .join(' / ');
      rows.push({
        skill: 'review',
        label: 'SRS 復習 (期限到来)',
        activity: `${detail} 問`,
        minutes: reviewMin,
        value: null,
        gain: null,
        drills: ['review'],
        training: null,
        note: '',
      });
    }
    const sortedSkills = [...SKILLS].sort((a, b) => blocks[b] - blocks[a]);
    for (const k of sortedSkills) {
      if (blocks[k] <= 0) continue;
      const [activity, drills, training] = ACTIVITY[k];
      const avail = drills.filter((d) => remaining[d] > 0 || due[d] > 0);
      const note =
        avail.length > 0 ? '' : 'アプリ内の未出題が尽きました → 公式問題集を解いて「学習記録」に入力';
      rows.push({
        skill: k,
        label: SKILL_LABELS[k],
        activity,
        minutes: blocks[k],
        value: meanVals[k],
        gain: gain(meanVals[k], blocks[k]),
        drills: avail.length > 0 ? avail : drills,
        training,
        note,
      });
    }

    return {
      rows,
      total,
      review_min: reviewMin,
      free,
      grad,
      rates,
      mean_vals: meanVals,
      thompson: tsVals,
      alloc,
      explore,
      expected_gain: rows.reduce((a, r) => a + (r.gain ?? 0), 0),
    };
  }

  // ------------------------------------------------------------------ sessions
  unitItems(unit: string): Item[] {
    const idx = unit.indexOf(':');
    const kind = unit.slice(0, idx);
    const key = unit.slice(idx + 1);
    if (kind === 'i') return this.items[key] ? [this.items[key]] : [];
    const st = this.sets[key];
    return st ? st.item_ids.map((id) => this.items[id]).filter(Boolean) : [];
  }

  private _unitOf(it: Item): string {
    return it.set_id ? `s:${it.set_id}` : `i:${it.id}`;
  }

  private _allUnits(typ: ItemTypeKey): string[] {
    if (ITEM_TYPES[typ].is_set) {
      return Object.values(this.sets)
        .filter((st) => st.type === typ)
        .map((st) => `s:${st.id}`);
    }
    return Object.values(this.items)
      .filter((it) => it.type === typ)
      .map((it) => `i:${it.id}`);
  }

  private _unitMinR(unit: string, day: number): number | null {
    const rs = this.unitItems(unit)
      .filter((it) => this.cards[it.id])
      .map((it) => cardR(this.cards[it.id], day, this.S.fsrs_scale));
    return rs.length > 0 ? Math.min(...rs) : null;
  }

  private _unitDue(unit: string, day: number): boolean {
    return this.unitItems(unit).some((it) => this.cards[it.id] && this.cards[it.id].due <= day);
  }

  private _unitNew(unit: string): boolean {
    return this.unitItems(unit).every((it) => !this.seen.has(it.id));
  }

  remainingNew(): Record<ItemTypeKey, number> {
    const out = {} as Record<ItemTypeKey, number>;
    for (const t of ITEM_TYPE_ORDER) {
      out[t] = this._allUnits(t).filter((u) => this._unitNew(u)).length;
    }
    return out;
  }

  dueUnits(day: number): Record<ItemTypeKey, number> {
    const out = {} as Record<ItemTypeKey, number>;
    for (const t of ITEM_TYPE_ORDER) {
      out[t] = this._allUnits(t).filter((u) => this._unitDue(u, day)).length;
    }
    return out;
  }

  buildSession(
    mode: ItemTypeKey | 'review' | 'mistakes',
    opts?: { size?: number; newLimit?: number; seed?: number; itemIds?: string[] }
  ): string[] {
    const day = toDay(Date.now() / 1000);
    const rng = new SeededRNG(opts?.seed ?? Math.floor(Math.random() * 1e9));

    if (mode === 'mistakes') {
      const units: string[] = [];
      for (const iid of opts?.itemIds ?? []) {
        const it = this.items[iid];
        if (it) {
          const u = this._unitOf(it);
          if (!units.includes(u)) units.push(u);
        }
      }
      rng.shuffle(units);
      return units.slice(0, opts?.size ?? 30);
    }

    const types: ItemTypeKey[] = mode === 'review' ? [...ITEM_TYPE_ORDER] : [mode];
    const defaultSize =
      mode === 'review'
        ? 40
        : (this.S[`${mode}_session_size` as keyof AppSettings] as number);
    const size = opts?.size ?? defaultSize;
    const cand = types.flatMap((t) => this._allUnits(t));

    const due = cand
      .filter((u) => this._unitDue(u, day))
      .map((u) => ({ r: this._unitMinR(u, day) ?? 0, u }))
      .sort((a, b) => a.r - b.r);

    let chosen = due.slice(0, size).map((x) => x.u);

    if (mode !== 'review') {
      let nNew = size - chosen.length;
      if (mode === 'vocab') {
        nNew = Math.min(nNew, opts?.newLimit ?? this.S.new_words_per_session);
      }
      const target = mode === 'vocab' ? 0.5 : 0.65;
      const unseen = cand
        .filter((u) => this._unitNew(u))
        .map((u) => {
          const its = this.unitItems(u);
          let p: number;
          if (mode === 'vocab') {
            const [m] = this.ability.composite(its[0].weights);
            p = sigmoid(its[0].a * (m - its[0].b));
          } else {
            p = its.reduce((a, it) => a + this.ability.predict(it.weights, it.b, it.a, it.c), 0) / its.length;
          }
          return { key: Math.abs(p - target) + rng.next() * 0.08, u };
        })
        .sort((a, b) => a.key - b.key);

      chosen = [...chosen, ...unseen.slice(0, Math.max(nNew, 0)).map((x) => x.u)];
      if (chosen.length === 0) {
        const rest = cand
          .map((u) => ({ r: this._unitMinR(u, day) ?? 0, u }))
          .sort((a, b) => a.r - b.r);
        chosen = rest.slice(0, size).map((x) => x.u);
      }
    }

    rng.shuffle(chosen);
    return chosen;
  }

  nextDiagUnit(exclude: Set<string>, seed: number): string | null {
    const day = toDay(Date.now() / 1000);
    const rng = new SeededRNG(seed);
    const [theta, variance] = this.thetaEff(day);
    const grad = scoreGradient(theta);
    let best: string | null = null;
    let bestVal = -1;

    for (const typ of ITEM_TYPE_ORDER) {
      for (const u of this._allUnits(typ)) {
        if (exclude.has(u) || !this._unitNew(u)) continue;
        const its = this.unitItems(u);
        let red = 0;
        for (const it of its) {
          const [m, s2] = this.ability.composite(it.weights);
          const ps = sigmoid(it.a * (m - it.b));
          const p = it.c + (1 - it.c) * ps;
          const dp = (1 - it.c) * it.a * ps * (1 - ps);
          const info = (dp * dp) / (p * (1 - p));
          let gsw = 0;
          for (const [k, w] of Object.entries(it.weights) as [SkillKey, number][]) {
            gsw += grad[k] * variance[k] * w;
          }
          red += (gsw * gsw * info) / (1 + info * s2);
        }
        const secs = ITEM_TYPES[typ].review_sec * its.length;
        const val = (red / secs) * (1 + 0.1 * rng.next());
        if (val > bestVal) {
          best = u;
          bestVal = val;
        }
      }
    }
    return best;
  }

  unit(unit: string, seed: number): UnitData {
    const rng = new SeededRNG(seed);
    const day = toDay(Date.now() / 1000);
    const its = this.unitItems(unit);
    const typ = its[0].type;
    const qs: UnitQuestion[] = [];

    for (const it of its) {
      const card = this.cards[it.id];
      const base = {
        id: it.id,
        level: it.level,
        category: it.category,
        is_new: !this.seen.has(it.id),
        r_now: card ? cardR(card, day, this.S.fsrs_scale) : null,
      };
      if (typ === 'vocab') {
        const [choices, ans] = vocabChoices(it, this.items, rng);
        qs.push({
          ...base,
          prompt: it.data.word,
          choices,
          answer: ans,
          explanation: '',
          pos: it.data.pos,
          meaning: it.data.meaning,
          example: it.data.example ?? '',
        });
        continue;
      }
      const rawChoices: string[] = it.data.choices;
      const order = rawChoices.map((_, i) => i);
      if (typ !== 'part1' && typ !== 'part2' && !(typ === 'part7' && rawChoices[0].startsWith('['))) {
        rng.shuffle(order);
      }
      const choices = order.map((i) => rawChoices[i]);
      qs.push({
        ...base,
        prompt: it.data.question || it.data.q || '',
        choices,
        answer: order.indexOf(Number(it.data.answer)),
        explanation: it.data.explanation || '',
      });
    }

    const out: UnitData = {
      unit,
      type: typ,
      questions: qs,
      level: its[0].level,
      category: its[0].category,
    };
    if (typ === 'part1') out.scene = its[0].data.scene;
    if (typ === 'part2') out.audio_question = its[0].data.question;
    if (its[0].set_id) {
      const st = this.sets[its[0].set_id];
      out.set_id = st.id;
      out.script = st.script;
      out.graphic = st.graphic;
      out.title = st.title;
      out.passage = st.passage;
      out.passages = st.passages;
    }
    return out;
  }

  // ------------------------------------------------------------------ notebook / wordlist
  mistakes(types?: ItemTypeKey[]): MistakeRow[] {
    const last: Record<string, AttemptEvent> = {};
    const wrongN: Record<string, number> = {};
    const totalN: Record<string, number> = {};
    for (const r of this.store.rows('attempts')) {
      totalN[r.item_id] = (totalN[r.item_id] ?? 0) + 1;
      if (!r.correct || r.guessed) wrongN[r.item_id] = (wrongN[r.item_id] ?? 0) + 1;
      last[r.item_id] = r;
    }
    const day = toDay(Date.now() / 1000);
    const out: MistakeRow[] = [];
    for (const [iid, nWrong] of Object.entries(wrongN)) {
      const it = this.items[iid];
      if (!it || (types && types.length > 0 && !types.includes(it.type))) continue;
      const lr = last[iid];
      const card = this.cards[iid];
      out.push({
        item_id: iid,
        type: it.type,
        category: it.category,
        level: it.level,
        wrong: nWrong,
        attempts: totalN[iid],
        last_correct: Boolean(lr.correct && !lr.guessed),
        last_date: localDateStr(lr.ts),
        r_now: card ? cardR(card, day, this.S.fsrs_scale) : null,
        due: card ? localDateStr(card.due * 86400) : null,
      });
    }
    out.sort((a, b) => {
      if (a.last_correct !== b.last_correct) return a.last_correct ? 1 : -1;
      const rateDiff = b.wrong / b.attempts - a.wrong / a.attempts;
      if (Math.abs(rateDiff) > 1e-9) return rateDiff;
      return (a.r_now ?? 0) - (b.r_now ?? 0);
    });
    return out;
  }

  itemSummary(iid: string): {
    question: string;
    answer: string;
    explanation: string;
    context?: string;
    choices?: string[];
  } {
    const it = this.items[iid];
    const d = it.data;
    if (it.type === 'vocab') {
      return {
        question: `${d.word} (${d.pos})`,
        answer: d.meaning,
        explanation: d.example ?? '',
      };
    }
    let context = '';
    if (it.set_id) {
      const st = this.sets[it.set_id];
      if (st.script) context = st.script.map((x) => `${x.speaker}: ${x.text}`).join('\n');
      else if (st.passage) context = st.passage;
      else if (st.passages) context = st.passages.map((p) => `${p.title}\n${p.text}`).join('\n\n');
    }
    let q = d.question || d.q || '';
    if (it.type === 'part1') q = `[場面] ${d.scene}`;
    return {
      question: q,
      answer: d.choices[Number(d.answer)],
      explanation: d.explanation || '',
      context,
      choices: d.choices,
    };
  }

  vocabTable(): VocabRow[] {
    const day = toDay(Date.now() / 1000);
    const th = this.ability.beliefs.vocab.mu;
    return this.vocabIds.map((iid) => {
      const it = this.items[iid];
      const card = this.cards[iid];
      const state: VocabRow['state'] = !card ? '未学習' : card.stability >= 21 ? '定着' : '学習中';
      return {
        id: iid,
        word: it.data.word,
        pos: it.data.pos,
        meaning: it.data.meaning,
        level: it.level,
        state,
        p_know: card ? cardR(card, day, this.S.fsrs_scale) : sigmoid(it.a * (th - it.b)),
        stability: card ? card.stability : null,
        due: card ? localDateStr(card.due * 86400) : null,
        lapses: card ? card.lapses : 0,
        example: it.data.example ?? '',
      };
    });
  }

  // ------------------------------------------------------------------ write events
  private _insertAndApply<T extends EventTableName>(
    table: T,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    row: any
  ) {
    const id = this.store.insert(table, row);
    const full = { ...row, id };
    if (full.ts < this.lastTs) {
      this.rebuild();
      return null;
    }
    return this._apply(table, full);
  }

  recordAttempt(
    itemId: string,
    correct: boolean,
    guessed: boolean,
    rtMs: number,
    choice: number | null,
    session: string
  ): AttemptFeedback | null {
    const it = this.items[itemId];
    return this._insertAndApply('attempts', {
      ts: Date.now() / 1000,
      item_id: itemId,
      item_type: it.type,
      correct: correct ? 1 : 0,
      guessed: guessed ? 1 : 0,
      rt_ms: Math.round(rtMs),
      choice,
      session,
    }) as AttemptFeedback | null;
  }

  private static _tsFor(dateIso: string): number {
    return dateIso >= todayStr() ? Date.now() / 1000 : dateTs(dateIso, 21);
  }

  addExternal(dateIso: string, part: PartKey, correct: number, total: number, minutes: number, note = '') {
    return this._insertAndApply('external_logs', {
      ts: Engine._tsFor(dateIso),
      part,
      correct: Math.round(correct),
      total: Math.round(total),
      minutes,
      note,
    }) as { p_pred: number } | null;
  }

  addStudy(dateIso: string, skill: SkillKey, minutes: number, note = '') {
    return this._insertAndApply('study_logs', {
      ts: Engine._tsFor(dateIso),
      skill,
      minutes,
      note,
    });
  }

  addScore(dateIso: string, kind: 'mock' | 'official', listening: number, reading: number, note = '') {
    return this._insertAndApply('scores', {
      ts: Engine._tsFor(dateIso),
      kind,
      listening: Math.round(listening),
      reading: Math.round(reading),
      note,
    });
  }

  deleteEvent(table: EventTableName, rowId: number): void {
    this.store.delete(table, rowId);
    this.rebuild();
  }

  // ------------------------------------------------------------------ 700+: training materials
  /** ディクテーション素材: Part 2 の問いと正答、Part 3/4 のスクリプト文、単語の例文。 */
  dictationItems(): DictationItem[] {
    if (this._dictCache) return this._dictCache;
    const out: DictationItem[] = [];
    const push = (d: Omit<DictationItem, 'words'>) => {
      const words = countWords(d.text);
      if (words >= 4 && words <= 28) out.push({ ...d, words });
    };
    for (const it of Object.values(this.items)) {
      if (it.type === 'part2') {
        push({ ref: `${it.id}:q`, text: it.data.question, voice: 'W', level: it.level, source: 'Part 2 問いかけ', unit: `i:${it.id}` });
        push({
          ref: `${it.id}:a`,
          text: it.data.choices[Number(it.data.answer)],
          voice: 'M',
          level: it.level,
          source: 'Part 2 応答',
          unit: `i:${it.id}`,
        });
      } else if (it.type === 'vocab' && it.data.example) {
        push({ ref: `${it.id}:ex`, text: it.data.example, voice: 'W', level: it.level, source: `例文（${it.data.word}）`, unit: `i:${it.id}` });
      }
    }
    for (const st of Object.values(this.sets)) {
      if (!st.script || (st.type !== 'part3' && st.type !== 'part4')) continue;
      st.script.forEach((line, li) => {
        const sents = line.text.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
        sents.forEach((t, si) => {
          push({
            ref: `${st.id}:${li}:${si}`,
            text: t,
            voice: line.speaker || 'N',
            level: st.level,
            source: `${st.type === 'part3' ? 'Part 3' : 'Part 4'}（${st.category}）`,
            unit: `s:${st.id}`,
          });
        });
      });
    }
    this._dictCache = out;
    return out;
  }

  private _trainingBy(kind: TrainingKind): Record<string, TrainingEvent[]> {
    const by: Record<string, TrainingEvent[]> = {};
    for (const t of this.trainingLog) {
      if (t.kind !== kind) continue;
      (by[t.ref] ??= []).push(t);
    }
    return by;
  }

  /**
   * 次に書き取る文を選ぶ。優先度 = 未実施 or 直近の正答率が低い文、解いた問題の素材、
   * 推定レベル付近、の順に高い（同じ素材を「解く→聞き込む」の順で使う）。
   */
  pickDictation(n: number, seed: number, source: 'all' | 'part2' | 'part34' | 'vocab' = 'all'): DictationItem[] {
    const rng = new SeededRNG(seed);
    const by = this._trainingBy('dictation');
    const est = this.modelPrediction(toDay(Date.now() / 1000)).total;
    const now = Date.now() / 1000;
    const pool = this.dictationItems().filter((d) => {
      if (source === 'part2') return d.ref.startsWith('p2_');
      if (source === 'part34') return d.ref.startsWith('p3_') || d.ref.startsWith('p4_');
      if (source === 'vocab') return d.ref.endsWith(':ex');
      return true;
    });
    const scored = pool.map((d) => {
      const hist = by[d.ref];
      const last = hist ? hist[hist.length - 1] : null;
      let pr: number;
      if (!last) pr = 1.0;
      else {
        const acc = last.n_correct / Math.max(last.n_words, 1);
        const ageDays = (now - last.ts) / 86400;
        pr = acc >= 0.999 ? (ageDays > 14 ? 0.3 : -1) : 1.1 - acc + Math.min(ageDays / 7, 0.5);
      }
      const unitItems = d.unit ? this.unitItems(d.unit) : [];
      const solved = unitItems.length > 0 && unitItems.every((it) => this.seen.has(it.id));
      if (solved) pr += 0.35;
      pr -= Math.abs(d.level - Math.max(est + 100, 400)) / 1500;
      return { d, key: pr + rng.next() * 0.25 };
    });
    return scored
      .filter((x) => x.key > -0.5)
      .sort((a, b) => b.key - a.key)
      .slice(0, n)
      .map((x) => x.d);
  }

  /** シャドーイング素材（Part 3/4）と速読素材（Part 7）の一覧。 */
  materialSets(kind: 'shadowing' | 'speed'): MaterialSet[] {
    const by = this._trainingBy(kind);
    const types: ItemTypeKey[] = kind === 'speed' ? ['part7', 'part6'] : ['part3', 'part4'];
    return Object.values(this.sets)
      .filter((st) => types.includes(st.type))
      .map((st) => {
        let words = 0;
        if (st.script) words = st.script.reduce((a, l) => a + countWords(l.text), 0);
        else if (st.passages) words = st.passages.reduce((a, p) => a + countWords(p.text), 0);
        else if (st.passage) words = countWords(st.passage);
        const ref = `s:${st.id}`;
        const hist = by[ref] ?? [];
        const scores = hist.map((h) =>
          kind === 'speed' ? (h.n_words / Math.max(h.seconds, 1)) * 60 : h.n_correct / Math.max(h.n_words, 1)
        );
        return {
          ref,
          set_id: st.id,
          type: st.type,
          level: st.level,
          category: st.category,
          words,
          seen: st.item_ids.every((id) => this.seen.has(id)),
          times: hist.length,
          best: scores.length > 0 ? Math.max(...scores) : null,
          last: hist.length > 0 ? localDateStr(hist[hist.length - 1].ts) : null,
        };
      })
      .sort((a, b) => a.level - b.level || a.set_id.localeCompare(b.set_id));
  }

  recordTraining(
    kind: TrainingKind,
    ref: string,
    nWords: number,
    nCorrect: number,
    seconds: number,
    opts?: { nQ?: number; rate?: number; detail?: Record<string, unknown> }
  ): void {
    this._insertAndApply('trainings', {
      ts: Date.now() / 1000,
      kind,
      ref,
      n_words: Math.round(nWords),
      n_correct: Math.round(nCorrect),
      n_q: opts?.nQ ?? 0,
      seconds: Math.max(1, Math.round(seconds)),
      rate: opts?.rate ?? 0,
      detail: JSON.stringify(opts?.detail ?? {}),
    });
  }

  tagCause(itemId: string, cause: CauseKey): void {
    this._insertAndApply('tags', { ts: Date.now() / 1000, item_id: itemId, cause });
  }

  /** トレーニング履歴（表示用に正答率と wpm を付与）。 */
  trainingRows(kind?: TrainingKind): TrainingRow[] {
    return this.trainingLog
      .filter((t) => !kind || t.kind === kind)
      .map((t) => ({
        ...t,
        date: localDateStr(t.ts),
        acc: t.kind === 'speed' ? t.n_correct / Math.max(t.n_q, 1) : t.n_correct / Math.max(t.n_words, 1),
        wpm: t.kind === 'speed' ? (t.n_words / Math.max(t.seconds, 1)) * 60 : null,
      }));
  }

  /**
   * 現在の読解速度 [wpm]: 理解度 60% 以上で読めた直近 5 回の中央値
   * （理解を伴わない速読・450 wpm 超の拾い読みは除外）。
   */
  currentWpm(): number | null {
    const rows = this.trainingRows('speed').filter(
      (r) => r.wpm !== null && r.wpm <= 450 && (r.n_q === 0 || r.acc >= 0.6)
    );
    return median(rows.slice(-5).map((r) => r.wpm as number));
  }

  /** Part 5/6 の 1 問あたり解答時間（直近の中央値, 秒）。 */
  paceSeconds(type: ItemTypeKey, lastN = 30): number | null {
    const rts = this.store
      .rows('attempts')
      .filter((r) => r.item_type === type)
      .slice(-lastN)
      .map((r) => r.rt_ms / 1000);
    return rts.length >= 5 ? median(rts) : null;
  }

  /** 本番リーディングの時間配分モデル（時間切れによる期待失点）。 */
  paceReport(): PaceResult & { p5Sec: number | null; p6Sec: number | null; wpm: number | null } {
    const day = toDay(Date.now() / 1000);
    const [theta] = this.thetaEff(day);
    const acc = partAccuracy(theta);
    const p5Sec = this.paceSeconds('part5');
    const p6Sec = this.paceSeconds('part6', 32);
    const wpm = this.currentWpm();
    return { ...paceModel({ p5Sec, p6Sec, wpm, acc }), p5Sec, p6Sec, wpm };
  }

  /**
   * 失点の住所: Part ごとの期待失点（問）と、その 1 問がスコアで何点に相当するか。
   * 1 問の価値 = 換算表の傾き（素点 1% ≒ 1 問）。
   */
  lossMap(): LossRow[] {
    const day = toDay(Date.now() / 1000);
    const [theta] = this.thetaEff(day);
    const acc = partAccuracy(theta);
    const rawL = PARTS.filter((p) => p.section === 'L').reduce((a, p) => a + p.n * acc[p.key], 0);
    const rawR = PARTS.filter((p) => p.section === 'R').reduce((a, p) => a + p.n * acc[p.key], 0);
    const slope = (table: readonly [number, number][], x: number) => (interp(table, x + 1) - interp(table, x - 1)) / 2;
    return PARTS.map((p) => {
      const lost = p.n * (1 - acc[p.key]);
      const ptsPerQ = p.section === 'L' ? slope(L_TABLE, rawL) : slope(R_TABLE, rawR);
      return {
        part: p.key,
        label: p.label,
        section: p.section,
        n: p.n,
        acc: acc[p.key],
        lost,
        ptsPerQ,
        lostPts: lost * ptsPerQ,
      };
    }).sort((a, b) => b.lostPts - a.lostPts);
  }

  /** 失点原因の集計（全体 / 問題タイプ別）と処方。 */
  causeStats(): {
    total: number;
    byCause: { cause: CauseKey; label: string; n: number; share: number; rx: string }[];
    byType: Record<string, Partial<Record<CauseKey, number>>>;
  } {
    const counts: Partial<Record<CauseKey, number>> = {};
    const byType: Record<string, Partial<Record<CauseKey, number>>> = {};
    // 同じ問題に複数回タグを付けた場合は最新のみ数える
    const latest: Record<string, TagEvent & { type: ItemTypeKey }> = {};
    for (const t of this.tagLog) latest[`${t.item_id}`] = t;
    const rows = Object.values(latest);
    for (const t of rows) {
      counts[t.cause] = (counts[t.cause] ?? 0) + 1;
      const bt = (byType[t.type] ??= {});
      bt[t.cause] = (bt[t.cause] ?? 0) + 1;
    }
    const total = rows.length;
    const byCause = (Object.keys(CAUSE_LABELS) as CauseKey[])
      .map((c) => ({ cause: c, label: CAUSE_LABELS[c], n: counts[c] ?? 0, share: total > 0 ? (counts[c] ?? 0) / total : 0, rx: CAUSE_RX[c] }))
      .sort((a, b) => b.n - a.n);
    return { total, byCause, byType };
  }

  tagFor(itemId: string): CauseKey | null {
    for (let i = this.tagLog.length - 1; i >= 0; i--) {
      if (this.tagLog[i].item_id === itemId) return this.tagLog[i].cause;
    }
    return null;
  }

  /** 忘却曲線の個人化（安定度倍率 k の推定）。 */
  fsrsFit(): ForgetFit | null {
    return fitForgettingScale(this.memLog.map((m) => ({ elapsed: m.elapsed, s: m.s, y: m.y })));
  }

  /**
   * ミニ模試の出題計画（本番の約 1/4 の分量）。未出題を優先し、尽きたら想起確率の低い順。
   * リーディングは本番ペース（Part 5: 20 秒, Part 6: 30 秒, Part 7: 60 秒/問）で制限時間を設定。
   */
  buildMock(section: 'L' | 'R', seed: number): MockPlan {
    const rng = new SeededRNG(seed);
    const day = toDay(Date.now() / 1000);
    const spec: [ItemTypeKey, number][] =
      section === 'L'
        ? [['part1', 2], ['part2', 7], ['part3', 3], ['part4', 2]]
        : [['part5', 8], ['part6', 1], ['part7', 3]];
    const units: string[] = [];
    let nQ = 0;
    let limit = 0;
    const per: Partial<Record<ItemTypeKey, number>> = { part5: 20, part6: 30, part7: 60 };
    for (const [typ, k] of spec) {
      const all = this._allUnits(typ);
      const fresh = rng.shuffle(all.filter((u) => this._unitNew(u)));
      const old = all
        .filter((u) => !this._unitNew(u))
        .map((u) => ({ u, r: this._unitMinR(u, day) ?? 0 }))
        .sort((a, b) => a.r - b.r)
        .map((x) => x.u);
      const chosen = [...fresh, ...old].slice(0, k);
      for (const u of chosen) {
        const n = this.unitItems(u).length;
        nQ += n;
        limit += (per[typ] ?? 0) * n;
      }
      units.push(...chosen);
    }
    return { section, units, nQuestions: nQ, limitSec: section === 'R' ? limit : null };
  }

  /** ミニ模試の結果 → 素点率 → 換算スコア（参考値）。 */
  static mockScaled(section: 'L' | 'R', correct: number, total: number): number {
    const pct = total > 0 ? (100 * correct) / total : 0;
    return interp(section === 'L' ? L_TABLE : R_TABLE, pct);
  }

  lambdaPrior(): Record<SkillKey, number> {
    return { ...LAMBDA_PRIOR };
  }
}
