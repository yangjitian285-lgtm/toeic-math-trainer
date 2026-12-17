/**
 * ディクテーション / シャドーイングの採点。
 *
 * 参照文 (ref) と書き取り・認識結果 (hyp) を単語列に正規化し、
 * レーベンシュタイン距離の動的計画法で最小編集アラインメントを求める。
 *   WER = (置換 S + 脱落 D + 挿入 I) / 参照語数 N
 * さらに誤りを「機能語」（冠詞・前置詞・代名詞・助動詞など、弱く短く発音される語）と
 * 「内容語」に分け、聞き取れない原因が「音の変化」か「語彙」かを推定する。
 */

import { speakable } from '../utils/speakable';

const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am',
  "you're": 'you are',
  "we're": 'we are',
  "they're": 'they are',
  "he's": 'he is',
  "she's": 'she is',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "here's": 'here is',
  "what's": 'what is',
  "who's": 'who is',
  "where's": 'where is',
  "let's": 'let us',
  "i've": 'i have',
  "you've": 'you have',
  "we've": 'we have',
  "they've": 'they have',
  "i'll": 'i will',
  "you'll": 'you will',
  "we'll": 'we will',
  "they'll": 'they will',
  "he'll": 'he will',
  "she'll": 'she will',
  "it'll": 'it will',
  "i'd": 'i would',
  "you'd": 'you would',
  "we'd": 'we would',
  "they'd": 'they would',
  "he'd": 'he would',
  "she'd": 'she would',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "can't": 'can not',
  cannot: 'can not',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "mustn't": 'must not',
};

const NUMBERS: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '11': 'eleven',
  '12': 'twelve',
  '15': 'fifteen',
  '20': 'twenty',
  '30': 'thirty',
  '50': 'fifty',
  '100': 'hundred',
};

const BRITISH: Record<string, string> = {
  colour: 'color',
  centre: 'center',
  organise: 'organize',
  organised: 'organized',
  cancelled: 'canceled',
  travelling: 'traveling',
  catalogue: 'catalog',
  programme: 'program',
  theatre: 'theater',
  ok: 'okay',
  'e-mail': 'email',
};

/** 弱形で発音されやすい機能語。 */
export const FUNCTION_WORDS = new Set(
  (
    'a an the this that these those some any ' +
    'i me my you your he him his she her it its we us our they them their ' +
    'am is are was were be been being do does did have has had will would can could shall should may might must ' +
    'to of in on at for from by with about as into onto over under up out off than then ' +
    'and or but so if because when while although ' +
    'not no there here what who which where how'
  ).split(' ')
);

export function normalizeWord(w: string): string {
  return BRITISH[w] ?? NUMBERS[w] ?? w;
}

/** 小文字化・記号除去・短縮形展開・数字の語化を行い単語列にする。 */
export function tokenize(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/\$(\d)/g, '$1')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/[^a-z0-9'\-\s]/g, ' ')
    .replace(/\s-+|-+\s/g, ' ');
  const out: string[] = [];
  for (const raw of cleaned.split(/\s+/)) {
    const w = raw.replace(/^'+|'+$/g, '');
    if (!w) continue;
    const exp = CONTRACTIONS[w];
    if (exp) {
      out.push(...exp.split(' '));
      continue;
    }
    if (w.endsWith("'s")) {
      // 所有格の 's は単語本体と同一視（聞き取りでは区別しにくい）
      out.push(normalizeWord(w.slice(0, -2)));
      continue;
    }
    if (w.includes('-') && w !== 'e-mail') {
      out.push(...w.split('-').filter(Boolean).map(normalizeWord));
      continue;
    }
    out.push(normalizeWord(w));
  }
  return out;
}

export type DiffOp =
  | { op: 'ok'; ref: string; hyp: string }
  | { op: 'sub'; ref: string; hyp: string }
  | { op: 'del'; ref: string }
  | { op: 'ins'; hyp: string };

