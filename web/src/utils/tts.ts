/**
 * ブラウザの音声合成（Web Speech API）で英語を読み上げる。
 *
 * ブラウザごとの不具合を避けるための工夫:
 * - 声は 1 つに固定（以前は語ごとにランダムな声で、アクセントが毎回変わったり、
 *   Mac / iPhone の「Bells」「Bad News」など歌う・ふざけた声が選ばれたりした）。
 * - 同時に再生するのは 1 つだけ。新しい読み上げを始めると前のものは止まる（重なり・割り込み防止）。
 * - cancel() の直後に speak() すると無音になる Chrome の不具合 → 少し待ってから話す。
 * - 読み上げ中のオブジェクトがガベージコレクションされ onend が来ない Chrome の不具合 → 参照を保持。
 * - Google の声は約 15 秒で途切れる → 長い文は区切り、定期的に pause/resume。
 * - onend が来ない・始まらない時は監視して先へ進む。声が使えない時は別の声で読み直す。
 * - 記号・単位は speakable() で読み方に直す（°C → degrees Celsius など）。
 */
import { chunkLong, speakable, splitSentences } from './speakable';

export interface ScriptLine {
  speaker: string;
  text: string;
}

export interface TtsSegment {
  text: string;
  voice?: string;
  pause?: number;
}

export type StatusFn = (status: string, playing: boolean) => void;

// --------------------------------------------------------------------------- 環境
function synthOrNull(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance === 'undefined') return null;
  return window.speechSynthesis;
}

export function ttsSupported(): boolean {
  return synthOrNull() !== null;
}

const UA = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const IS_ANDROID = /android/i.test(UA);
const IS_IOS = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && typeof document !== 'undefined' && 'ontouchend' in document);

// --------------------------------------------------------------------------- 声の一覧と選び方
/** 遊び用・ロボット的な声（Mac / iPhone）。自動では選ばない。 */
const NOVELTY_RE =
  /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|princess|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|junior|ralph|kathy|fred)\b/i;
const MALE_RE =
  /\b(male|david|mark|guy|daniel|george|alex|ryan|james|thomas|christopher|eric|roger|william|liam|andrew|brian|aaron|arthur|oliver|rishi|tom|evan|nathan|gordon|lee|steffan|davis|tony|jason|brandon|ken|connor|duncan|prabhat|wayne|mitchell|neil|luke|sam|jacob|kenneth)\b/i;
const FEMALE_RE =
  /\b(female|zira|aria|jenny|susan|samantha|karen|moira|tessa|hazel|libby|sonia|natasha|catherine|michelle|emma|ava|allison|serena|victoria|nicky|kate|fiona|veena|jane|nancy|sara|amber|ashley|cora|elizabeth|monica|clara|emily|isla|maisie|molly|neerja|leah|rosa|imani|luna|mia|heera|linda)\b|google us english/i;

let voiceCache: SpeechSynthesisVoice[] = [];
let voiceSig = '';
const voiceListeners = new Set<() => void>();
let preferredURI = '';
/** この起動中に再生できなかった声（次からは自動では選ばない） */
const failedVoices = new Set<string>();

function langOf(v: SpeechSynthesisVoice): string {
  return (v.lang || '').replace('_', '-').toLowerCase();
}

function isEnglish(v: SpeechSynthesisVoice): boolean {
  return /^en(-|$)/.test(langOf(v));
}

function refreshVoices(): void {
  const synth = synthOrNull();
  if (!synth) return;
  let list: SpeechSynthesisVoice[] = [];
  try {
    list = synth.getVoices();
  } catch {
    list = [];
  }
  if (list.length === 0) return;
  const sig = list.map((v) => v.voiceURI).join('|');
  if (sig !== voiceSig) {
    voiceSig = sig;
    voiceCache = list;
    voiceListeners.forEach((f) => f());
  } else {
    voiceCache = list;
  }
}

