import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Square, Volume2 } from 'lucide-react';
import type { DiffOp } from '../core/textdiff';
import { englishVoices, hashString, onVoicesChanged, speakSegments, stopSpeech, type StatusFn } from '../utils/tts';

// --------------------------------------------------------------------------- 音声認識（Web Speech API, Chrome / Edge）
interface SRLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onresult: ((ev: any) => void) | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function getRecognizerCtor(): (new () => SRLike) | null {
  if (typeof window === 'undefined') return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export interface Recognizer {
  supported: boolean;
  listening: boolean;
  transcript: string;
  error: string;
  start: () => void;
  stop: () => void;
  reset: () => void;
}

export function useRecognizer(): Recognizer {
  const ctor = useMemo(() => getRecognizerCtor(), []);
  const recRef = useRef<SRLike | null>(null);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');

  const start = () => {
    if (!ctor) return;
    // 読み上げの音をマイクが拾わないように止めておく
    stopSpeech();
    recRef.current?.abort();
    const rec = new ctor();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let txt = '';
      for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + ' ';
      setTranscript(txt.trim());
    };
    rec.onerror = (ev) => {
      setError(ev.error === 'not-allowed' ? 'マイクの使用が許可されていません' : `音声認識エラー: ${ev.error}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    setTranscript('');
    setError('');
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setError('音声認識を開始できませんでした');
    }
  };
  const stop = () => recRef.current?.stop();
  const reset = () => {
    recRef.current?.abort();
    setTranscript('');
    setError('');
    setListening(false);
  };
  useEffect(() => () => recRef.current?.abort(), []);
  return { supported: ctor !== null, listening, transcript, error, start, stop, reset };
}

/** 録音ボタン（対応ブラウザのみ表示） */
export function MicButton({ rec, label = '話す' }: { rec: Recognizer; label?: string }) {
  if (!rec.supported) return <span className="muted" style={{ fontSize: '0.8rem' }}>（音声認識は Chrome / Edge で使えます）</span>;
  return rec.listening ? (
    <button type="button" className="btn btn-danger" onClick={rec.stop}>
      <MicOff size={16} /> 停止して採点
    </button>
  ) : (
    <button type="button" className="btn" onClick={rec.start}>
      <Mic size={16} /> {label}
    </button>
  );
}

// --------------------------------------------------------------------------- 差分表示
export function DiffView({ ops }: { ops: DiffOp[] }) {
  return (
    <div className="diff-view">
      {ops.map((o, i) => {
        if (o.op === 'ok') return <span key={i} className="dw dw-ok">{o.ref} </span>;
        if (o.op === 'sub')
          return (
            <span key={i} className="dw dw-sub" title={`あなた: ${o.hyp}`}>
              <s>{o.hyp}</s>→<b>{o.ref}</b>{' '}
            </span>
          );
        if (o.op === 'del')
          return (
            <span key={i} className="dw dw-del" title="抜け">
              [{o.ref}]{' '}
            </span>
          );
        return (
          <span key={i} className="dw dw-ins" title="余分な語">
            <s>{o.hyp}</s>{' '}
          </span>
        );
      })}
    </div>
  );
}

export function DiffLegend() {
  return (
    <div className="muted" style={{ margin: '6px 0', fontSize: '0.8rem' }}>
      凡例: <span className="dw dw-sub"><s>誤</s>→<b>正</b></span> 置換 ／ <span className="dw dw-del">[語]</span> 抜け ／{' '}
      <span className="dw dw-ins"><s>語</s></span> 余分
    </div>
  );
}

// --------------------------------------------------------------------------- 再生速度
export const RATES = [0.7, 0.85, 1.0, 1.2, 1.5];

export function RateLadder({ rate, onChange }: { rate: number; onChange: (r: number) => void }) {
  return (
    <div className="seg-group" role="group" aria-label="再生速度">
      {RATES.map((r) => (
        <button key={r} type="button" className={`seg-btn ${Math.abs(rate - r) < 1e-6 ? 'active' : ''}`} onClick={() => onChange(r)}>
          {r}x
        </button>
      ))}
    </div>
  );
}

/** 1 文を読み上げる小さなボタン（再生中にもう一度押すと停止） */
export function SpeakIcon({ text, rate, voice = 'N', title = '読み上げ' }: { text: string; rate: number; voice?: string; title?: string }) {
  const cancelRef = useRef<(() => void) | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => cancelRef.current?.(), []);
  return (
    <button
      type="button"
      className={`btn btn-sm icon-btn ${on ? 'icon-btn-on' : ''}`}
      title={on ? '停止' : title}
      aria-label={on ? '停止' : title}
      aria-pressed={on}
      onClick={() => {
        if (on) {
          cancelRef.current?.();
          cancelRef.current = null;
          setOn(false);
          return;
        }
        cancelRef.current?.();
        cancelRef.current = speakSegments([{ text, voice }], rate, hashString(text), (_s, playing) => setOn(playing));
      }}
    >
      {on ? <Square size={12} /> : <Volume2 size={14} />}
    </button>
  );
}

/** 一度だけ読み上げる（自動再生用）。戻り値は停止関数。 */
export function speakOnce(text: string, rate: number, voice = 'N', onStatus: StatusFn = () => {}): () => void {
  return speakSegments([{ text, voice }], rate, hashString(text), onStatus);
}

/** 端末で使える英語の声（読み込みが終わると更新される） */
export function useEnglishVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => englishVoices());
  useEffect(() => {
    setVoices(englishVoices());
    return onVoicesChanged(() => setVoices(englishVoices()));
  }, []);
  return voices;
}
