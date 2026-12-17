/**
 * 画面に表示する英文を、ブラウザの音声合成が正しく読める形に直す（表示そのものは変えない）。
 *
 * 音声合成は「°C」「μm」「10^-3」「{110}」「HfMoNbTaTi」のような記号・単位・化学式を
 * 「キャレット」「左かっこ」と読んだり、でたらめな音にしたりする。研究発表での実際の読み方に揃える。
 */

const ELEMENT_NAMES: Record<string, string> = {
  Hf: 'hafnium',
  Mo: 'molybdenum',
  Nb: 'niobium',
  Ta: 'tantalum',
  Ti: 'titanium',
  Zr: 'zirconium',
  Cr: 'chromium',
  Al: 'aluminum',
  Re: 'rhenium',
  W: 'tungsten',
  V: 'vanadium',
  Ni: 'nickel',
  Cu: 'copper',
  Fe: 'iron',
};

/** 合金の化学式（2 元素以上の連なり。例: HfMoNbTaTi, NbMoTaW） */
const ALLOY_RE = /\b(?:Hf|Mo|Nb|Ta|Ti|Zr|Cr|Al|Re|W|V)(?:Hf|Mo|Nb|Ta|Ti|Zr|Cr|Al|Re|W|V)+\b/g;
/** 単独の元素記号（英単語や単位と紛れやすい Al / Re / W / V / Co / Si は除く） */
const SYMBOL_RE = /\b(Hf|Mo|Nb|Ta|Ti|Zr|Cr|Ni|Cu|Fe)\b/g;

const GREEK: Record<string, string> = {
  α: 'alpha',
  β: 'beta',
  γ: 'gamma',
  Γ: 'gamma',
  δ: 'delta',
  Δ: 'delta',
  ε: 'epsilon',
  η: 'eta',
  θ: 'theta',
  κ: 'kappa',
  λ: 'lambda',
  μ: 'mu',
  ν: 'nu',
  π: 'pi',
  ρ: 'rho',
  σ: 'sigma',
  Σ: 'sigma',
  τ: 'tau',
  φ: 'phi',
  χ: 'chi',
  ψ: 'psi',
  ω: 'omega',
  Ω: 'omega',
};

const DIGIT_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** 数字の後の単位 → [単数, 複数] */
const UNITS: [RegExp, string, string][] = [
  [/(\d)\s*μm(?![A-Za-z])/g, 'micrometer', 'micrometers'],
  [/(\d)\s*nm(?![A-Za-z])/g, 'nanometer', 'nanometers'],
  [/(\d)\s*mm(?![A-Za-z])/g, 'millimeter', 'millimeters'],
  [/(\d)\s*cm(?![A-Za-z])/g, 'centimeter', 'centimeters'],
  [/(\d)\s*kV(?![A-Za-z])/g, 'kilovolt', 'kilovolts'],
  [/(\d)\s*mA(?![A-Za-z])/g, 'milliampere', 'milliamperes'],
  [/(\d)\s*GPa(?![A-Za-z])/g, 'gigapascal', 'gigapascals'],
  [/(\d)\s*MPa(?![A-Za-z])/g, 'megapascal', 'megapascals'],
  [/(\d)\s*kPa(?![A-Za-z])/g, 'kilopascal', 'kilopascals'],
  [/(\d)\s*Pa(?![A-Za-z])/g, 'pascal', 'pascals'],
  [/(\d)\s*kN(?![A-Za-z])/g, 'kilonewton', 'kilonewtons'],
  [/(\d)\s*kJ(?![A-Za-z])/g, 'kilojoule', 'kilojoules'],
  [/(\d)\s*J(?![A-Za-z])/g, 'joule', 'joules'],
  [/(\d)\s*W(?![A-Za-z])/g, 'watt', 'watts'],
  [/(\d)\s*K(?![A-Za-z])/g, 'kelvin', 'kelvin'],
  [/(\d)\s*Å/g, 'angstrom', 'angstroms'],
  [/(\d)\s+h(?![A-Za-z])/g, 'hour', 'hours'],
  [/(\d)\s+min(?![A-Za-z])/g, 'minute', 'minutes'],
  [/(\d)\s+ms(?![A-Za-z])/g, 'millisecond', 'milliseconds'],
  [/(\d)\s+s(?![A-Za-z])/g, 'second', 'seconds'],
];

/** 単位の直後に来ると「400-watt laser」のように単数で言う名詞 */
const ATTRIBUTIVE_NOUNS = /^\s+(?:layers?|mesh|steps?|rotation|diamond|load|laser|beam|spot|sieve|wire|plate|sheets?|grid|foil|particles?|powder|tilt|misorientation)\b/;