/** 自動で選ぶ時の点数（高いほど優先）。英語以外は対象外。 */
export function voiceScore(v: SpeechSynthesisVoice): number {
  if (!isEnglish(v)) return -1000;
  const name = v.name || '';
  if (NOVELTY_RE.test(name)) return -100;
  const lang = langOf(v);
  let s = 0;
  if (lang === 'en-us') s += 40;
  else if (lang === 'en-gb') s += 32;
  else if (lang === 'en-ca' || lang === 'en-au') s += 24;
  else if (lang === 'en-ie' || lang === 'en-nz') s += 18;
  else s += 10;
  if (/natural|neural|premium|enhanced/i.test(name)) s += 30;
  else if (/^google/i.test(name)) s += 18;
  else if (/samantha|daniel|karen|moira|tessa|serena/i.test(name)) s += 15;
  else if (/zira|david|mark|hazel|george|susan/i.test(name)) s += 10;
  if (/\b(aria|jenny|ava|emma|samantha|guy|andrew)\b|google us english/i.test(name)) s += 3;
  if (/\bana\b/i.test(name)) s -= 25; // 子どもの声
  if (v.localService) s += 4;
  if (v.default) s += 2;
  return s;
}

/** 英語の声（おすすめ順） */
export function englishVoices(): SpeechSynthesisVoice[] {
  if (voiceCache.length === 0) refreshVoices();
  return voiceCache.filter(isEnglish).sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name));
}

export function onVoicesChanged(f: () => void): () => void {
  voiceListeners.add(f);
  return () => {
    voiceListeners.delete(f);
  };
}

/** 設定で選んだ声（voiceURI。空なら自動） */
export function setPreferredVoice(uri: string | undefined): void {
  preferredURI = uri || '';
}

/** 自動で選ばれる声 */
export function autoVoice(): SpeechSynthesisVoice | null {
  return englishVoices().find((v) => voiceScore(v) > 0 && !failedVoices.has(v.voiceURI)) ?? englishVoices()[0] ?? null;
}

/** 実際に使う声（設定の声 → 自動） */
export function mainVoice(): SpeechSynthesisVoice | null {
  if (preferredURI && !failedVoices.has(preferredURI)) {
    const v = voiceCache.find((x) => x.voiceURI === preferredURI);
    if (v) return v;
  }
  return autoVoice();
}

/** 声が使えなかった時の代わり（端末内の声を優先） */
function fallbackVoice(not: SpeechSynthesisVoice | null): SpeechSynthesisVoice | null {
  const list = englishVoices().filter((v) => v.voiceURI !== not?.voiceURI && !failedVoices.has(v.voiceURI) && voiceScore(v) > 0);
  return list.find((v) => v.localService) ?? list[0] ?? null;
}

const ROLE_PITCH: Record<string, number> = { M: 0.9, M2: 0.8, W: 1.1, W2: 1.2, N: 1.0 };

/** 会話の話し手（M / W / M2 / W2）ごとの声。N は設定の声。 */
function voiceForRole(role: string, seed: number): { voice: SpeechSynthesisVoice | null; pitch: number } {
  const main = mainVoice();
  if (!role || role === 'N') return { voice: main, pitch: 1 };
  const good = englishVoices().filter((v) => voiceScore(v) >= 20 && !failedVoices.has(v.voiceURI));
  const wantMale = role.startsWith('M');
  const pool = good.filter((v) => (wantMale ? MALE_RE.test(v.name) && !/female/i.test(v.name) : FEMALE_RE.test(v.name) && !MALE_RE.test(v.name.replace(/female/gi, ''))));
  if (pool.length > 0) {
    // 音質の良い上位 3 つから、話し手ごとに違う声を選ぶ
    const top = pool.slice(0, Math.min(pool.length, 3));
    const off = role.endsWith('2') ? 1 : 0;
    const voice = top[(seed + off) % top.length];
    const samePerson = off === 1 && top.length === 1;
    return { voice, pitch: samePerson ? ROLE_PITCH[role] ?? 1 : 1 };
  }
  // 男女の声が見つからない時は、同じ声の高さを変えて区別する
  return { voice: main, pitch: ROLE_PITCH[role] ?? 1 };
}

// --------------------------------------------------------------------------- 起動時の準備
let installed = false;
function install(): void {
  if (installed) return;
  const synth = synthOrNull();
  if (!synth) return;
  installed = true;
  refreshVoices();
  // Chrome は声の一覧を非同期に読み込む
  if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', refreshVoices);
  else synth.onvoiceschanged = refreshVoices;
  // 声の一覧が来ない環境（一部の Safari）向けに数回だけ取り直す
  let tries = 0;
  const poll = window.setInterval(() => {
    refreshVoices();
    if (voiceCache.length > 0 || ++tries > 20) window.clearInterval(poll);
  }, 250);
  // iPhone / iPad: 最初の読み上げはタップの中で始める必要がある → 最初のタップで無音の読み上げをして解錠
  if (IS_IOS && typeof document !== 'undefined') {
    const unlock = () => {
      document.removeEventListener('touchend', unlock, true);
      document.removeEventListener('click', unlock, true);
      try {
        if (!synth.speaking && !synth.pending) {
          const u = new SpeechSynthesisUtterance(' ');
          u.volume = 0;
          synth.speak(u);
        }
      } catch {
        // ignore
      }
    };
    document.addEventListener('touchend', unlock, true);
    document.addEventListener('click', unlock, true);
  }
}
install();

