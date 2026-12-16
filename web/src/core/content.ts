import raw from '../data/content.json';

// --------------------------------------------------------------------------- 学習段階（基礎 → 研究発表）
export type StageKey = 'basic' | 'academic' | 'science' | 'materials' | 'heat' | 'am' | 'hea' | 'charac' | 'paper';

export interface StageDef {
  key: StageKey;
  n: number;
  label: string;
  short: string;
  desc: string;
  goal: string;
  color: string;
}

export const STAGES: readonly StageDef[] = [
  {
    key: 'basic', n: 0, label: '基礎英語（日常・ビジネス）', short: '基礎',
    desc: '中学〜高校レベルの一般語彙と、学会出張・メール・予約で使うビジネス語彙。すべての土台。',
    goal: '基本動詞・前置詞・日常語を 1 秒で意味が出る状態に。',
    color: '#64748b',
  },
  {
    key: 'academic', n: 1, label: 'アカデミック基礎', short: 'アカデミック',
    desc: 'analyze / indicate / consistent など、分野を問わず論文と発表に出る語と論理語。',
    goal: '論文の Abstract の骨格（何をして・何がわかったか）が読める。',
    color: '#257de0',
  },
  {
    key: 'science', n: 2, label: '理工系の共通語（実験・数値・グラフ）', short: '理工共通',
    desc: 'specimen / as a function of / error bar など、実験・測定・グラフ説明の語。',
    goal: 'グラフの軸・傾向・数値を英語で説明できる。',
    color: '#0ea5a4',
  },
  {
    key: 'materials', n: 3, label: '材料科学の基礎', short: '材料基礎',
    desc: '結晶構造・格子欠陥・拡散・相・強化機構など、金属材料学の基本用語。',
    goal: '材料系の教科書・講義の英語が追える。',
    color: '#00b894',
  },
  {
    key: 'heat', n: 4, label: '熱処理・組織制御', short: '熱処理',
    desc: '焼鈍・均質化・再結晶・粒成長・析出・粗大化など、研究テーマの中心語。',
    goal: '自分の熱処理条件と組織変化を英語で正確に言える。',
    color: '#f2a600',
  },
  {
    key: 'am', n: 5, label: '積層造形（AM）', short: '積層造形',
    desc: 'L-PBF・溶融池・エネルギー密度・柱状晶・セル組織・割れ・残留応力など。',
    goal: '造形条件と造形まま組織を英語で説明できる。',
    color: '#f47230',
  },
  {
    key: 'hea', n: 6, label: '高エントロピー合金・耐火金属', short: 'HEA',
    desc: 'RHEA・配置エントロピー・VEC・4 つのコア効果・元素名の発音など。',
    goal: 'HfMoNbTaTi の背景と位置づけを英語で語れる。',
    color: '#ee7fac',
  },
  {
    key: 'charac', n: 7, label: '評価・解析手法', short: '評価手法',
    desc: 'SEM / EBSD / XRD / TEM / 硬さ・圧縮試験 / 破面解析の用語と定型表現。',
    goal: '方法（Methods）の章と図の説明を英語で書ける・話せる。',
    color: '#8b5cf6',
  },
  {
    key: 'paper', n: 8, label: '論文・発表の言い回し', short: '論文・発表',
    desc: 'result in / attribute to / take-home message など、論文執筆と学会発表の動詞・定型句。',
    goal: '発表・質疑・論文で論理をつなげる表現を使いこなす。',
    color: '#ef4444',
  },
];

export const STAGE_BY_KEY: Record<StageKey, StageDef> = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<
  StageKey,
  StageDef
>;

export const BASIC_TIER_LABELS = ['', '基礎 1（中学〜高校基本）', '基礎 2（日常・ビジネス）', '基礎 3（やや難）', '基礎 4（上級）'];

// --------------------------------------------------------------------------- 教材の型
export interface VocabEntry {
  id: string;
  word: string;
  pos: string;
  meaning: string;
  stage: StageKey;
  tier: number;
  example: string;
  example_ja: string;
  note: string;
}

export interface GrammarQ {
  id: string;
  topic: string;
  level: number;
  question: string;
  choices: string[];
  answer: number;
  ja: string;
  explanation: string;
}

export interface Sentence {
  id: string;
  section: string;
  level: number;
  en: string;
  ja: string;
  point: string;
}

export interface Phrase {
  id: string;
  scene: string;
  en: string;
  ja: string;
  note: string;
}

export interface Reading {
  id: string;
  group: string;
  notation: string;
  say: string;
  ja: string;
  note: string;
}

export interface TalkLine {
  speaker: string;
  text: string;
  ja: string;
}

export interface McQuestion {
  q: string;
  choices: string[];
  answer: number;
  explanation: string;
}

export interface Talk {
  id: string;
  level: number;
  kind: string;
  title: string;
  title_ja: string;
  summary_ja: string;
  script: TalkLine[];
  glossary: { en: string; ja: string }[];
  questions: McQuestion[];
}

export interface SlideLine {
  en: string;
  ja: string;
}

export interface Slide {
  id: string;
  n: number;
  title: string;
  title_ja: string;
  seconds: number;
  bullets: string[];
  lines: SlideLine[];
  tip: string;
}

export interface Presentation {
  title: string;
  title_ja: string;
  note_ja: string;
  slides: Slide[];
}

export interface QAItem {
  id: string;
  type: string;
  level: number;
  q: string;
  q_ja: string;
  intent_ja: string;
  answer: string;
  answer_ja: string;
  tip: string;
}

export interface Content {
  vocab: VocabEntry[];
  grammar: GrammarQ[];
  sentences: Sentence[];
  phrases: Phrase[];
  readings: Reading[];
  talks: Talk[];
  presentation: Presentation;
  qa: QAItem[];
}

