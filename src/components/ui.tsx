import { useId, type CSSProperties, type ReactNode } from 'react';
import type { HelpKey } from '../lib/help';
import type { Level } from '../lib/signal';
import { Help } from './Help';
import { Icon } from './Icon';

export function Card({
  title,
  icon,
  extra,
  help,
  tour,
  children,
  className = '',
  style,
}: {
  title?: ReactNode;
  icon?: string;
  extra?: ReactNode;
  help?: HelpKey;
  /** target id for the guided tour */
  tour?: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`card ${className}`} style={style} data-tour={tour}>
      {(title || extra) && (
        <div className="card-head">
          <div className="card-title">
            {icon && <Icon name={icon} size={16} />}
            {title}
            {help && <Help id={help} />}
          </div>
          {extra}
        </div>
      )}
      {children}
    </div>
  );
}

export function Pill({ level = 'unknown', children }: { level?: Level; children: ReactNode }) {
  return <span className={`pill pill-${level}`}>{children}</span>;
}

export function Stat({ label, value, sub, color }: { label: string; value: ReactNode; sub?: ReactNode; color?: string }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={color ? { color } : undefined}>
        {value}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Meter({ value, level }: { value: number; level: Level }) {
  return (
    <div className="meter">
      <div className={`meter-fill lvl-${level}`} style={{ width: `${Math.max(3, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

/** Arc gauge (240° sweep). */
export function Gauge({
  value,
  center,
  unit,
  caption,
  color = 'var(--accent)',
  size = 220,
}: {
  value: number; // 0..1
  center: ReactNode;
  unit?: ReactNode;
  caption?: ReactNode;
  color?: string;
  size?: number;
}) {
  const v = Math.max(0, Math.min(1, value));
  const r = 80;
  const cx = 100;
  const cy = 100;
  const start = 150;
  const sweep = 240;
  const pt = (deg: number, rad = r) => {
    const a = (deg * Math.PI) / 180;
    return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  };
  const arc = (from: number, to: number, rad = r) => {
    const [x1, y1] = pt(from, rad);
    const [x2, y2] = pt(to, rad);
    const large = to - from > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${rad} ${rad} 0 ${large} 1 ${x2} ${y2}`;
  };
  const end = start + sweep * v;
  const [kx, ky] = pt(end);
  const ticks = Array.from({ length: 25 }, (_, i) => start + (sweep * i) / 24);
  return (
    <div className="gauge" style={{ width: size }}>
      <svg viewBox="0 0 200 175" width={size} height={size * 0.875}>
        <path d={arc(start, start + sweep)} className="gauge-track" strokeWidth="10" fill="none" strokeLinecap="round" />
        {ticks.map((t, i) => {
          const [x1, y1] = pt(t, 66);
          const [x2, y2] = pt(t, i % 6 === 0 ? 59 : 62);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="gauge-tick" strokeWidth={i % 6 === 0 ? 1.4 : 0.8} />;
        })}
        {v > 0.005 && (
          <>
            <path d={arc(start, end)} style={{ stroke: color }} strokeWidth="10" fill="none" strokeLinecap="round" />
            <circle cx={kx} cy={ky} r="6.5" className="gauge-knob" style={{ stroke: color }} />
          </>
        )}
      </svg>
      <div className="gauge-center">
        <div className="gauge-value">{center}</div>
        {unit && <div className="gauge-unit">{unit}</div>}
      </div>
      {caption && <div className="gauge-caption">{caption}</div>}
    </div>
  );
}

export interface Series {
  values: (number | null)[];
  color: string;
  label: string;
  fill?: boolean;
}

/** Lightweight SVG line chart with gaps for missing samples. */
export function LineChart({
  series,
  height = 160,
  min = 0,
  max,
  format = (v: number) => String(Math.round(v)),
  ticks = 4,
}: {
  series: Series[];
  height?: number;
  min?: number;
  max?: number;
  format?: (v: number) => string;
  ticks?: number;
}) {
  const id = useId().replace(/:/g, '');
  const W = 600;
  const H = 200;
  const n = Math.max(2, ...series.map((s) => s.values.length));
  let hi = max ?? 0;
  if (max == null) {
    for (const s of series) for (const v of s.values) if (v != null && v > hi) hi = v;
    hi = niceMax(hi * 1.15 || 1);
  }
  const span = hi - min || 1;
  const x = (i: number, len: number) => ((i + (n - len)) / (n - 1)) * W;
  const y = (v: number) => H - ((Math.min(hi, Math.max(min, v)) - min) / span) * H;

  const paths = series.map((s) => {
    const segs: string[] = [];
    let cur = '';
    let first = -1;
    let last = -1;
    const areas: string[] = [];
    s.values.forEach((v, i) => {
      if (v == null) {
        if (cur) {
          segs.push(cur);
          areas.push(`${cur} L ${x(last, s.values.length)} ${H} L ${x(first, s.values.length)} ${H} Z`);
        }
        cur = '';
        return;
      }
      if (!cur) first = i;
      cur += `${cur ? ' L' : 'M'} ${x(i, s.values.length).toFixed(1)} ${y(v).toFixed(1)}`;
      last = i;
    });
    if (cur) {
      segs.push(cur);
      areas.push(`${cur} L ${x(last, s.values.length)} ${H} L ${x(first, s.values.length)} ${H} Z`);
    }
    return { segs, areas };
  });

  return (
    <div className="chart" style={{ height }}>
      <div className="chart-y">
        {Array.from({ length: ticks + 1 }, (_, i) => (
          <span key={i}>{format(hi - (span * i) / ticks)}</span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="chart-svg">
        <defs>
          {series.map((s, i) => (
            <linearGradient key={i} id={`a${id}${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: s.color, stopOpacity: 0.16 }} />
              <stop offset="1" style={{ stopColor: s.color, stopOpacity: 0 }} />
            </linearGradient>
          ))}
        </defs>
        {Array.from({ length: ticks + 1 }, (_, i) => (
          <line key={i} x1="0" x2={W} y1={(H * i) / ticks} y2={(H * i) / ticks} className="chart-grid" />
        ))}
        {paths.map((p, i) =>
          series[i].fill ? p.areas.map((a, j) => <path key={`a${i}${j}`} d={a} fill={`url(#a${id}${i})`} />) : null
        )}
        {paths.map((p, i) =>
          p.segs.map((d, j) => (
            <path key={`l${i}${j}`} d={d} fill="none" style={{ stroke: series[i].color }} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))
        )}
      </svg>
      <div className="chart-legend">
        {series.map((s) => (
          <span key={s.label}>
            <i style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  const nice = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10;
  return nice * p;
}

/** Simple vertical bar chart with stacked pairs. */
export function Bars({
  items,
  height = 170,
  format,
  colors,
  legend,
}: {
  items: { label: string; a: number; b?: number; highlight?: boolean }[];
  height?: number;
  format: (v: number) => string;
  colors?: [string, string];
  legend?: [string, string];
}) {
  colors = colors ?? ['var(--c1)', 'var(--c2)'];
  const hi = niceMax(Math.max(1, ...items.map((i) => i.a + (i.b ?? 0))));
  return (
    <div className="bars-wrap">
      <div className="bars" style={{ height }}>
        {items.map((it) => {
          const total = it.a + (it.b ?? 0);
          return (
            <div key={it.label} className={`bar-col ${it.highlight ? 'hl' : ''}`} title={`${it.label}: ${format(total)}`}>
              <div className="bar-stack" style={{ height: `${(total / hi) * 100}%` }}>
                {it.b != null && <div className="bar-seg" style={{ flex: it.b || 0.0001, background: colors[1] }} />}
                <div className="bar-seg" style={{ flex: it.a || 0.0001, background: colors[0] }} />
              </div>
              <div className="bar-label">{it.label}</div>
            </div>
          );
        })}
      </div>
      {legend && (
        <div className="chart-legend">
          <span>
            <i style={{ background: colors[0] }} />
            {legend[0]}
          </span>
          <span>
            <i style={{ background: colors[1] }} />
            {legend[1]}
          </span>
          <span className="muted">max {format(hi)}</span>
        </div>
      )}
    </div>
  );
}

export function Empty({ icon = 'info', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={22} />
      </div>
      <div className="empty-title">{title}</div>
      {children && <div className="empty-body">{children}</div>}
    </div>
  );
}

export function SignalBars({ value, max = 5 }: { value: number; max?: number }) {
  return (
    <span className="sigbars" aria-label={`${value} of ${max} bars`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < value ? 'on' : ''} style={{ height: `${30 + (i / (max - 1)) * 70}%` }} />
      ))}
    </span>
  );
}
