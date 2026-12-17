import { describe, expect, it } from 'vitest';
import { ALL_ITEMS, CONTENT } from '../core/content';
import { scoreDictation, scoreSpoken } from '../core/textdiff';
import { chunkLong, speakable, splitSentences } from '../utils/speakable';
import { segmentsFromScript, voiceScore } from '../utils/tts';

describe('speakable (記号・単位を読み方に直す)', () => {
  it('reads units, temperatures and powers', () => {
    expect(speakable('annealed at 1200 °C for 10 h')).toBe('annealed at 1200 degrees Celsius for 10 hours');
    expect(speakable('a vacuum of 10^-3 Pa')).toBe('a vacuum of 10 to the minus 3 pascals');
    expect(speakable('a strain rate of 1 × 10^-3 s^-1')).toBe('a strain rate of 1 times 10 to the minus 3 per second');
    expect(speakable('The powder size was 15–45 μm.')).toBe('The powder size was 15 to 45 micrometers.');
    expect(speakable('The heating rate was 10 °C/min.')).toBe('The heating rate was 10 degrees Celsius per minute.');
    expect(speakable('5–35 at.%')).toBe('5 to 35 atomic percent');
    expect(speakable('within ±3 °C')).toBe('within plus or minus 3 degrees Celsius');
    expect(speakable('after 1 h')).toBe('after 1 hour');
  });

  it('uses singular units attributively', () => {
    expect(speakable('a 400 W ytterbium fiber laser')).toBe('a 400 watt ytterbium fiber laser');
    expect(speakable('sliced into 30 μm layers')).toBe('sliced into 30 micrometer layers');
    expect(speakable('a 67° rotation')).toBe('a 67 degree rotation');
    expect(speakable('rotated by 67° between layers')).toBe('rotated by 67 degrees between layers');
  });

  it('reads crystallography, Greek letters and elements', () => {
    expect(speakable('slip on {110} planes')).toBe('slip on one one zero planes');
    expect(speakable('along the [001] zone axis')).toBe('along the zero zero one zone axis');
    expect(speakable('Cu Kα radiation')).toBe('copper K alpha radiation');
    expect(speakable('HfMoNbTaTi')).toBe('hafnium molybdenum niobium tantalum titanium');
    expect(speakable('Ta-rich regions')).toBe('tantalum-rich regions');
    expect(speakable('c/a ratio')).toBe('c over a ratio');
    expect(speakable('g·b analysis')).toBe('g dot b analysis');
    expect(speakable('Hall–Petch relationship')).toBe('Hall Petch relationship');
    expect(speakable('printed RHEAs')).toBe("printed R-H-E-A's");
    expect(speakable('as shown in Fig. 4, the grains')).toBe('as shown in Figure 4, the grains');
  });

  it('leaves plain English untouched', () => {
    for (const s of ['available', 'Could you say that again, please?', 'The results are shown below.']) {
      expect(speakable(s)).toBe(s);
    }
  });

  it('leaves no symbols that speech engines read aloud as symbols', () => {
    const texts = [
      ...ALL_ITEMS.flatMap((i) => [i.en, i.example ?? '']),
      ...CONTENT.talks.flatMap((t) => t.script.map((l) => l.text)),
      ...CONTENT.presentation.slides.flatMap((s) => s.lines.map((l) => l.en)),
    ];
    for (const t of texts) {
      const s = speakable(t);
      expect(s, t).not.toMatch(/[°^{}<>[\]×±μΩαβθλσψ²–—·#=~]/);
    }
  });
});

describe('sentence splitting', () => {
  it('does not split after abbreviations or decimals', () => {
    expect(splitSentences('As shown in Fig. 4, the grains grew. Smith et al. reported this. The size was 0.5 mm.')).toEqual([
      'As shown in Fig. 4, the grains grew.',
      'Smith et al. reported this.',
      'The size was 0.5 mm.',
    ]);
    expect(splitSentences('Thank you. Any questions?')).toEqual(['Thank you.', 'Any questions?']);
  });

  it('chunks very long sentences for speech', () => {
    const long = Array.from({ length: 12 }, (_, i) => `clause number ${i} goes here`).join(', ') + '.';
    const parts = chunkLong(long, 120);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 120)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });

  it('builds one listening segment per sentence', () => {
    const segs = segmentsFromScript([{ speaker: 'M', text: 'See Fig. 2. It shows the hardness.' }]);
    expect(segs.map((s) => s.text)).toEqual(['See Fig. 2.', 'It shows the hardness.']);
    expect(segs[0].voice).toBe('M');
  });
});

describe('voice choice', () => {
  const v = (name: string, lang: string, localService = true) => ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice;

  it('prefers natural US English voices and avoids novelty voices', () => {
    const list = [v('Bells', 'en-US'), v('Bad News', 'en-US'), v('Microsoft Zira - English (United States)', 'en-US'), v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false), v('Microsoft Haruka', 'ja-JP'), v('Google UK English Male', 'en-GB', false)];
    const ranked = [...list].sort((a, b) => voiceScore(b) - voiceScore(a));
    expect(ranked[0].name).toContain('Aria');
    expect(voiceScore(v('Bells', 'en-US'))).toBeLessThan(0);
    expect(voiceScore(v('Microsoft Haruka', 'ja-JP'))).toBeLessThan(0);
    expect(voiceScore(v('Samantha', 'en_US'))).toBeGreaterThan(voiceScore(v('Karen', 'en-AU')));
  });
});

describe('spoken scoring', () => {
  it('accepts what the voice actually said', () => {
    const ref = 'The specimens were annealed at 1200 °C for 10 h.';
    const hyp = 'the specimens were annealed at 1200 degrees Celsius for 10 hours';
    expect(scoreSpoken(ref, hyp).acc).toBe(1);
    expect(scoreSpoken(ref, hyp).acc).toBeGreaterThan(scoreDictation(ref, hyp).acc);
  });
});
