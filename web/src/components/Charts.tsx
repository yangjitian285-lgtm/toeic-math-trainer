import { useState } from 'react';
import type { CalibBin } from '../math/stats';

export const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'] as const;

function fmtDateShort(iso: string): string {
  const parts = iso.split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : iso;
}

// --------------------------------------------------------------------------- 1. Score Forecast Chart
export interface ForecastChartProps {
  history: { date: string; mean: number }[];
  curve: { date: string; mean: number; lo: number; hi: number }[];
  observations: { date: string; kind: string; total: number; L: number; R: number }[];
  targetScore: number;
}

export function ScoreForecastChart({ history, curve, observations, targetScore }: ForecastChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 640;
  const H = 290;
  const pad = { l: 46, r: 20, t: 26, b: 32 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const toMs = (iso: string) => new Date(iso + 'T00:00:00').getTime();
  const allDates = [
    ...history.map((h) => toMs(h.date)),
    ...curve.map((c) => toMs(c.date)),
    ...observations.map((o) => toMs(o.date)),
  ];
  const minX = Math.min(...allDates);
  const maxX = Math.max(...allDates, minX + 86400000);

  const allVals = [
    ...history.map((h) => h.mean),
    ...curve.flatMap((c) => [c.lo, c.hi, c.mean]),
    ...observations.map((o) => o.total),
    targetScore,
  ];
  const yMin = Math.max(10, Math.floor((Math.min(...allVals) - 40) / 50) * 50);
  const yMax = Math.min(990, Math.ceil((Math.max(...allVals) + 40) / 50) * 50);

  const xOf = (iso: string) => pad.l + ((toMs(iso) - minX) / Math.max(maxX - minX, 1)) * pw;
  const yOf = (v: number) => pad.t + (1 - (v - yMin) / Math.max(yMax - yMin, 1)) * ph;

  const histPath = history.map((h, i) => `${i === 0 ? 'M' : 'L'}${xOf(h.date).toFixed(1)},${yOf(h.mean).toFixed(1)}`).join(' ');
  const futPath = curve.map((c, i) => `${i === 0 ? 'M' : 'L'}${xOf(c.date).toFixed(1)},${yOf(c.mean).toFixed(1)}`).join(' ');
  const bandPath =
    curve.length > 1
      ? [
          ...curve.map((c, i) => `${i === 0 ? 'M' : 'L'}${xOf(c.date).toFixed(1)},${yOf(c.hi).toFixed(1)}`),
          ...[...curve].reverse().map((c) => `L${xOf(c.date).toFixed(1)},${yOf(c.lo).toFixed(1)}`),
          'Z',
        ].join(' ')
      : '';

  const yTicks = 5;
  const xTicks = 5;
  const hoverPt = hoverIdx !== null ? curve[hoverIdx] : null;

  return (
    <div className="chart-wrap">
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.78rem', marginBottom: 4, color: 'var(--text-muted)' }}>
        <span><span style={{ display: 'inline-block', width: 12, height: 3, background: PALETTE[0], verticalAlign: 'middle', marginRight: 5 }} />推定スコア（過去）</span>
        <span><span style={{ display: 'inline-block', width: 12, height: 0, borderTop: `2px dashed ${PALETTE[0]}`, verticalAlign: 'middle', marginRight: 5 }} />予測（中央値・80%帯）</span>
        {observations.length > 0 && (
          <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: PALETTE[1], verticalAlign: 'middle', marginRight: 5 }} />模試・公式スコア</span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = yMin + ((yMax - yMin) * i) / yTicks;
          const y = yOf(val);
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--border)" strokeWidth="1" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">
                {Math.round(val)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: xTicks }, (_, i) => {
          const t = minX + ((maxX - minX) * i) / (xTicks - 1);
          const d = new Date(t);
          const lbl = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
          const x = pad.l + (pw * i) / (xTicks - 1);
          return (
            <text key={i} x={x} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-muted)">
              {lbl}
            </text>
          );
        })}

        {bandPath && <path d={bandPath} fill={PALETTE[0]} opacity="0.14" />}
        <line
          x1={pad.l}
          x2={W - pad.r}
          y1={yOf(targetScore)}
          y2={yOf(targetScore)}
          stroke="var(--text-muted)"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />
        <text x={pad.l + 6} y={yOf(targetScore) - 6} fontSize="11" fill="var(--text-muted)" fontWeight="600">
          目標 {targetScore} 点
        </text>
        {history.length > 1 && <path d={histPath} fill="none" stroke={PALETTE[0]} strokeWidth="2.2" />}
        {history.length === 1 && (
          <circle cx={xOf(history[0].date)} cy={yOf(history[0].mean)} r="3.5" fill={PALETTE[0]} />
        )}
        {curve.length > 1 && (
          <path d={futPath} fill="none" stroke={PALETTE[0]} strokeWidth="2.2" strokeDasharray="6 4" />
        )}
        {observations.map((o, idx) => (
          <circle
            key={idx}
            cx={xOf(o.date)}
            cy={yOf(o.total)}
            r="5"
            fill={PALETTE[1]}
            stroke="var(--surface)"
            strokeWidth="2"
          >
            <title>{`${o.date} (${o.kind === 'official' ? '公式' : '模試'}): ${o.total}点 (L ${o.L} / R ${o.R})`}</title>
          </circle>
        ))}

        {/* Interactive hover targets along forecast curve */}
        {curve.map((c, idx) => (
          <circle
            key={idx}
            cx={xOf(c.date)}
            cy={yOf(c.mean)}
            r={hoverIdx === idx ? 5 : 10}
            fill={hoverIdx === idx ? PALETTE[0] : 'transparent'}
            stroke={hoverIdx === idx ? 'var(--surface)' : 'none'}
            strokeWidth="2"
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            style={{ cursor: 'crosshair' }}
          />
        ))}
      </svg>
      {hoverPt && (
        <div
          className="chart-tooltip"
          style={{
            left: `${Math.min(Math.max(((xOf(hoverPt.date) / W) * 100), 12), 72)}%`,
            top: 28,
          }}
        >
          <strong>{hoverPt.date}</strong>
          <div>予測中央値: {Math.round(hoverPt.mean)} 点</div>
          <div className="muted">80%区間: {Math.round(hoverPt.lo)}〜{Math.round(hoverPt.hi)} 点</div>
        </div>
      )}
    </div>
  );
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
export interface IntervalRow {
  label: string;
  mean: number;
  lo: number;
  hi: number;
  prior?: number;
  detail?: string;
}

