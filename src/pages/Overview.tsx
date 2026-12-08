import type { PageId } from '../App';
import { Help } from '../components/Help';
import { Icon } from '../components/Icon';
import { Card, Gauge, LineChart, Pill, SignalBars, Stat } from '../components/ui';
import { useLive } from '../live';
import { fmtBytes, fmtMs, fmtRate, timeAgo } from '../lib/format';
import { diagnose, rsrpGrade, sinrGrade, wifiGrade, type Level } from '../lib/signal';

const LEVEL_TEXT: Record<Level, string> = { good: 'Healthy', warn: 'Unstable', bad: 'Bottleneck', unknown: 'Measuring' };

export function Overview({ go }: { go: (p: PageId) => void }) {
  const { live, hist, app } = useLive();
  const d = diagnose(live, hist);
  const wifi = live?.wifi;
  const g = wifiGrade(wifi?.rssi);
  const r = live?.router;
  const home = live?.home ?? null;
  const lastTest = app?.speedHistory[app.speedHistory.length - 1];

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Overview <Help id="overview" /></h1>
          <p className="muted">Live view of every hop between your laptop and the internet.</p>
        </div>
      </header>

      <div className="grid">
        <Card className="span-8 hero" tour="bottleneck">
          <div className="hero-top">
            <div>
              <div className="eyebrow">Bottleneck check <Help id="bottleneck" /></div>
              <h2 className="hero-headline">{d.headline}</h2>
              <p className="muted hero-advice">{d.advice}</p>
            </div>
          </div>
          <Pipeline d={d} routerName={r?.model || 'Router'} operator={r?.operator || ''} mobile={!!r} target={live?.netTarget || '1.1.1.1'} />
          <div className="hero-links">
            <LinkCard level={d.wifi.level} title="Laptop ⇄ Router" sub="WiFi" detail={d.wifi.detail} />
            <LinkCard level={d.lte.level} title="Router ⇄ Internet" sub={r ? r.networkType || 'Mobile' : 'Internet'} detail={d.lte.detail} />
          </div>
        </Card>

        <Card className="span-4 center-card" title="WiFi signal" icon="wifi" help="wifiSignal" tour="wifi-signal">
          <Gauge
            value={g.score}
            color={g.level === 'unknown' ? 'var(--dim)' : `var(--${g.level})`}
            center={wifi?.rssi ?? '–'}
            unit="dBm"
            caption={
              <>
                <Pill level={g.level}>{g.label}</Pill>
                <span className="muted">{wifi?.signalPct != null ? `${wifi.signalPct}% quality` : ''}</span>
              </>
            }
          />
          <div className="kv-grid">
            <div><span>Network</span><b>{wifi?.ssid || '–'}</b></div>
            <div><span>Band · Ch</span><b>{wifi ? `${wifi.band} · ${wifi.channel ?? '–'}` : '–'}</b></div>
            <div><span>Link rate</span><b>{wifi?.rxRate != null ? `${wifi.rxRate} Mbps` : '–'}</b></div>
            <div><span>Standard</span><b>{wifi?.radio || '–'}</b></div>
          </div>
        </Card>

        <Card className="span-6" title="Latency" icon="pulse" help="latency" extra={<span className="muted small">last 3 min</span>}>
          <div className="stat-row">
            <Stat label="Router" value={fmtMs(d.gw.avg)} sub={`${Math.round(d.gw.loss * 100)}% loss`} color="var(--c3)" />
            <Stat label={`Internet (${live?.netTarget || '1.1.1.1'})`} value={fmtMs(d.net.avg)} sub={`${Math.round(d.net.loss * 100)}% loss`} color="var(--c1)" />
            <Stat label="Jitter" value={fmtMs(d.net.jitter)} sub="variation" />
          </div>
          <LineChart
            series={[
              { label: 'Internet', color: 'var(--c1)', values: hist.map((h) => h.net), fill: true },
              { label: 'Router', color: 'var(--c3)', values: hist.map((h) => h.gw) },
            ]}
            format={(v) => `${Math.round(v)}`}
          />
        </Card>

        <Card className="span-6" title="Throughput" icon="arrowDown" help="throughput" extra={<span className="muted small">this laptop{home ? ' + whole home' : ''}</span>}>
          <div className="stat-row">
            <Stat label="Laptop ↓" value={fmtRate(live?.rxBps)} color="var(--c1)" />
            <Stat label="Laptop ↑" value={fmtRate(live?.txBps)} color="var(--c2)" />
            {home && <Stat label="Whole home ↓" value={fmtRate(home.downRate)} color="var(--c4)" />}
          </div>
          <LineChart
            series={[
              { label: 'Download', color: 'var(--c1)', values: hist.map((h) => (h.rx * 8) / 1e6), fill: true },
              { label: 'Upload', color: 'var(--c2)', values: hist.map((h) => (h.tx * 8) / 1e6) },
              ...(home ? [{ label: 'Whole home ↓', color: 'var(--c4)', values: hist.map((h) => (h.r4d != null ? (h.r4d * 8) / 1e6 : null)) }] : []),
            ]}
            format={(v) => (v >= 10 ? v.toFixed(0) : v.toFixed(1))}
          />
        </Card>

        <Card className="span-3 quick">
          <button className="quick-btn" onClick={() => go('tower')}>
            <div className="quick-icon"><Icon name="tower" /></div>
            <div className="quick-label">4G signal</div>
            {r ? (
              <>
                <div className="quick-value">
                  {r.rsrp ?? '–'} <small>dBm</small> <SignalBars value={r.signalIcon} max={r.maxSignal} />
                </div>
                <div className="quick-sub">
                  <Pill level={rsrpGrade(r.rsrp).level}>RSRP {rsrpGrade(r.rsrp).label}</Pill>{' '}
                  <Pill level={sinrGrade(r.sinr).level}>SINR {r.sinr ?? '–'} dB</Pill>
                </div>
              </>
            ) : (
              <div className="quick-sub muted">{live?.routerState === 'unsupported' ? 'Only for Huawei 4G routers' : 'Detecting router…'}</div>
            )}
          </button>
        </Card>

        <Card className="span-3 quick">
          <button className="quick-btn" onClick={() => go('vision')}>
            <div className="quick-icon"><Icon name="devices" /></div>
            <div className="quick-label">Nearby</div>
            <div className="quick-value">
              {live?.networks.length ?? 0} <small>networks</small>
            </div>
            <div className="quick-sub muted">
              {r?.wifiUsers != null ? `${r.wifiUsers} devices on your WiFi` : `${live?.devices.length ?? 0} devices seen on LAN`}
            </div>
          </button>
        </Card>

        <Card className="span-3 quick">
          <button className="quick-btn" onClick={() => go('usage')}>
            <div className="quick-icon"><Icon name="usage" /></div>
            <div className="quick-label">Data today</div>
            <div className="quick-value">{fmtBytes((live?.today.rx ?? 0) + (live?.today.tx ?? 0))}</div>
            <div className="quick-sub muted">
              this laptop{r?.monthDown != null ? ` · ${fmtBytes(r.monthDown + (r.monthUp ?? 0))} household this month` : ''}
            </div>
          </button>
        </Card>

        <Card className="span-3 quick">
          <button className="quick-btn" onClick={() => go('speed')}>
            <div className="quick-icon"><Icon name="speed" /></div>
            <div className="quick-label">Last speed test</div>
            {lastTest ? (
              <>
                <div className="quick-value">
                  {lastTest.down.toFixed(1)} <small>Mbps ↓</small>
                </div>
                <div className="quick-sub muted">
                  {lastTest.up.toFixed(1)} Mbps ↑ · {timeAgo(lastTest.ts)}
                </div>
              </>
            ) : (
              <div className="quick-sub muted">No tests yet</div>
            )}
          </button>
        </Card>
      </div>
    </>
  );
}