function waitForVoices(ms: number): Promise<void> {
  return new Promise((resolve) => {
    if (voiceCache.length > 0) return resolve();
    const t0 = Date.now();
    const id = window.setInterval(() => {
      refreshVoices();
      if (voiceCache.length > 0 || Date.now() - t0 > ms) {
        window.clearInterval(id);
        resolve();
      }
    }, 100);
  });
}

// --------------------------------------------------------------------------- 文の分割
/** 会話スクリプトを「1 文 = 1 区切り」に分ける（シャドーイング・ディクテーションの単位） */
export function segmentsFromScript(script: ScriptLine[]): TtsSegment[] {
  const segs: TtsSegment[] = [];
  for (const line of script) {
    const parts = splitSentences(line.text);
    parts.forEach((p, j) => {
      segs.push({ text: p, voice: line.speaker || 'N', pause: j < parts.length - 1 ? 200 : 550 });
    });
  }
  return segs;
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 997;
}

interface Unit {
  text: string;
  role: string;
  pause: number;
  seg: number;
}

function buildUnits(segments: TtsSegment[]): Unit[] {
  const units: Unit[] = [];
  segments.forEach((seg, si) => {
    const spoken = speakable(seg.text || '');
    if (!spoken) return;
    const sentences = splitSentences(spoken).flatMap((s) => chunkLong(s, 200));
    sentences.forEach((text, j) => {
      const last = j === sentences.length - 1;
      units.push({ text, role: seg.voice || 'N', pause: last ? seg.pause ?? 300 : 120, seg: si });
    });
  });
  return units;
}

// --------------------------------------------------------------------------- 再生
interface Session {
  preempt: () => void;
}

/** いま再生中の読み上げ（同時に 1 つだけ） */
let current: Session | null = null;
/** 再生中の発話を保持（Chrome で onend が来なくなるガベージコレクションの不具合対策） */
const alive = new Set<SpeechSynthesisUtterance>();

export function stopSpeech(): void {
  current?.preempt();
  current = null;
  synthOrNull()?.cancel();
}

/**
 * 読み上げる。戻り値は停止関数（この読み上げがもう終わっている・他に取って代わられている時は何もしない）。
 * onStatus は「再生中…」などの表示と、再生中かどうかを受け取る。
 */