export function IntervalPlotChart({
  rows,
  domain,
  formatVal,
  xTitle,
}: {
  rows: IntervalRow[];
  domain?: [number, number];
  formatVal: (v: number) => string;
  xTitle?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const rowH = 34;
  const pad = { l: 165, r: 22, t: 14, b: 34 };
  const H = pad.t + pad.b + Math.max(rows.length, 1) * rowH;
  const pw = W - pad.l - pad.r;

  const vals = rows.flatMap((r) => [r.lo, r.hi, r.mean, ...(r.prior !== undefined ? [r.prior] : [])]);
  const minX = domain ? domain[0] : Math.min(...vals);
  const maxX = domain ? domain[1] : Math.max(...vals);
  const span = Math.max(maxX - minX, 1e-6);
  const xOf = (v: number) => pad.l + ((Math.min(Math.max(v, minX), maxX) - minX) / span) * pw;

  const ticks = 5;

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {Array.from({ length: ticks }, (_, i) => {
          const val = minX + (span * i) / (ticks - 1);
          const x = xOf(val);
          return (
            <g key={i}>
              <line x1={x} x2={x} y1={pad.t} y2={H - pad.b} stroke="var(--border)" strokeWidth="1" />
              <text x={x} y={H - 14} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">
                {formatVal(val)}
              </text>
            </g>
          );
        })}
        {xTitle && (
          <text x={pad.l + pw / 2} y={H - 2} textAnchor="middle" fontSize="10" fill="var(--text-muted)">
            {xTitle}
          </text>
        )}
        {rows.map((r, i) => {
          const y = pad.t + i * rowH + rowH / 2;
          return (
            <g
              key={i}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              style={{ cursor: 'pointer' }}
            >
              <text x={pad.l - 10} y={y + 4} textAnchor="end" fontSize="11.5" fill="var(--text)" fontWeight="500">
                {r.label.length > 18 ? r.label.slice(0, 17) + '…' : r.label}
              </text>
              <line
                x1={xOf(r.lo)}
                x2={xOf(r.hi)}
                y1={y}
                y2={y}
                stroke={PALETTE[0]}
                strokeWidth="3"
                opacity="0.45"
                strokeLinecap="round"
              />
              {r.prior !== undefined && (
                <line
                  x1={xOf(r.prior)}
                  x2={xOf(r.prior)}
                  y1={y - 8}
                  y2={y + 8}
                  stroke="var(--text-muted)"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={xOf(r.mean)}
                cy={y}
                r={hover === i ? 6.5 : 5}
                fill={PALETTE[0]}
                stroke="var(--surface)"
                strokeWidth="2"
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && rows[hover] && (
        <div className="chart-tooltip" style={{ right: 12, top: 8 }}>
          <strong>{rows[hover].label}</strong>
          <div>
            推定: {formatVal(rows[hover].mean)}（区間 {formatVal(rows[hover].lo)}〜{formatVal(rows[hover].hi)}）
          </div>
          {rows[hover].detail && <div className="muted">{rows[hover].detail}</div>}
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- 4. Multi-Line Trajectory Chart
export function MultiLineChart({
  series,
}: {
  series: { name: string; color: string; points: { date: string; value: number }[] }[];
}) {
  const W = 680;
  const H = 300;
  const pad = { l: 46, r: 18, t: 20, b: 32 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  const toMs = (iso: string) => new Date(iso + 'T00:00:00').getTime();
  const allPts = series.flatMap((s) => s.points);
  if (allPts.length === 0) return null;

  const minX = Math.min(...allPts.map((p) => toMs(p.date)));
  const maxX = Math.max(...allPts.map((p) => toMs(p.date)), minX + 86400000);
  const minY = Math.max(10, Math.floor((Math.min(...allPts.map((p) => p.value)) - 30) / 50) * 50);
  const maxY = Math.min(990, Math.ceil((Math.max(...allPts.map((p) => p.value)) + 30) / 50) * 50);

  const xOf = (iso: string) => pad.l + ((toMs(iso) - minX) / Math.max(maxX - minX, 1)) * pw;
  const yOf = (v: number) => pad.t + (1 - (v - minY) / Math.max(maxY - minY, 1)) * ph;

  return (
    <div className="chart-wrap">
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: '0.78rem', marginBottom: 6 }}>
        {series.map((s) => (
          <span key={s.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: s.color, display: 'inline-block' }} />
            {s.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        {[0, 1, 2, 3, 4].map((i) => {
          const v = minY + ((maxY - minY) * i) / 4;
          const y = yOf(v);
          return (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="var(--border)" strokeWidth="1" />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">
                {Math.round(v)}
              </text>
            </g>
          );
        })}
        {[0, 1, 2, 3, 4].map((i) => {
          const t = minX + ((maxX - minX) * i) / 4;
          const d = new Date(t);
          const lbl = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
          return (
            <text key={i} x={pad.l + (pw * i) / 4} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--text-muted)">
              {lbl}
            </text>
          );
        })}
        {series.map((s) => {
          const path = s.points
            .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.date).toFixed(1)},${yOf(p.value).toFixed(1)}`)
            .join(' ');
          return (
            <g key={s.name}>
              <path d={path} fill="none" stroke={s.color} strokeWidth="2.2" />
              {s.points.map((p, i) => (
                <circle key={i} cx={xOf(p.date)} cy={yOf(p.value)} r="3.2" fill={s.color}>
                  <title>{`${s.name} (${p.date}): ${Math.round(p.value)} 点`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// --------------------------------------------------------------------------- 5. Reliability Diagram
export function ReliabilityChart({ bins }: { bins: CalibBin[] }) {
  const W = 340;
  const H = 290;
  const pad = { l: 42, r: 18, t: 16, b: 36 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const xOf = (v: number) => pad.l + v * pw;
  const yOf = (v: number) => pad.t + (1 - v) * ph;
  const maxN = Math.max(...bins.map((b) => b.n), 1);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 1].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={yOf(v)} y2={yOf(v)} stroke="var(--border)" strokeWidth="1" />
          <line x1={xOf(v)} x2={xOf(v)} y1={pad.t} y2={H - pad.b} stroke="var(--border)" strokeWidth="1" />
          <text x={pad.l - 6} y={yOf(v) + 4} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
            {Math.round(v * 100)}%
          </text>
          <text x={xOf(v)} y={H - 16} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">
            {Math.round(v * 100)}%
          </text>
        </g>
      ))}
      <line x1={xOf(0)} y1={yOf(0)} x2={xOf(1)} y2={yOf(1)} stroke="var(--text-muted)" strokeDasharray="4 4" strokeWidth="1.3" />
      {bins.map((b, i) => {
        const r = 4.5 + (b.n / maxN) * 7.5;
        return (
          <circle key={i} cx={xOf(b.pred)} cy={yOf(b.obs)} r={r} fill={PALETTE[0]} opacity="0.85" stroke="var(--surface)" strokeWidth="1.8">
            <title>{`予測 ${(b.pred * 100).toFixed(0)}% / 実測 ${(b.obs * 100).toFixed(0)}% (n=${b.n})`}</title>
          </circle>
        );
      })}
      <text x={pad.l + pw / 2} y={H - 2} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">
        予測確率
      </text>
    </svg>
  );
}

// --------------------------------------------------------------------------- 6. Forgetting Curve
export function ForgettingCurveChart({
  theory,
  empirical,
}: {
  theory: { x: number; r: number }[];
  empirical: { x: number; obs: number; lo: number; hi: number; n: number }[];
}) {
  const W = 640;
  const H = 290;
  const pad = { l: 46, r: 20, t: 18, b: 36 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const maxX = Math.max(6, ...empirical.map((e) => Math.min(e.x, 8)));
  const xOf = (v: number) => pad.l + (Math.min(v, maxX) / maxX) * pw;
  const yOf = (v: number) => pad.t + (1 - v) * ph;

  const line = theory.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.x).toFixed(1)},${yOf(p.r).toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 0.9, 1].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={yOf(v)} y2={yOf(v)} stroke="var(--border)" strokeDasharray={v === 0.9 ? '3 3' : undefined} />
          <text x={pad.l - 6} y={yOf(v) + 4} textAnchor="end" fontSize="10.5" fill="var(--text-muted)">
            {Math.round(v * 100)}%
          </text>
        </g>
      ))}
      {[0, 1, 2, 3, 4, 5, 6].map((x) => (
        <text key={x} x={xOf(x)} y={H - 16} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">
          {x}
        </text>
      ))}
      <path d={line} fill="none" stroke={PALETTE[0]} strokeWidth="2.4" />
      {empirical.map((e, i) => (
        <g key={i}>
          <line x1={xOf(e.x)} x2={xOf(e.x)} y1={yOf(e.lo)} y2={yOf(e.hi)} stroke={PALETTE[1]} strokeWidth="2.2" />
          <circle cx={xOf(e.x)} cy={yOf(e.obs)} r="5" fill={PALETTE[1]} stroke="var(--surface)" strokeWidth="2">
            <title>{`t/S=${e.x.toFixed(2)} ・ 実測 ${(e.obs * 100).toFixed(0)}% (90%区間 ${(e.lo * 100).toFixed(0)}-${(e.hi * 100).toFixed(0)}%, n=${e.n})`}</title>
          </circle>
        </g>
      ))}
      <text x={pad.l + pw / 2} y={H - 2} textAnchor="middle" fontSize="10.5" fill="var(--text-muted)">
        経過日数 / 安定度 S（t/S = 1 で理論想起率 90%）
      </text>
    </svg>
  );
}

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
