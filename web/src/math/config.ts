export type SkillKey = 'vocab' | 'grammar' | 'listen_short' | 'listen_long' | 'reading';
export type ItemTypeKey = 'vocab' | 'part1' | 'part2' | 'part3' | 'part4' | 'part5' | 'part6' | 'part7';
export type PartKey = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'P7';

export const SKILLS: readonly SkillKey[] = ['vocab', 'grammar', 'listen_short', 'listen_long', 'reading'] as const;

export const SKILL_LABELS: Record<SkillKey, string> = {
  vocab: '語彙',
  grammar: '文法',
  listen_short: '短文リスニング (Part1-2)',
  listen_long: '長文リスニング (Part3-4)',
  reading: '読解 (Part6-7)',
};

export interface PartDef {
  key: PartKey;
  label: string;
  section: 'L' | 'R';
  n: number;
  mu: number;
  c: number;
  weights: Partial<Record<SkillKey, number>>;
}

export const PARTS: readonly PartDef[] = [
  { key: 'P1', label: 'Part 1 写真描写', section: 'L', n: 6, mu: -1.0, c: 0.25, weights: { listen_short: 0.7, vocab: 0.3 } },
  { key: 'P2', label: 'Part 2 応答問題', section: 'L', n: 25, mu: -0.3, c: 1 / 3, weights: { listen_short: 0.7, vocab: 0.3 } },
  { key: 'P3', label: 'Part 3 会話問題', section: 'L', n: 39, mu: 0.0, c: 0.25, weights: { listen_long: 0.65, vocab: 0.35 } },
  { key: 'P4', label: 'Part 4 説明文問題', section: 'L', n: 30, mu: 0.2, c: 0.25, weights: { listen_long: 0.65, vocab: 0.35 } },
  { key: 'P5', label: 'Part 5 短文穴埋め', section: 'R', n: 30, mu: 0.0, c: 0.25, weights: { grammar: 0.5, vocab: 0.5 } },
  { key: 'P6', label: 'Part 6 長文穴埋め', section: 'R', n: 16, mu: 0.2, c: 0.25, weights: { grammar: 0.35, vocab: 0.3, reading: 0.35 } },
  { key: 'P7', label: 'Part 7 読解', section: 'R', n: 54, mu: 0.4, c: 0.25, weights: { reading: 0.65, vocab: 0.35 } },
] as const;

export const PART_BY_KEY: Record<PartKey, PartDef> = Object.fromEntries(
  PARTS.map((p) => [p.key, p])
) as Record<PartKey, PartDef>;

export const ITEM_A = 1.0;
export const ITEM_SD = 1.0;

export const L_TABLE: readonly [number, number][] = [
  [0, 5], [10, 25], [20, 60], [30, 110], [40, 165], [50, 225],
  [60, 285], [70, 345], [80, 400], [90, 450], [95, 485], [100, 495],
];

export const R_TABLE: readonly [number, number][] = [
  [0, 5], [10, 10], [20, 40], [30, 85], [40, 135], [50, 190],
  [60, 250], [70, 310], [80, 365], [90, 425], [95, 465], [100, 495],
];

export const LEVEL_OFFSET = -0.85;

export const THETA_PRIOR_SD = 0.8;
export const Q_DAY = 0.002;
export const Q_OBS = 0.0004;
export const VAR_CAP = 1.0;

export const LAMBDA_PRIOR: Record<SkillKey, number> = {
  vocab: 0.015,
  grammar: 0.025,
  listen_short: 0.018,
  listen_long: 0.012,
  reading: 0.010,
};

export const LAMBDA_PRIOR_REL_SD = 0.4;
export const LAMBDA_NOISE_INFLATE = 3.0;
export const LAMBDA_MISFIT_SD = 0.05;

export const KAPPA_MIN = 30.0;
export const PLAN_BLOCK_MIN = 5;
export const REVIEW_SHARE_CAP = 0.4;

