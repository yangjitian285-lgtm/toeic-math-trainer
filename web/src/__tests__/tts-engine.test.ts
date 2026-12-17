/**
 * 読み上げエンジンの動作確認（ブラウザの speechSynthesis を模したもので検証）。
 * 実際のブラウザでよく起きる「onend が来ない」「声が使えない」「別の読み上げで割り込まれる」を再現する。
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Ev = { error: string };
class FakeUtterance {
  text: string;
  voice: { name: string; voiceURI: string } | null = null;
  lang = '';
  rate = 1;
  pitch = 1;
  volume = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: Ev) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

const VOICES = [
  { name: 'Bells', lang: 'en-US', localService: true, default: false, voiceURI: 'bells' },
  { name: 'Microsoft Zira - English (United States)', lang: 'en-US', localService: true, default: false, voiceURI: 'zira' },
  { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true, default: false, voiceURI: 'david' },
  { name: 'Google US English', lang: 'en-US', localService: false, default: false, voiceURI: 'google-us' },
  { name: 'Google UK English Male', lang: 'en-GB', localService: false, default: false, voiceURI: 'google-uk-male' },
  { name: 'Microsoft Haruka', lang: 'ja-JP', localService: true, default: true, voiceURI: 'haruka' },
];

class FakeSynth {
  speaking = false;
  pending = false;
  paused = false;
  spoken: FakeUtterance[] = [];
  queue: FakeUtterance[] = [];
  cur: FakeUtterance | null = null;
  timers: ReturnType<typeof setTimeout>[] = [];
  /** onend を送らない（Chrome の不具合の再現） */
  dropEnd = false;
  /** この声は失敗する */
  broken = new Set<string>();
  /** この声は始まりもエラーも来ない（オンラインの声が応答しない状態の再現） */
  hang = new Set<string>();
  getVoices() {
    return VOICES;
  }
  addEventListener() {}
  speak(u: FakeUtterance) {
    this.spoken.push(u);
    this.queue.push(u);
    this.pending = this.speaking;
    this.pump();
  }
  pump() {
    if (this.cur || this.queue.length === 0) return;
    const u = this.queue.shift()!;
    this.cur = u;
    this.speaking = true;
    this.pending = this.queue.length > 0;
    this.timers.push(
      setTimeout(() => {
        if (this.cur !== u) return;
        if (u.voice && this.hang.has(u.voice.voiceURI)) return;
        if (u.voice && this.broken.has(u.voice.voiceURI)) {
          this.cur = null;
          this.speaking = false;
          u.onerror?.({ error: 'synthesis-failed' });
          this.pump();
          return;
        }
        u.onstart?.();
        this.timers.push(
          setTimeout(() => {
            if (this.cur !== u) return;
            this.cur = null;
            this.speaking = false;
            if (!this.dropEnd) u.onend?.();
            this.pump();
          }, 300)
        );
      }, 20)
    );
  }
  cancel() {
    const all = [...(this.cur ? [this.cur] : []), ...this.queue];
    this.cur = null;
    this.queue = [];
    this.speaking = false;
    this.pending = false;
    all.forEach((u) => u.onerror?.({ error: 'interrupted' }));
  }
  pause() {}
  resume() {}
}

const g = globalThis as unknown as Record<string, unknown>;
let synth: FakeSynth;
let tts: typeof import('../utils/tts');

beforeAll(async () => {
  vi.useFakeTimers();
  synth = new FakeSynth();
  g.window = globalThis;
  g.speechSynthesis = synth;
  g.SpeechSynthesisUtterance = FakeUtterance;
  vi.resetModules();
  tts = await import('../utils/tts');
});

afterAll(() => {
  vi.useRealTimers();
  delete g.speechSynthesis;
  delete g.SpeechSynthesisUtterance;
  delete g.window;
});

beforeEach(() => {
  tts.stopSpeech();
  vi.advanceTimersByTime(1000);
  synth.spoken = [];
  synth.dropEnd = false;
  synth.broken.clear();
  synth.hang.clear();
  tts.setPreferredVoice('');
  tts.resetVoiceFailures();
});