/** 単位を単数で読むか複数で読むか（1 / a 400-watt laser / 30 μm layers は単数） */
function unitWord(before: string, after: string, one: string, many: string): string {
  const num = before.match(/[\d.,]+$/)?.[0] ?? '';
  const head = before.slice(0, before.length - num.length);
  if (num === '1') return /\bto\s+$/.test(head) ? many : one;
  if (/\b(?:an?|one)\s+(?:[\d.,]+\s+to\s+)?$/i.test(head) || ATTRIBUTIVE_NOUNS.test(after)) return one;
  return many;
}

/** 文字ごとに区切って読ませる略語（そのままだと英単語として読まれてしまうもの） */
const SPELL_OUT = /\b(SEM|TEM|STEM|APT|HEA|RHEA|MPEA|VEC|KAM|SAED|HAADF)(s?)\b/g;

function spell(word: string): string {
  return word.split('').join('-');
}

export function speakable(input: string): string {
  let t = input;

  // 記号の揺れをそろえる
  t = t.replace(/µ/g, 'μ').replace(/[   ]/g, ' ');

  // 論文の略語
  t = t
    .replace(/\bFigs\.\s*/g, 'Figures ')
    .replace(/\bFig\.\s*/g, 'Figure ')
    .replace(/\bEqs\.\s*/g, 'Equations ')
    .replace(/\bEq\.\s*/g, 'Equation ')
    .replace(/\bRefs\.\s*/g, 'References ')
    .replace(/\bRef\.\s*/g, 'Reference ')
    .replace(/\bvs\.\s*/g, 'versus ')
    .replace(/\bapprox\.\s*/g, 'approximately ')
    .replace(/\be\.g\.,?\s*/g, 'for example, ')
    .replace(/\bi\.e\.,?\s*/g, 'that is, ');

  // 決まった言い方をする式・単位
  t = t
    .replace(/sin²ψ/g, 'sine squared psi')
    .replace(/\bSiC\b/g, 'silicon carbide')
    .replace(/\bMoO3\b/g, 'molybdenum trioxide')
    .replace(/\bRa\b/g, 'R a')
    .replace(/\bkt\b/g, 'k t')
    .replace(/\b([a-z])0\b/g, '$1 zero')
    .replace(/P\/\(vht\)/g, 'P over v h t')
    .replace(/J\/\(mol·K\)/g, 'joules per mole per kelvin')
    .replace(/kJ\/mol\b/g, 'kilojoules per mole')
    .replace(/g\/cm\^3/g, 'grams per cubic centimeter')
    .replace(/J\/mm\^3/g, 'joules per cubic millimeter')
    .replace(/\s*°C\/min\b/g, ' degrees Celsius per minute')
    .replace(/\s*°C\/s\b/g, ' degrees Celsius per second')
    .replace(/\bK\/s\b/g, 'kelvin per second')
    .replace(/\bK\/min\b/g, 'kelvin per minute')
    .replace(/\bmm\/s\b/g, 'millimeters per second')
    .replace(/\bmm\/min\b/g, 'millimeters per minute')
    .replace(/\bL\/min\b/g, 'liters per minute')
    .replace(/μm²/g, 'square micrometers')
    .replace(/mm²/g, 'square millimeters')
    .replace(/\bs\^[-−]1\b/g, 'per second')
    .replace(/\bm\^[-−]2\b/g, 'per square meter')
    .replace(/\bwt\.\s?%/g, ' weight percent')
    .replace(/\bat\.\s?%/g, ' atomic percent')
    .replace(/\bvol\.\s?%/g, ' volume percent');

  // 範囲（15–45 → 15 to 45）と人名・語の連結（Hall–Petch → Hall Petch）
  t = t
    .replace(/(\d)\s*[–—]\s*(?=\d)/g, '$1 to ')
    .replace(/([A-Za-z])\s*[–—]\s*(?=[A-Za-z])/g, '$1 ')
    .replace(/\s*[–—]\s*/g, ', ');

  // べき乗（10^-3 → 10 to the minus 3）
  t = t.replace(/([A-Za-z0-9)])\^([-−]?)(\w+)/g, (_m, base: string, neg: string, exp: string) => `${base} to the ${neg ? 'minus ' : ''}${exp}`);

  // マイナス記号・プラスマイナス・掛け算
  t = t
    .replace(/\s+−\s+/g, ' minus ')
    .replace(/−(?=\d)/g, 'minus ')
    .replace(/±\s*/g, 'plus or minus ')
    .replace(/×\s*(?=10 to the)/g, 'times ')
    .replace(/(\d)\s*×\s*(?=\d)/g, '$1 by ')
    .replace(/(\d)\s*×/g, '$1 times')
    .replace(/×/g, ' times ');

  // 温度・角度
  t = t
    .replace(/\s*°C\b/g, ' degrees Celsius')
    .replace(/\s*°F\b/g, ' degrees Fahrenheit')
    .replace(/(\d)\s*°/g, (m: string, d: string, offset: number, whole: string) =>
      `${d} ${unitWord(whole.slice(0, offset + 1), whole.slice(offset + m.length), 'degree', 'degrees')}`
    )
    .replace(/\s*°/g, ' degrees');

  // 数字の後の単位
  for (const [re, one, many] of UNITS) {
    t = t.replace(re, (m: string, d: string, offset: number, whole: string) => {
      const before = whole.slice(0, offset + 1);
      const after = whole.slice(offset + m.length);
      return `${d} ${unitWord(before, after, one, many)}`;
    });
  }
  t = t.replace(/μm\b/g, 'micrometers').replace(/Å/g, ' angstroms');

  // 結晶の面・方向（{110} → one one zero）。a/2<111> のバーガースベクトルも
  t = t.replace(/\ba\/2\s*(?=[<[])/g, 'a over 2, ');
  t = t.replace(/[{<[]\s*(\d)\s*(\d)\s*(\d)\s*[}>\]]/g, (_m, a: string, b: string, c: string) =>
    [a, b, c].map((x) => DIGIT_WORDS[Number(x)]).join(' ')
  );

  // c/a, G/R → c over a, G over R
  t = t.replace(/\b([A-Za-z])\/([A-Za-z0-9])\b/g, '$1 over $2');

  // g·b → g dot b
  t = t.replace(/([A-Za-z])·([A-Za-z])/g, '$1 dot $2').replace(/·/g, ' ');

  // #320（研磨紙の番手） → grit 320
  t = t.replace(/#(\d+)/g, 'grit $1');

  // 元素（合金の化学式 → 元素名の連なり、単独の元素記号 → 元素名）
  t = t.replace(ALLOY_RE, (m) => (m.match(/[A-Z][a-z]?/g) ?? []).map((s) => ELEMENT_NAMES[s] ?? s).join(' '));
  t = t.replace(/\bW(?=,\s*(?:Hf|Mo|Nb|Ta|Ti|Zr|Cr)\b)/g, 'tungsten');
  t = t.replace(SYMBOL_RE, (m) => ELEMENT_NAMES[m] ?? m);

  // 略語どうしのハイフン（STEM-EDS）と、単語として読まれてしまう略語
  t = t.replace(/\b([A-Z]{2,})-(?=[A-Z]{2,}\b)/g, '$1 ');
  t = t.replace(SPELL_OUT, (_m, w: string, pl: string) => spell(w) + (pl ? "'s" : ''));

  // ギリシャ文字・上付き・演算子
  t = t.replace(/[α-ωΑ-Ω]/g, (ch) => (GREEK[ch] ? ` ${GREEK[ch]} ` : ch));
  t = t.replace(/²/g, ' squared').replace(/³/g, ' cubed');
  t = t.replace(/\s*=\s*/g, ' equals ').replace(/\s+\+\s+/g, ' plus ');
  t = t.replace(/\s<\s/g, ' less than ').replace(/\s>\s/g, ' greater than ');
  t = t.replace(/[{}<>[\]]/g, ' ').replace(/~/g, ' about ');

  // 空白の整理
  return t
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,/g, ',')
    .trim();
}

