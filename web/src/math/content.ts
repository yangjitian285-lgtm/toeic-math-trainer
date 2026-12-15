import rawContent from '../data/content.json';
import { ITEM_A, ITEM_TYPES, PART_BY_KEY, type ItemTypeKey, type PartKey, type SkillKey } from './config';
import { levelToB } from './scoring';
import type { SeededRNG } from './stats';

export interface ScriptLine {
  speaker: string;
  text: string;
}

export interface GraphicTable {
  title?: string;
  header: string[];
  rows: string[][];
}

export interface PassageBlock {
  title: string;
  text: string;
}

export interface Item {
  id: string;
  type: ItemTypeKey;
  level: number;
  b: number;
  a: number;
  c: number;
  weights: Partial<Record<SkillKey, number>>;
  category: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
  set_id: string | null;
  qidx: number;
}

export interface QuestionSet {
  id: string;
  type: ItemTypeKey;
  level: number;
  category: string;
  item_ids: string[];
  script?: ScriptLine[];
  graphic?: GraphicTable;
  title?: string;
  passage?: string;
  passages?: PassageBlock[];
}

const PART5_GRAMMAR_W: Partial<Record<SkillKey, number>> = { grammar: 0.8, vocab: 0.2 };
const PART5_VOCAB_W: Partial<Record<SkillKey, number>> = { vocab: 0.8, grammar: 0.2 };
const POS_GROUP: Record<string, string> = { 前: '機能語', 接: '機能語', 副: '機能語' };

function splitMeaning(m: string): Set<string> {
  return new Set(
    m
      .split(/[・、,，;／/]/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function partWeights(typ: ItemTypeKey): Partial<Record<SkillKey, number>> {
  const part = ITEM_TYPES[typ].part as PartKey;
  return { ...PART_BY_KEY[part].weights };
}

export function loadContent(): { items: Record<string, Item>; sets: Record<string, QuestionSet> } {
  const items: Record<string, Item> = {};
  const sets: Record<string, QuestionSet> = {};

  for (const row of rawContent.vocab) {
    const level = Number(row.level);
    items[row.id] = {
      id: row.id,
      type: 'vocab',
      level,
      b: levelToB(level),
      a: ITEM_A * 1.2,
      c: ITEM_TYPES.vocab.c,
      weights: { vocab: 1.0 },
      category: row.pos,
      data: { word: row.word, pos: row.pos, meaning: row.meaning, example: row.example ?? '' },
      set_id: null,
      qidx: 0,
    };
  }

  const singleTypes: ('part1' | 'part2' | 'part5')[] = ['part1', 'part2', 'part5'];
  for (const typ of singleTypes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const rawQ of (rawContent[typ] as any[]) ?? []) {
      const level = Number(rawQ.level);
      const q = typ === 'part1' ? { ...rawQ, choices: rawQ.statements } : rawQ;
      const w =
        typ === 'part5'
          ? q.category === '語彙'
            ? PART5_VOCAB_W
            : PART5_GRAMMAR_W
          : partWeights(typ);
      items[q.id] = {
        id: q.id,
        type: typ,
        level,
        b: levelToB(level),
        a: ITEM_A,
        c: 1.0 / q.choices.length,
        weights: { ...(q.weights ?? w) },
        category: q.category,
        data: q,
        set_id: null,
        qidx: 0,
      };
    }
  }

  const setTypes: ('part3' | 'part4' | 'part6' | 'part7')[] = ['part3', 'part4', 'part6', 'part7'];
  for (const typ of setTypes) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const rawSt of (rawContent[typ] as any[]) ?? []) {
      const item_ids: string[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (rawSt.questions as any[]).forEach((q, i) => {
        const level = Number(q.level ?? rawSt.level);
        const iid = `${rawSt.id}_q${i + 1}`;
        item_ids.push(iid);
        items[iid] = {
          id: iid,
          type: typ,
          level,
          b: levelToB(level),
          a: ITEM_A,
          c: 1.0 / q.choices.length,
          weights: { ...(q.weights ?? partWeights(typ)) },
          category: rawSt.category,
          data: q,
          set_id: rawSt.id,
          qidx: i,
        };
      });
      sets[rawSt.id] = {
        id: rawSt.id,
        type: typ,
        level: Number(rawSt.level),
        category: rawSt.category,
        item_ids,
        script: rawSt.script,
        graphic: rawSt.graphic,
        title: rawSt.title,
        passage: rawSt.passage,
        passages: rawSt.passages,
      };
    }
  }

  return { items, sets };
}

export function vocabChoices(
  item: Item,
  items: Record<string, Item>,
  rng: SeededRNG,
  n = 4
): [string[], number] {
  const target = splitMeaning(item.data.meaning);
  const pool = Object.values(items).filter((it) => it.type === 'vocab' && it.id !== item.id);
  const group = POS_GROUP[item.data.pos] ?? item.data.pos;
  const samePos = pool.filter((it) => (POS_GROUP[it.data.pos] ?? it.data.pos) === group);
  const cands = [...(samePos.length >= n * 3 ? samePos : pool)];
  rng.shuffle(cands);

  const picked: string[] = [];
  const used = new Set<string>(target);
  for (const it of cands) {
    const toks = splitMeaning(it.data.meaning);
    let overlap = false;
    for (const t of toks) {
      if (used.has(t)) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;
    picked.push(it.data.meaning);
    for (const t of toks) used.add(t);
    if (picked.length === n - 1) break;
  }
  const choices = [...picked, item.data.meaning];
  rng.shuffle(choices);
  return [choices, choices.indexOf(item.data.meaning)];
}