export function speakSegments(segments: TtsSegment[], rate: number, seed: number, onStatus: StatusFn): () => void {
  const synth = synthOrNull();
  if (!synth) {
    onStatus('このブラウザは音声の読み上げに対応していません', false);
    return () => {};
  }
  install();

  // 前の読み上げを止める（別のボタンの音と重ならないように）
  current?.preempt();

  const units = buildUnits(segments);
  if (units.length === 0) {
    onStatus('', false);
    return () => {};
  }

  let cancelled = false;
  let finished = false;
  let failures = 0;
  let idx = 0;
  const timers = new Set<number>();
  const intervals = new Set<number>();
  const later = (f: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      f();
    }, ms);
    timers.add(id);
  };
  const clearAll = () => {
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    intervals.forEach((id) => window.clearInterval(id));
    intervals.clear();
  };

  const session: Session = {
    preempt: () => {
      if (cancelled || finished) return;
      cancelled = true;
      clearAll();
      onStatus('', false);
    },
  };
  current = session;

  const end = (msg: string) => {
    if (finished) return;
    finished = true;
    clearAll();
    if (current === session) current = null;
    onStatus(msg, false);
  };

  const rateValue = Math.max(0.3, Math.min(3, rate || 1));

  const playNext = () => {
    if (cancelled || finished) return;
    if (idx >= units.length) {
      end(failures > 0 && failures >= units.length ? '音声を再生できませんでした。「記録・設定」で別の声を選んでください' : '再生終了');
      return;
    }
    const unit = units[idx++];
    onStatus(segments.length > 1 ? `再生中… (${unit.seg + 1}/${segments.length})` : '再生中…', true);
    speakUnit(unit, null);
  };

  const speakUnit = (unit: Unit, forced: SpeechSynthesisVoice | null) => {
    const picked = forced ? { voice: forced, pitch: 1 } : voiceForRole(unit.role, seed);
    const voice = picked.voice;
    const u = new SpeechSynthesisUtterance(unit.text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang.replace('_', '-');
    } else {
      u.lang = 'en-US';
    }
    u.rate = rateValue;
    u.pitch = picked.pitch;
    u.volume = 1;
    alive.add(u);

    const remote = voice ? !voice.localService : false;
    const googleRemote = Boolean(voice && remote && /google/i.test(voice.name));
    const t0 = Date.now();
    // 読み終わるまでの目安（これを大きく超えたら止まったとみなす）
    const expected = (unit.text.length / (14 * rateValue)) * 1000;
    let started = false;
    let done = false;
    let idle = 0;
    let lastKeep = Date.now();
    let watch = 0;

    const finish = (ok: boolean, err?: string) => {
      if (done) return;
      done = true;
      alive.delete(u);
      window.clearInterval(watch);
      intervals.delete(watch);
      if (cancelled || finished) return;
      if (ok) {
        later(playNext, unit.pause);
        return;
      }
      if (err === 'interrupted' || err === 'canceled') {
        // ほかのアプリやページが読み上げを止めた
        session.preempt();
        if (current === session) current = null;
        return;
      }
      if (err === 'not-allowed') {
        end('ブラウザが自動再生を止めました。もう一度ボタンを押してください');
        return;
      }
      // 声が使えない（オフライン・未ダウンロードなど）→ 別の声で読み直す
      if (voice && !forced && !/^audio-/.test(err ?? '')) {
        failedVoices.add(voice.voiceURI);
        const alt = fallbackVoice(voice);
        if (alt) {
          synth.cancel();
          later(() => speakUnit(unit, alt), 150);
          return;
        }
      }
      failures++;
      later(playNext, 100);
    };

    u.onstart = () => {
      started = true;
    };
    u.onend = () => finish(true);
    u.onerror = (ev) => finish(false, (ev as SpeechSynthesisErrorEvent).error);

    watch = window.setInterval(() => {
      if (done || cancelled || finished) {
        window.clearInterval(watch);
        return;
      }
      const el = Date.now() - t0;
      if (!started) {
        if (synth.paused) synth.resume();
        if (el > (remote ? 6000 : 4000)) {
          if (!remote && synth.speaking) {
            // 開始の通知がないまま話している環境もある → 話し終わるまで待つ
            started = true;
          } else {
            // オンラインの声が始まらない（通信・サーバーの不調）→ 別の声へ
            finish(false, 'timeout');
            synth.cancel();
          }
        }
        return;
      }
      // 話し終わったのに onend が来ない
      if (!synth.speaking && !synth.pending) {
        if (++idle >= 3) {
          finish(true);
          return;
        }
      } else {
        idle = 0;
      }
      // 目安の時間を大きく超えても終わらない → 固まったとみなして先へ
      if (el > expected * 3 + 15000) {
        finish(true);
        synth.cancel();
        return;
      }
      // Google の声が約 15 秒で止まる不具合の回避（Android では pause が停止になるので行わない）
      if (googleRemote && !IS_ANDROID && Date.now() - lastKeep > 9000) {
        synth.pause();
        synth.resume();
        lastKeep = Date.now();
      }
    }, 250);
    intervals.add(watch);

    try {
      synth.speak(u);
    } catch {
      finish(false, 'exception');
    }
  };

  // 開始（Chrome: cancel 直後の speak は無音になることがあるので、話し中だった時は少し待つ）
  const busy = synth.speaking || synth.pending;
  synth.cancel();
  if (synth.paused) synth.resume();
  const begin = () => {
    if (cancelled || finished) return;
    playNext();
  };
  if (voiceCache.length === 0) {
    onStatus('音声を準備中…', true);
    void waitForVoices(1500).then(begin);
  } else if (busy) {
    later(begin, 80);
  } else {
    begin();
  }

  return () => {
    if (cancelled || finished) return;
    cancelled = true;
    clearAll();
    if (current === session) {
      current = null;
      synth.cancel();
    }
    onStatus('', false);
  };
}