function LinkCard({ level, title, sub, detail }: { level: Level; title: string; sub: string; detail: string }) {
  return (
    <div className="link-card">
      <div className="link-card-top">
        <span className="link-title"><i className={`status-dot lvl-${level}`} />{title}</span>
        <Pill level={level}>{LEVEL_TEXT[level]}</Pill>
      </div>
      <div className="link-sub">{sub}</div>
      <div className="link-detail">{detail}</div>
    </div>
  );
}

function Pipeline({ d, routerName, operator, mobile, target }: { d: ReturnType<typeof diagnose>; routerName: string; operator: string; mobile: boolean; target: string }) {
  // 4G routers get a tower hop; fibre / cable / DSL go straight from router to internet
  const nodes = [
    { icon: 'laptop', label: 'This laptop' },
    { icon: 'router', label: routerName },
    ...(mobile ? [{ icon: 'tower', label: operator ? `${operator} tower` : 'Mobile tower' }] : []),
    { icon: 'globe', label: target },
  ];
  const links: { level: Level; label: string }[] = [
    { level: d.wifi.level, label: fmtMs(d.gw.avg) },
    { level: d.lte.level, label: d.net.avg != null ? `+${Math.max(0, Math.round(d.net.avg - (d.gw.avg ?? 0)))} ms` : '–' },
    ...(mobile ? [{ level: (d.lte.level === 'unknown' ? 'unknown' : 'good') as Level, label: '' }] : []),
  ];
  return (
    <div className="pipeline">
      {nodes.map((n, i) => (
        <div className="pipe-seg" key={n.label}>
          <div className="pipe-node">
            <div className="pipe-orb">
              <Icon name={n.icon} size={22} />
            </div>
            <div className="pipe-label">{n.label}</div>
          </div>
          {i < links.length && (
            <div className={`pipe-link lvl-${links[i].level}`}>
              <svg viewBox="0 0 100 10" preserveAspectRatio="none">
                <line x1="0" y1="5" x2="100" y2="5" className="pipe-track" />
                <line x1="0" y1="5" x2="100" y2="5" className="pipe-flow" />
              </svg>
              {links[i].label && <span className="pipe-ms">{links[i].label}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