describe('tts engine', () => {
  it('reads every segment in order with one consistent, non-novelty voice', () => {
    const statuses: string[] = [];
    tts.speakSegments([{ text: 'grain' }, { text: 'boundary' }, { text: 'annealing at 1200 °C' }], 1, 1, (s) => statuses.push(s));
    vi.advanceTimersByTime(5000);
    expect(synth.spoken.map((u) => u.text)).toEqual(['grain', 'boundary', 'annealing at 1200 degrees Celsius']);
    const voices = new Set(synth.spoken.map((u) => u.voice?.voiceURI));
    expect(voices.size).toBe(1);
    expect(voices.has('bells')).toBe(false);
    expect(synth.spoken[0].lang).toBe('en-US');
    expect(statuses.at(-1)).toBe('再生終了');
  });

  it('a new reading stops the previous one instead of overlapping', () => {
    const first: [string, boolean][] = [];
    tts.speakSegments([{ text: 'one' }, { text: 'two' }, { text: 'three' }], 1, 1, (s, p) => first.push([s, p]));
    vi.advanceTimersByTime(100);
    const stopSecond = tts.speakSegments([{ text: 'dislocation' }], 1, 1, () => {});
    vi.advanceTimersByTime(5000);
    expect(synth.spoken.map((u) => u.text)).toEqual(['one', 'dislocation']);
    expect(first.at(-1)).toEqual(['', false]);
    stopSecond();
  });

  it("an old button's stop does not silence the current reading", () => {
    const stopFirst = tts.speakSegments([{ text: 'one' }], 1, 1, () => {});
    vi.advanceTimersByTime(100);
    tts.speakSegments([{ text: 'two' }, { text: 'three' }], 1, 1, () => {});
    vi.advanceTimersByTime(150);
    stopFirst();
    vi.advanceTimersByTime(5000);
    expect(synth.spoken.map((u) => u.text)).toEqual(['one', 'two', 'three']);
  });

  it('keeps going when the browser never sends onend', () => {
    synth.dropEnd = true;
    const statuses: string[] = [];
    tts.speakSegments([{ text: 'first' }, { text: 'second' }], 1, 1, (s) => statuses.push(s));
    vi.advanceTimersByTime(8000);
    expect(synth.spoken.map((u) => u.text)).toEqual(['first', 'second']);
    expect(statuses.at(-1)).toBe('再生終了');
  });

  it('falls back to another voice when the chosen one fails', () => {
    tts.setPreferredVoice('google-us');
    synth.broken.add('google-us');
    tts.speakSegments([{ text: 'precipitate' }, { text: 'matrix' }], 1, 1, () => {});
    vi.advanceTimersByTime(5000);
    const texts = synth.spoken.map((u) => `${u.text}:${u.voice?.voiceURI}`);
    expect(texts[0]).toBe('precipitate:google-us');
    expect(texts[1]).toMatch(/^precipitate:(zira|david)$/);
    expect(texts.at(-1)).toMatch(/^matrix:(zira|david)$/);
  });

  it('uses the voice chosen in settings', () => {
    tts.setPreferredVoice('david');
    tts.speakSegments([{ text: 'texture' }], 1, 1, () => {});
    vi.advanceTimersByTime(2000);
    expect(synth.spoken[0].voice?.voiceURI).toBe('david');
  });

  it('gives different voices to different speakers in a dialogue', () => {
    tts.speakSegments([{ text: 'Hello.', voice: 'M' }, { text: 'Hi.', voice: 'W' }], 1, 3, () => {});
    vi.advanceTimersByTime(5000);
    const [m, w] = synth.spoken;
    expect(m.voice?.voiceURI).not.toBe(w.voice?.voiceURI);
    expect(['david', 'google-uk-male']).toContain(m.voice?.voiceURI);
  });

  it('prefers a voice on the device over an online voice', () => {
    tts.speakSegments([{ text: 'creep' }], 1, 1, () => {});
    vi.advanceTimersByTime(2000);
    expect(['zira', 'david']).toContain(synth.spoken[0].voice?.voiceURI);
  });

  it('gives up on a silent online voice within a few seconds and reads with a device voice', () => {
    tts.setPreferredVoice('google-us');
    synth.hang.add('google-us');
    const statuses: string[] = [];
    tts.speakSegments([{ text: 'texture' }], 1, 1, (s) => statuses.push(s));
    vi.advanceTimersByTime(3000);
    const voices = synth.spoken.map((u) => u.voice?.voiceURI);
    expect(voices[0]).toBe('google-us');
    expect(voices[1]).toMatch(/^(zira|david)$/);
    vi.advanceTimersByTime(2000);
    expect(statuses.at(-1)).toBe('再生終了');
    expect(tts.lastSpeechReport().startedMs).not.toBeNull();
  });

  it('remembers an online voice that stalled when the user presses again', () => {
    tts.setPreferredVoice('google-uk-male');
    synth.hang.add('google-uk-male');
    tts.speakSegments([{ text: 'first' }], 1, 1, () => {});
    vi.advanceTimersByTime(1800);
    tts.speakSegments([{ text: 'second' }], 1, 1, () => {});
    vi.advanceTimersByTime(2000);
    const second = synth.spoken.find((u) => u.text === 'second');
    expect(second?.voice?.voiceURI).not.toBe('google-uk-male');
  });

  it('falls back to the browser default when every voice fails', () => {
    for (const v of ['zira', 'david', 'google-us', 'google-uk-male']) synth.hang.add(v);
    tts.speakSegments([{ text: 'void' }], 1, 1, () => {});
    vi.advanceTimersByTime(15000);
    const last = synth.spoken.at(-1)!;
    expect(last.voice).toBeNull();
    expect(last.lang).toBe('en-US');
  });
});