// --------------------------------------------------------------------------- 文の分割
/** 文末の「.」と区別する略語（直後で文を切らない） */
const NO_SPLIT_AFTER = /(?:^|[\s(])(?:Fig|Figs|Eq|Eqs|Ref|Refs|No|Nos|Dr|Prof|Mr|Ms|Mrs|St|vs|approx|ca|cf|al|resp|e\.g|i\.e|[A-Z])\.$/;

/** 英文を文ごとに分ける（Fig. 3 / et al. / e.g. / 小数点では切らない）。 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const re = /[.!?]+["')\]]*\s+/g;
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const end = m.index + m[0].length;
    const head = text.slice(start, end).trimEnd();
    const nextCh = text.charAt(end);
    if (NO_SPLIT_AFTER.test(head) || !/[A-Z"'(“‘[]/.test(nextCh)) continue;
    out.push(head.trim());
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/** 長すぎる文を「;」「,」で分ける（一部のブラウザは長い読み上げを途中で打ち切るため）。 */
export function chunkLong(text: string, max = 200): string[] {
  if (text.length <= max) return [text];
  const mid = text.length / 2;
  let best = -1;
  const re = /[;,:]\s+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const pos = m.index + 1;
    if (best < 0 || Math.abs(pos - mid) < Math.abs(best - mid)) best = pos;
  }
  if (best < 0) {
    // 句読点がなければ中央付近の空白で切る
    const sp = text.indexOf(' ', Math.floor(mid));
    best = sp > 0 ? sp : -1;
  }
  if (best <= 0 || best >= text.length - 1) return [text];
  return [...chunkLong(text.slice(0, best).trim(), max), ...chunkLong(text.slice(best).trim(), max)];
}
