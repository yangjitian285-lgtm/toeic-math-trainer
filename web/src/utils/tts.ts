export interface ScriptLine {
  speaker: string;
  text: string;
}

export interface TtsSegment {
  text: string;
  voice?: string;
  pause?: number;
}

const MALE_RE =
  /david|mark|guy|daniel|george|male|fred|alex|ryan|james|thomas|christopher|eric|roger|william|liam|andrew|brian/i;
const FEMALE_RE =
  /zira|aria|jenny|susan|female|samantha|karen|moira|tessa|hazel|libby|sonia|natasha|catherine|michelle|emma|ava|allison|serena|victoria|google us english|google uk english female/i;

const PITCH: Record<string, number> = { M: 0.9, M2: 0.75, W: 1.1, W2: 1.25, N: 1.0 };

export function segmentsFromScript(script: ScriptLine[]): TtsSegment[] {
  const segs: TtsSegment[] = [];
  for (const line of script) {
    const parts = line.text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    parts.forEach((p, j) => {
      segs.push({
        text: p,
        voice: line.speaker || 'N',
        pause: j < parts.length - 1 ? 200 : 550,
      });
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

function pickVoice(role: string, seed: number): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const vs = window.speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
  if (vs.length === 0) return null;
  let pool = vs;
  if (role.startsWith('M')) pool = vs.filter((v) => MALE_RE.test(v.name));
  else if (role.startsWith('W')) pool = vs.filter((v) => FEMALE_RE.test(v.name) && !MALE_RE.test(v.name));
  if (pool.length === 0) pool = vs;
  const off = role.endsWith('2') ? 1 : 0;
  return pool[(seed + off) % pool.length];
}

export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakSegments(
  segments: TtsSegment[],
  rate: number,
  seed: number,
  onStatus: (status: string, playing: boolean) => void
): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onStatus('このブラウザは音声合成に対応していません', false);
    return () => {};
  }
  const synth = window.speechSynthesis;
  let cancelled = false;
  let idx = 0;
  let timer: number | null = null;

  const cancel = () => {
    cancelled = true;
    if (timer !== null) window.clearTimeout(timer);
    synth.cancel();
    onStatus('', false);
  };

  const next = () => {
    if (cancelled) return;
    if (idx >= segments.length) {
      onStatus('再生終了', false);
      return;
    }
    const seg = segments[idx++];
    if (!seg.text.trim()) {
      next();
      return;
    }
    const u = new SpeechSynthesisUtterance(seg.text);
    const voice = pickVoice(seg.voice || 'N', seed);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else {
      u.lang = 'en-US';
    }
    u.rate = rate;
    u.pitch = PITCH[seg.voice || 'N'] ?? 1.0;
    u.onend = () => {
      if (!cancelled) timer = window.setTimeout(next, seg.pause ?? 300);
    };
    u.onerror = (ev) => {
      if (cancelled) return;
      if (ev.error === 'not-allowed') {
        onStatus('再生ボタンを押してください', false);
      } else {
        timer = window.setTimeout(next, 100);
      }
    };
    onStatus(`再生中… (${idx}/${segments.length})`, true);
    synth.speak(u);
  };

  synth.cancel();
  if (synth.getVoices().length === 0) {
    let started = false;
    const kick = () => {
      if (!started && !cancelled) {
        started = true;
        next();
      }
    };
    synth.onvoiceschanged = kick;
    timer = window.setTimeout(kick, 500);
  } else {
    next();
  }

  return cancel;
}
