import { useEffect, useRef, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { speakSegments, type TtsSegment } from '../utils/tts';

interface Props {
  segments: TtsSegment[];
  rate: number;
  seed?: number;
  label?: string;
  compact?: boolean;
}

export function TtsPlayer({ segments, rate, seed = 0, label = '音声を再生', compact = false }: Props) {
  const [status, setStatus] = useState('');
  const [playing, setPlaying] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);

  // 内容が変わった時（別の発表・スライドに切り替えた時）だけ止める。
  // 親の再描画で配列が作り直されただけでは止めない（以前は再生が勝手に止まっていた）。
  const contentKey = segments.map((s) => `${s.voice ?? ''}:${s.text}`).join('\u0001');
  useEffect(() => {
    return () => {
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, [contentKey]);

  const handlePlay = () => {
    cancelRef.current?.();
    cancelRef.current = speakSegments(segments, rate, seed, (msg, isPlaying) => {
      setStatus(msg);
      setPlaying(isPlaying);
    });
  };

  const handleStop = () => {
    cancelRef.current?.();
    cancelRef.current = null;
    setPlaying(false);
    setStatus('停止');
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
      <button type="button" className={`btn ${compact ? 'btn-sm' : 'btn-primary'}`} onClick={handlePlay}>
        <Volume2 size={compact ? 14 : 16} />
        {label}
      </button>
      {playing && (
        <button type="button" className="btn btn-sm" onClick={handleStop} aria-label="停止">
          <Square size={13} />
          停止
        </button>
      )}
      {status && (
        <span className="muted" style={{ fontSize: '0.78rem' }} aria-live="polite">
          {status}
        </span>
      )}
    </div>
  );
}
