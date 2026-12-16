import { useState } from 'react';

export const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#8b5cf6', '#64748b'] as const;

function fmtDateShort(iso: string): string {
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : iso;
}


// --------------------------------------------------------------------------- 2. Horizontal Bar Chart (Part accuracy)
export function HorizontalBarChart({
  rows,
}: {
  rows: { label: string; value: number; sub?: string; color?: string }[];
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((r, i) => (
        <div key={i}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 4 }}>
            <span style={{ fontWeight: 600 }}>{r.label}</span>
            <span style={{ fontWeight: 700, color: 'var(--text)' }}>
              {Math.round(r.value * 100)}%
              {r.sub && <span className="muted" style={{ fontWeight: 400, marginLeft: 6 }}>{r.sub}</span>}
            </span>
          </div>
          <div className="prog-track" style={{ height: 10 }}>
            <div
              className="prog-fill"
              style={{ width: `${Math.min(Math.max(r.value * 100, 0), 100)}%`, background: r.color ?? PALETTE[0] }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- 3. Interval / Forest Plot

// --------------------------------------------------------------------------- 7. Daily Stacked Bar Chart
export function StackedBarChart({
  days,
  groups,
}: {
  days: { date: string; values: Record<string, number>; total: number }[];
  groups: string[];
}) {
  const W = 680;
  const H = 270;
  const pad = { l: 44, r: 16, t: 18, b: 36 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const maxY = Math.max(30, Math.ceil(Math.max(...days.map((d) => d.total), 1) / 15) * 15);
  const barW = Math.min(34, Math.max(8, pw / Math.max(days.length, 1) - 6));

  return (
    <div className="chart-wrap">
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: '0.78rem', marginBottom: 6 }}>
        {groups.map((g, idx) => (
          <span key={g} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: PALETTE[idx % PALETTE.length], display: 'inline-block' }} />
            {g}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const val = maxY * frac;
          const y = pad.t + (1 - frac) * ph;
          return (
            <g key={frac}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--border)" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
                {Math.round(val)}分
              </text>
            </g>
          );
        })}
        {days.map((d, di) => {
          const cx = pad.l + ((di + 0.5) * pw) / Math.max(days.length, 1);
          let acc = 0;
          return (
            <g key={d.date}>
              {groups.map((g, gi) => {
                const v = d.values[g] ?? 0;
                if (v <= 0) return null;
                const yTop = pad.t + (1 - (acc + v) / maxY) * ph;
                const h = (v / maxY) * ph;
                acc += v;
                return (
                  <rect
                    key={g}
                    x={cx - barW / 2}
                    y={yTop}
                    width={barW}
                    height={Math.max(h, 1)}
                    fill={PALETTE[gi % PALETTE.length]}
                    rx="2"
                  >
                    <title>{`${d.date} / ${g}: ${v.toFixed(1)} 分`}</title>
                  </rect>
                );
              })}
              {(days.length <= 12 || di % Math.ceil(days.length / 10) === 0) && (
                <text x={cx} y={H - 12} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
                  {fmtDateShort(d.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// --------------------------------------------------------------------------- 8. Trend chart (session index on x)
export function TrendChart({
  points,
  target,
  targetLabel,
  unit,
  color = PALETTE[0],
  yMin = 0,
  yMax,
}: {
  points: { label: string; value: number; sub?: string }[];
  target?: number;
  targetLabel?: string;
  unit: string;
  color?: string;
  yMin?: number;
  yMax?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return null;
  const W = 640;
  const H = 240;
  const pad = { l: 46, r: 18, t: 18, b: 30 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const top = yMax ?? Math.max(...points.map((p) => p.value), target ?? 0) * 1.15;
  const xOf = (i: number) => pad.l + (points.length === 1 ? pw / 2 : (i / (points.length - 1)) * pw);
  const yOf = (v: number) => pad.t + (1 - (v - yMin) / Math.max(top - yMin, 1e-9)) * ph;
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.value).toFixed(1)}`).join(' ');
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => yMin + f * (top - yMin));
  const fmt = (v: number) => (unit === '%' ? `${Math.round(v)}%` : `${Math.round(v)}`);
  const h = hover !== null ? points[hover] : null;

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="trend-svg"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * W;
          const i = points.length === 1 ? 0 : Math.round(((x - pad.l) / pw) * (points.length - 1));
          setHover(Math.min(Math.max(i, 0), points.length - 1));
        }}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={yOf(v)} y2={yOf(v)} stroke="var(--border)" strokeWidth="1" />
            <text x={pad.l - 6} y={yOf(v) + 4} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {target !== undefined && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={yOf(target)} y2={yOf(target)} stroke="var(--text-muted)" strokeDasharray="5 4" strokeWidth="1.3" />
            <text x={W - pad.r} y={yOf(target) - 5} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
              {targetLabel ?? `目標 ${fmt(target)}`}
            </text>
          </g>
        )}
        <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={i} cx={xOf(i)} cy={yOf(p.value)} r={hover === i ? 6 : 4.5} fill={color} stroke="var(--surface)" strokeWidth="2" />
        ))}
        {hover !== null && <line x1={xOf(hover)} x2={xOf(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--text-muted)" strokeWidth="1" opacity="0.5" />}
        <text x={pad.l} y={H - 8} fontSize="10.5" fill="var(--text-muted)">
          {points[0].label}
        </text>
        <text x={W - pad.r} y={H - 8} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
          {points[points.length - 1].label}
        </text>
      </svg>
      {h && hover !== null && (
        <div
          className="chart-tooltip"
          style={{ left: `${(xOf(hover) / W) * 100}%`, top: `${(yOf(h.value) / H) * 100}%`, transform: 'translate(-50%, -120%)' }}
        >
          <strong>{h.label}</strong>
          <div>
            {fmt(h.value)} {unit === '%' ? '' : unit}
          </div>
          {h.sub && <div className="muted">{h.sub}</div>}
        </div>
      )}
    </div>
  );
}