export const CONTENT = raw as unknown as Content;

export const SECTION_LABELS: Record<string, string> = {
  abstract: '要旨（Abstract）',
  intro: '序論・背景',
  method: '実験方法',
  result: '結果',
  figure: '図の説明',
  discussion: '考察',
  conclusion: '結論',
};
export const SECTION_ORDER = ['intro', 'method', 'result', 'figure', 'discussion', 'conclusion', 'abstract'];

export const SCENE_LABELS: Record<string, string> = {
  opening: '発表: 冒頭のあいさつ',
  outline: '発表: 構成の説明',
  background: '発表: 背景・目的',
  method: '発表: 実験方法',
  results: '発表: 結果',
  figure: '発表: 図・グラフの説明',
  transition: '発表: 話のつなぎ',
  discussion: '発表: 考察',
  conclusion: '発表: まとめ',
  closing: '発表: 締め・謝辞',
  qa_listen: '質疑: 受ける・聞き返す',
  qa_answer: '質疑: 答える',
  qa_unknown: '質疑: 困った時',
  qa_ask: '質疑: 自分が質問する',
  chair: '座長の言葉（聞き取り）',
  poster: 'ポスター発表',
  network: '学会での交流',
  lab: '研究室での会話',
  email: 'メール',
};
export const SCENE_ORDER = Object.keys(SCENE_LABELS);

// --------------------------------------------------------------------------- 間隔反復で覚える項目（全デッキ共通の形）
export type DeckKey = 'vocab' | 'grammar' | 'sentence' | 'phrase' | 'reading' | 'qa';

export const DECK_LABELS: Record<DeckKey, string> = {
  vocab: '単語',
  grammar: '文法',
  sentence: '論文の例文',
  phrase: '発表・会話フレーズ',
  reading: '数字・記号の読み方',
  qa: '質疑応答',
};

export interface StudyItem {
  ref: string;
  deck: DeckKey;
  /** 段階・章・場面・分類など（絞り込み用） */
  group: string;
  /** 英語（音声で読む文字列） */
  en: string;
  /** 日本語（意味・訳） */
  ja: string;
  /** 「日→英」で表に出す文字列（数字の表記など）。省略時は ja */
  cue?: string;
  sub?: string;
  note?: string;
  example?: string;
  exampleJa?: string;
  level: number;
  /** カリキュラム順 */
  order: number;
}

/** 文法問題の空所 ------- を選択肢で埋める（"at / for" のような 2 空所、「(冠詞なし)」にも対応）。 */
export function fillBlanks(question: string, choice: string): string {
  const blanks = question.split('-------').length - 1;
  const parts = choice.split(' / ');
  const fills = parts.length === blanks ? parts : Array(blanks).fill(choice);
  let i = 0;
  const out = question.replace(/-------/g, () => {
    const f = fills[i++] ?? choice;
    return f.startsWith('(') ? '' : f;
  });
  return out.replace(/\s{2,}/g, ' ').replace(/^\s+/, '').replace(/^([a-z])/, (m) => m.toUpperCase());
}

function buildItems(): StudyItem[] {
  const out: StudyItem[] = [];
  let order = 0;
  const stageN = (s: StageKey) => STAGE_BY_KEY[s]?.n ?? 0;
  for (const v of CONTENT.vocab) {
    out.push({
      ref: v.id,
      deck: 'vocab',
      group: v.stage,
      en: v.word,
      ja: v.meaning,
      sub: v.pos,
      note: v.note,
      example: v.example,
      exampleJa: v.example_ja,
      level: v.stage === 'basic' ? v.tier : stageN(v.stage) + 4,
      order: order++,
    });
  }
  for (const g of CONTENT.grammar) {
    out.push({
      ref: g.id,
      deck: 'grammar',
      group: g.topic,
      en: fillBlanks(g.question, g.choices[g.answer]),
      ja: g.ja,
      note: g.explanation,
      level: g.level,
      order: order++,
    });
  }
  for (const s of CONTENT.sentences) {
    out.push({ ref: s.id, deck: 'sentence', group: s.section, en: s.en, ja: s.ja, note: s.point, level: s.level, order: order++ });
  }
  for (const p of CONTENT.phrases) {
    out.push({ ref: p.id, deck: 'phrase', group: p.scene, en: p.en, ja: p.ja, note: p.note, level: 1, order: order++ });
  }
  for (const r of CONTENT.readings) {
    out.push({
      ref: r.id,
      deck: 'reading',
      group: r.group,
      en: r.say,
      ja: `${r.notation}（${r.ja}）`,
      cue: r.notation,
      note: r.note,
      level: 1,
      order: order++,
    });
  }
  for (const q of CONTENT.qa) {
    out.push({
      ref: q.id,
      deck: 'qa',
      group: q.type,
      en: q.q,
      ja: q.q_ja,
      note: q.tip,
      example: q.answer,
      exampleJa: q.answer_ja,
      level: q.level,
      order: order++,
    });
  }
  return out;
}

export const ALL_ITEMS: StudyItem[] = buildItems();
export const ITEM_BY_REF: Record<string, StudyItem> = Object.fromEntries(ALL_ITEMS.map((i) => [i.ref, i]));

export function itemsOf(deck: DeckKey, group?: string | string[]): StudyItem[] {
  const groups = group === undefined ? null : new Set(Array.isArray(group) ? group : [group]);
  return ALL_ITEMS.filter((i) => i.deck === deck && (!groups || groups.has(i.group)));
}

/** 文中の語数（話速 WPM の計算用）。 */
export function wordCount(text: string): number {
  const m = text.match(/[A-Za-z0-9][A-Za-z0-9'’\-.]*/g);
  return m ? m.length : 0;
}
