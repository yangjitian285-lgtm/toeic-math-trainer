import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '..');
const dataDir = path.resolve(webDir, '..', 'data');
const outFile = path.resolve(webDir, 'src', 'data', 'content.json');

function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, '');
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
  return body
    .map((cols) => Object.fromEntries(header.map((h, idx) => [h.trim(), (cols[idx] ?? '').trim()])))
    .filter((r) => r.id);
}

const readJson = (name) => {
  const p = path.join(dataDir, name);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : [];
};

const vocab = parseCSV(fs.readFileSync(path.join(dataDir, 'vocab.csv'), 'utf8')).map((r) => ({
  id: r.id,
  word: r.word,
  pos: r.pos,
  meaning: r.meaning,
  level: Number(r.level),
  example: r.example || '',
}));

const payload = {
  vocab,
  part1: readJson('part1.json'),
  part2: readJson('part2.json'),
  part3: readJson('part3.json'),
  part4: readJson('part4.json'),
  part5: readJson('part5.json'),
  part6: readJson('part6.json'),
  part7: readJson('part7.json'),
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(payload), 'utf8');
console.log(
  `Synced content.json: vocab=${vocab.length}, p1=${payload.part1.length}, p2=${payload.part2.length}, p3=${payload.part3.length} sets, p4=${payload.part4.length} sets, p5=${payload.part5.length}, p6=${payload.part6.length} sets, p7=${payload.part7.length} sets`
);