export interface ItemTypeDef {
  key: ItemTypeKey;
  label: string;
  part: PartKey | '-';
  c: number;
  fast_s: number;
  slow_s: number;
  cap_s: number;
  overhead_s: number;
  review_sec: number;
  is_set: boolean;
}

export const ITEM_TYPE_ORDER: readonly ItemTypeKey[] = [
  'vocab', 'part1', 'part2', 'part3', 'part4', 'part5', 'part6', 'part7',
] as const;

export const ITEM_TYPES: Record<ItemTypeKey, ItemTypeDef> = {
  vocab: { key: 'vocab', label: '単語', part: '-', c: 0.25, fast_s: 2.5, slow_s: 7.0, cap_s: 40, overhead_s: 4, review_sec: 9, is_set: false },
  part1: { key: 'part1', label: 'Part 1 写真描写 (音声)', part: 'P1', c: 0.25, fast_s: 12.0, slow_s: 25.0, cap_s: 60, overhead_s: 8, review_sec: 30, is_set: false },
  part2: { key: 'part2', label: 'Part 2 応答 (音声)', part: 'P2', c: 1 / 3, fast_s: 12.0, slow_s: 25.0, cap_s: 60, overhead_s: 10, review_sec: 30, is_set: false },
  part3: { key: 'part3', label: 'Part 3 会話 (音声)', part: 'P3', c: 0.25, fast_s: 15.0, slow_s: 40.0, cap_s: 90, overhead_s: 15, review_sec: 45, is_set: true },
  part4: { key: 'part4', label: 'Part 4 説明文 (音声)', part: 'P4', c: 0.25, fast_s: 15.0, slow_s: 40.0, cap_s: 90, overhead_s: 15, review_sec: 45, is_set: true },
  part5: { key: 'part5', label: 'Part 5 短文穴埋め', part: 'P5', c: 0.25, fast_s: 10.0, slow_s: 25.0, cap_s: 90, overhead_s: 15, review_sec: 35, is_set: false },
  part6: { key: 'part6', label: 'Part 6 長文穴埋め', part: 'P6', c: 0.25, fast_s: 15.0, slow_s: 45.0, cap_s: 120, overhead_s: 15, review_sec: 50, is_set: true },
  part7: { key: 'part7', label: 'Part 7 読解', part: 'P7', c: 0.25, fast_s: 30.0, slow_s: 90.0, cap_s: 180, overhead_s: 20, review_sec: 80, is_set: true },
};

export const DIAG_UNITS = 20;

export const G0_MEAN = 0.45;
export const G0_SD = 0.30;
export const S0_SD = 40.0;
export const Q_S_PER_HOUR = 4.0;
export const Q_S_PER_DAY = 1.0;
export const Q_G_PER_HOUR = 2e-5;
export const OBS_SD: Record<string, number> = { official: 30.0, mock: 40.0, model: 80.0 };
export const MODEL_OBS_INTERVAL_DAYS = 7;

export interface AppSettings {
  initial_score: number;
  initial_date: string;
  target_score: number;
  exam_date: string;
  daily_minutes: number;
  desired_retention: number;
  new_words_per_session: number;
  vocab_session_size: number;
  part1_session_size: number;
  part2_session_size: number;
  part3_session_size: number;
  part4_session_size: number;
  part5_session_size: number;
  part6_session_size: number;
  part7_session_size: number;
  n_target_vocab: number;
  tts_rate: number;
  target_prob: number;
  wpm_target: number;
  fsrs_scale: number;
  vocab_time_limit: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  initial_score: 400,
  initial_date: '',
  target_score: 730,
  exam_date: '',
  daily_minutes: 60,
  desired_retention: 0.9,
  new_words_per_session: 10,
  vocab_session_size: 20,
  part1_session_size: 6,
  part2_session_size: 10,
  part3_session_size: 3,
  part4_session_size: 3,
  part5_session_size: 10,
  part6_session_size: 2,
  part7_session_size: 2,
  n_target_vocab: 3000,
  tts_rate: 0.95,
  target_prob: 0.7,
  wpm_target: 150,
  fsrs_scale: 1.0,
  vocab_time_limit: 3,
};

