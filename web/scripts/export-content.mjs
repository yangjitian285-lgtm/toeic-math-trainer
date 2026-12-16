// data/ の教材ファイルを web/src/data/content.json に 1 本化する（npm run sync-data）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '..');
const dataDir = path.resolve(webDir, '..', 'data');
const outFile = path.resolve(webDir, 'src', 'data', 'content.json');

/** 学習段階の順番（基礎 → 研究発表）。vocab/<stage>.csv と対応。 */
const STAGES = [
  'basic', 'academic', 'science', 'lab', 'materials', 'cryst', 'defect', 'phase',
  'heat', 'deform', 'am', 'hea', 'prep', 'charac', 'data', 'paper',
];
const BASIC_TIER = { 400: 1, 600: 2, 730: 3, 860: 4 };

function parseCSV(text) {
  const clean = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((v) => v.length > 0)) rows.push(row);
  }
  const [header, ...body] = rows;
  return body.map((cols, idx) => {
    if (cols.length !== header.length) {
      throw new Error(`CSV の列数が合いません (行 ${idx + 2}): ${cols.join(' | ')}`);
    }
    return Object.fromEntries(header.map((h, j) => [h.trim(), (cols[j] ?? '').trim()]));
  });
}

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

const vocab = [];
for (const stage of STAGES) {
  const file = path.join(dataDir, 'vocab', `${stage}.csv`);
  if (!fs.existsSync(file)) continue;
  for (const r of parseCSV(fs.readFileSync(file, 'utf8'))) {
    if (!r.id) continue;
    vocab.push({
      id: r.id,
      word: r.word,
      pos: r.pos,
      meaning: r.meaning,
      stage,
      tier: stage === 'basic' ? (BASIC_TIER[Number(r.level)] ?? 1) : 0,
      example: r.example || '',
      example_ja: r.example_ja || '',
      note: r.note || '',
    });
  }
}

const payload = {
  vocab,
  grammar: readJson('grammar.json'),
  sentences: readJson('sentences.json'),
  phrases: readJson('phrases.json'),
  readings: readJson('readings.json'),
  talks: readJson('talks.json'),
  presentation: readJson('presentation.json'),
  qa: readJson('qa.json'),
};

// ID の重複チェック（全教材で一意）
const seen = new Map();
const ids = [
  ...vocab.map((v) => v.id),
  ...payload.grammar.map((g) => g.id),
  ...payload.sentences.map((s) => s.id),
  ...payload.phrases.map((p) => p.id),
  ...payload.readings.map((r) => r.id),
  ...payload.talks.map((t) => t.id),
  ...payload.presentation.slides.map((s) => s.id),
  ...payload.qa.map((q) => q.id),
];
for (const id of ids) {
  if (seen.has(id)) throw new Error(`ID が重複しています: ${id}`);
  seen.set(id, true);
}
// 研究段階どうしで同じ見出し語があれば警告（基礎語彙との重複は許容）
const wordStage = new Map();
for (const v of vocab) {
  if (v.stage === 'basic') continue;
  const key = v.word.toLowerCase();
  if (wordStage.has(key)) console.warn(`[warn] 同じ見出し語: ${v.word} (${wordStage.get(key)} / ${v.stage})`);
  else wordStage.set(key, v.stage);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload), 'utf8');
const byStage = STAGES.map((s) => `${s}=${vocab.filter((v) => v.stage === s).length}`).join(', ');
console.log(
  `Synced content.json: vocab ${vocab.length} (${byStage}), grammar ${payload.grammar.length}, sentences ${payload.sentences.length}, phrases ${payload.phrases.length}, readings ${payload.readings.length}, talks ${payload.talks.length}, slides ${payload.presentation.slides.length}, qa ${payload.qa.length}`
);