/** 最小編集距離のアラインメント（置換・脱落・挿入のコストはすべて 1）。 */
export function alignWords(ref: string[], hyp: string[]): DiffOp[] {
  const n = ref.length;
  const m = hyp.length;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j - 1] + c, d[i - 1][j] + 1, d[i][j - 1] + 1);
    }
  }
  const ops: DiffOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (ref[i - 1] === hyp[j - 1] ? 0 : 1)) {
      ops.push(
        ref[i - 1] === hyp[j - 1]
          ? { op: 'ok', ref: ref[i - 1], hyp: hyp[j - 1] }
          : { op: 'sub', ref: ref[i - 1], hyp: hyp[j - 1] }
      );
      i--;
      j--;
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) {
      ops.push({ op: 'del', ref: ref[i - 1] });
      i--;
    } else {
      ops.push({ op: 'ins', hyp: hyp[j - 1] });
      j--;
    }
  }
  return ops.reverse();
}

export interface DictationResult {
  ops: DiffOp[];
  nRef: number;
  nCorrect: number;
  wer: number;
  /** 語単位の正答率 = 正しく書けた参照語 / 参照語数 */
  acc: number;
  funcErr: number;
  contentErr: number;
  insertions: number;
  /** 誤りのうち機能語が占める割合（参照語に対する誤りのみ） */
  funcShare: number;
  diagnosis: string;
}

/** 参照文 ref に対する書き取り hyp を採点する。 */
export function scoreDictation(refText: string, hypText: string): DictationResult {
  const ref = tokenize(refText);
  const hyp = tokenize(hypText);
  const ops = alignWords(ref, hyp);
  let ok = 0;
  let sub = 0;
  let del = 0;
  let ins = 0;
  let funcErr = 0;
  let contentErr = 0;
  for (const o of ops) {
    if (o.op === 'ok') ok++;
    else if (o.op === 'ins') ins++;
    else {
      if (o.op === 'sub') sub++;
      else del++;
      if (FUNCTION_WORDS.has(o.ref)) funcErr++;
      else contentErr++;
    }
  }
  const nRef = ref.length;
  const wer = nRef > 0 ? (sub + del + ins) / nRef : hyp.length > 0 ? 1 : 0;
  const errs = funcErr + contentErr;
  const funcShare = errs > 0 ? funcErr / errs : 0;
  return {
    ops,
    nRef,
    nCorrect: ok,
    wer,
    acc: nRef > 0 ? ok / nRef : 0,
    funcErr,
    contentErr,
    insertions: ins,
    funcShare,
    diagnosis: diagnose(nRef > 0 ? ok / nRef : 0, funcErr, contentErr),
  };
}

/**
 * 読み上げ音声に対する書き取り・発話を採点する。
 * 音声は記号を読み方に直して読む（1200 °C → "1200 degrees Celsius"）ので、
 * 表示どおりの英文と読み方の英文の両方で採点し、良いほうを採る。
 */
export function scoreSpoken(refText: string, hypText: string): DictationResult {
  const asShown = scoreDictation(refText, hypText);
  const spoken = speakable(refText);
  if (spoken === refText) return asShown;
  const asSpoken = scoreDictation(spoken, hypText);
  return asSpoken.acc > asShown.acc ? asSpoken : asShown;
}

export function diagnose(acc: number, funcErr: number, contentErr: number): string {
  if (funcErr + contentErr === 0) return '完璧です。次は再生速度を 1.2 倍に上げるか、シャドーイングに進みましょう。';
  if (acc < 0.5) {
    return '半分以上聞き取れていません。スクリプトを見て意味を確認 → 0.8 倍速でオーバーラッピングしてから再挑戦しましょう。';
  }
  if (funcErr > contentErr) {
    return '冠詞・前置詞・代名詞など「弱く短く発音される機能語」の取りこぼしが中心です。音の連結・脱落の問題なので、スクリプトを見ながらのオーバーラッピングが効きます。';
  }
  return '内容語（名詞・動詞など）の誤りが中心です。知らない単語なら単語学習、知っている単語なら「音で覚えていない」状態なので、単語を発音とセットで復習しましょう。';
}

/** 文を語数カウント用に分割（速読の WPM 計算に使用）。 */
export function countWords(text: string): number {
  const m = text.match(/[A-Za-z0-9][A-Za-z0-9'’\-.,$%]*/g);
  return m ? m.length : 0;
}