// ---------------------------------------------------------------------------
// 700点+ 向け拡張: 本番ペース・トレーニング・失点原因
// ---------------------------------------------------------------------------

/** 本番ペース（1問あたり秒）。Part 5 は 20 秒、Part 6 は 30 秒、Part 7 は 60 秒が定番の目安。 */
export const PACE_LIMIT_S: Partial<Record<ItemTypeKey, number>> = {
  vocab: 3,
  part5: 20,
  part6: 30,
  part7: 60,
};

/** リーディング 75 分の理想配分（分）。 */
export const READING_MINUTES = 75;
export const IDEAL_SPLIT_MIN = { P5: 10, P6: 10, P7: 55 } as const;

/**
 * Part 7 の総語数（本文 + 設問 + 選択肢）の推定値。
 * 本文 ≈ 4,400 語（シングル 15 文書 × 150 語 + ダブル 2 組 × 350 語 + トリプル 3 組 × 500 語）
 * + 設問・選択肢 54 問 × 約 40 語 ≈ 2,200 語。公式発表値ではなく構成からの概算。
 */
export const P7_TOTAL_WORDS = 6600;
/** 探し読み・見直しのオーバーヘッド係数（1.25 → 150wpm で 55 分に一致するよう設定）。 */
export const P7_OVERHEAD = 1.25;

export type TrainingKind = 'dictation' | 'shadowing' | 'speed';

export const TRAINING_LABELS: Record<TrainingKind, string> = {
  dictation: 'ディクテーション',
  shadowing: 'シャドーイング / 音読',
  speed: '速読 (WPM 計測)',
};

/** トレーニング時間をどのスキルの学習時間として数えるか。 */
export const TRAINING_WEIGHTS: Record<TrainingKind, Partial<Record<SkillKey, number>>> = {
  dictation: { listen_short: 0.5, listen_long: 0.3, vocab: 0.2 },
  shadowing: { listen_long: 0.6, listen_short: 0.3, vocab: 0.1 },
  speed: { reading: 0.8, vocab: 0.2 },
};

export type CauseKey = 'vocab' | 'grammar' | 'sound' | 'memory' | 'speed' | 'misread' | 'twochoice' | 'careless';

export const CAUSE_LABELS: Record<CauseKey, string> = {
  vocab: '単語・表現を知らなかった',
  grammar: '文法がわからなかった',
  sound: '音が聞き取れなかった',
  memory: '聞けたが内容を保持できなかった',
  speed: '時間が足りなかった・遅かった',
  misread: '設問・選択肢の読み違い',
  twochoice: '2択まで絞って外した',
  careless: 'ケアレスミス',
};

/** 失点原因 → 処方（どのトレーニングで潰すか）。 */
export const CAUSE_RX: Record<CauseKey, string> = {
  vocab: '単語ドリルで新出語を増やし「1秒で意味が出る」まで回す（瞬発力モード）。',
  grammar: 'Part 5 を品詞・動詞の形・接続詞など分野別に解き直し、解説を自分の言葉で説明できるまで復習。',
  sound: 'ディクテーションで聞き取れない箇所を特定 → スクリプトを見ながらオーバーラッピング → シャドーイング。',
  memory: 'Part 3/4 の設問先読みを徹底し、聞く前に「誰が・何を・いつ」を頭に置く。シャドーイングで処理速度を上げる。',
  speed: '速読トレーニングで WPM を測り 150 wpm を目標に。Part 5 は本番ペース（20 秒）で解く。',
  misread: '設問の主語・時制・NOT を丸で囲む習慣。選択肢は本文の「言い換え」を探す。',
  twochoice: '残した 2 択の違いを解説で確認し、根拠になる語句を本文から特定する練習。',
  careless: '見直しより「1回で確実に読む」こと。マークずれ・選択肢の読み飛ばしを点検。',
};
