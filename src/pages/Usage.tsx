import { Card, Bars, Empty, Meter, Stat } from '../components/ui';
import { Help } from '../components/Help';
import { useLive } from '../live';
import { dayKey, fmtBytes, fmtRate } from '../lib/format';

export function Usage() {
  const { live, app, updateSettings } = useLive();
  const r = live?.router;
  const plan = app?.settings.planGB ?? 0;

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 864e5);
    return { key: dayKey(d), label: i === 13 ? 'today' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) };
  });
  const laptopDays = days.map((d) => {
    const u = d.key === dayKey() && live ? live.today : app?.usage[d.key];
    return { label: d.label, a: u?.rx ?? 0, b: u?.tx ?? 0, highlight: d.label === 'today' };
  });
  const routerDays = days.map((d) => {
    const u = app?.routerDays[d.key];
    return { label: d.label, a: u?.down ?? 0, b: u?.up ?? 0, highlight: d.label === 'today' };
  });

  const month = r?.monthDown != null ? r.monthDown + (r.monthUp ?? 0) : null;
  const now = new Date();
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayFrac = now.getDate() - 1 + (now.getHours() * 60 + now.getMinutes()) / 1440;
  const projected = month != null && dayFrac > 0.5 ? (month / dayFrac) * dim : null;
  const planBytes = plan * 1e9;
  const used = month != null && planBytes ? month / planBytes : 0;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Data usage <Help id="usage" /></h1>
          <p className="muted">Household totals come straight from your router; laptop totals are tracked by WaveSight while it’s running.</p>
        </div>
      </header>

      <div className="grid">
        <Card className="span-5 plan-card" title="This month · whole household" icon="usage" help="month" tour="month">
          {month != null ? (
            <>
              <div className="plan-ring-row">
                <PlanRing value={used} label={fmtBytes(month)} sub={plan ? `of ${plan} GB` : 'no plan set'} />
                <div className="stack tight">
                  <Stat label="Downloaded" value={fmtBytes(r?.monthDown)} color="var(--c1)" />
                  <Stat label="Uploaded" value={fmtBytes(r?.monthUp)} color="var(--c2)" />
                  {projected != null && <Stat label="Projected month" value={fmtBytes(projected)} sub={plan && projected > planBytes ? 'over your plan' : 'at this rate'} color={plan && projected > planBytes ? 'var(--bad)' : undefined} />}
                </div>
              </div>
              <label className="field inline">
                <span>Monthly plan (GB, 0 = unlimited)</span>
                <input
                  type="number"
                  min={0}
                  step={5}
                  value={plan}
                  onChange={(e) => updateSettings({ planGB: Math.max(0, parseFloat(e.target.value) || 0) })}
                />
              </label>
              {r?.monthClear && <p className="muted small">Router counter started {r.monthClear}.</p>}
            </>
          ) : (
            <Empty icon="usage" title="Router data not available">
              Whole-home totals come from Huawei 4G routers. On other routers, WaveSight still tracks this laptop’s usage below.
            </Empty>
          )}
        </Card>

        <Card className="span-7" title="Household per day" icon="usage" help="householdDay" extra={<span className="muted small">from router totals</span>}>
          <Bars items={routerDays} format={(v) => fmtBytes(v, 1)} colors={['var(--c1)', 'var(--c2)']} legend={['Download', 'Upload']} />
          {routerDays.every((d) => d.a === 0) && <p className="muted small">Fills in as days pass while WaveSight runs.</p>}
        </Card>

        <Card className="span-7" title="This laptop per day" icon="laptop" help="laptopDay">
          <Bars items={laptopDays} format={(v) => fmtBytes(v, 1)} colors={['var(--c3)', 'var(--c4)']} legend={['Download', 'Upload']} />
        </Card>

        <Card className="span-5" title="Right now" icon="pulse" help="rightNow">
          <div className="stat-row wrap">
            <Stat label="Laptop ↓" value={fmtRate(live?.rxBps)} color="var(--c3)" />
            <Stat label="Laptop ↑" value={fmtRate(live?.txBps)} color="var(--c4)" />
            {r && <Stat label="Household ↓" value={fmtRate(r.downRate)} color="var(--c1)" />}
            {r && <Stat label="Household ↑" value={fmtRate(r.upRate)} color="var(--c2)" />}
          </div>
          {r && (
            <>
              <div className="divider" />
              <div className="kv-grid">
                <div><span>This session</span><b>{fmtBytes(r.sessionDown + r.sessionUp)}</b></div>
                <div><span>All time</span><b>{fmtBytes(r.totalDown + r.totalUp)}</b></div>
                <div><span>Laptop today</span><b>{fmtBytes((live?.today.rx ?? 0) + (live?.today.tx ?? 0))}</b></div>
                <div><span>Laptop share today</span><b>{shareToday(live?.today, app?.routerDays[dayKey()])}</b></div>
              </div>
              <Meter value={Math.min(1, (r.downRate * 8) / 50e6)} level="good" />
              <p className="muted small">Bar shows current household download vs. 50 Mbps.</p>
            </>
          )}
        </Card>
      </div>
    </>
  );
}

function shareToday(lap?: { rx: number; tx: number }, house?: { down: number; up: number }) {
  if (!lap || !house || house.down + house.up < 1e6) return '–';
  return `${Math.min(100, Math.round(((lap.rx + lap.tx) / (house.down + house.up)) * 100))}%`;
}

function PlanRing({ value, label, sub }: { value: number; label: string; sub: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, value);
  const color = value > 0.9 ? 'var(--bad)' : value > 0.7 ? 'var(--warn)' : 'var(--accent)';
  return (
    <div className="plan-ring">
      <svg viewBox="0 0 130 130" width={150} height={150}>
        <circle cx={65} cy={65} r={r} className="ring-track" />
        <circle
          cx={65}
          cy={65}
          r={r}
          className="ring-fill"
          style={{ stroke: color }}
          strokeDasharray={`${c * v} ${c}`}
          transform="rotate(-90 65 65)"
        />
      </svg>
      <div className="plan-ring-center">
        <b>{label}</b>
        <span className="muted small">{sub}</span>
      </div>
    </div>
  );
}
