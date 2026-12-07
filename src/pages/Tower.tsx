import { useState } from 'react';
import { Help } from '../components/Help';
import type { HelpKey } from '../lib/help';
import type { PageId } from '../App';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Card, Empty, LineChart, Meter, Pill, SignalBars } from '../components/ui';
import { useLive } from '../live';
import { fmtDistance, fmtDuration, fmtRate } from '../lib/format';
import { bearingDeg, compass, haversineKm, rsrpGrade, rsrqGrade, sinrGrade, towerRangeKm, type Grade } from '../lib/signal';

export function TowerPage({ go }: { go: (p: PageId) => void }) {
  const { live, hist, app, refreshApp } = useLive();
  const r = live?.router;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!r) {
    return (
      <>
        <header className="page-head">
          <div>
            <h1>4G Tower <Help id="tower" /></h1>
          </div>
        </header>
        <Card>
          {live?.routerState === 'unsupported' ? (
            <Empty icon="tower" title="Router not supported">
              This page reads 4G signal details from Huawei mobile routers (B310, B311, B315, B525, B535, E5 pocket WiFi and similar), on any carrier. Your router at {live.gateway} doesn’t offer this, which is normal for fibre, cable and DSL routers. Everything else in WaveSight works as usual.
            </Empty>
          ) : (
            <Empty icon="tower" title="Looking for your router…">
              Checking {live?.gateway ?? 'your router'} for 4G signal details.
            </Empty>
          )}
        </Card>
      </>
    );
  }

  const tower = app?.tower && app.tower.eci === r.eci ? app.tower : null;
  const s = app?.settings;
  const home = s?.homeLat != null && s?.homeLon != null ? { lat: s.homeLat, lon: s.homeLon } : null;
  const dist = tower && home ? haversineKm(home.lat, home.lon, tower.lat, tower.lon) : null;
  const brg = tower && home ? bearingDeg(home.lat, home.lon, tower.lat, tower.lon) : null;
  const range = r.rsrp != null ? towerRangeKm(r.rsrp) : null;

  const lookup = async () => {
    setBusy(true);
    setErr(null);
    const res = await api.lookupTower();
    setBusy(false);
    if (res.error) setErr(res.error);
    else refreshApp();
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>4G Tower <Help id="tower" /></h1>
          <p className="muted">
            What your {r.model} sees on its 4G link to {r.operator || 'the network'}. On 4G home internet, this is usually where slowdowns happen.
          </p>
        </div>
        <div className="tower-badge">
          <SignalBars value={r.signalIcon} max={r.maxSignal} />
          <div>
            <b>{r.operator || 'Operator'}</b>
            <span className="muted small">{r.networkType} · {r.connected ? 'connected' : 'disconnected'}</span>
          </div>
        </div>
      </header>

      <div className="grid">
        <Metric className="span-3" name="RSRP" help="rsrp" tour="tower-rsrp" value={r.rsrp} unit="dBm" grade={rsrpGrade(r.rsrp)} hint="Signal power from the tower. Above −90 is good; below −100 is weak." />
        <Metric className="span-3" name="SINR" help="sinr" value={r.sinr} unit="dB" grade={sinrGrade(r.sinr)} hint="Signal vs. noise & interference. The biggest factor for speed. Aim for 13+." />
        <Metric className="span-3" name="RSRQ" help="rsrq" value={r.rsrq} unit="dB" grade={rsrqGrade(r.rsrq)} hint="Signal quality. Drops when the cell is crowded; above −10 is great." />
        <Card className="span-3">
          <div className="metric-name">4G traffic now <Help id="traffic4g" /></div>
          <div className="metric-value">
            {fmtRate(r.downRate)}
            <small> ↓</small>
          </div>
          <div className="muted small">{fmtRate(r.upRate)} ↑ · whole household</div>
          <div className="muted small" style={{ marginTop: 10 }}>
            Online for {fmtDuration(r.sessionTime)}
          </div>
        </Card>

        <Card className="span-6" title="Signal power over time (RSRP)" icon="pulse" help="signalCharts">
          <LineChart series={[{ label: 'RSRP dBm', color: 'var(--c4)', values: hist.map((h) => h.rsrp), fill: true }]} min={-125} max={-65} format={(v) => `${Math.round(v)}`} />
        </Card>
        <Card className="span-6" title="Quality over time (SINR)" icon="pulse" help="signalCharts">
          <LineChart series={[{ label: 'SINR dB', color: 'var(--c3)', values: hist.map((h) => h.sinr), fill: true }]} min={-5} max={30} format={(v) => `${Math.round(v)}`} />
        </Card>

        <Card className="span-4" title="Serving cell" icon="tower" help="servingCell">
          <div className="kv-grid">
            <div><span>Tower (eNB) ID</span><b>{r.enb ?? '–'}</b></div>
            <div><span>Sector</span><b>{r.sector ?? '–'}</b></div>
            <div><span>Cell ID (ECI)</span><b>{r.eci ?? '–'}</b></div>
            <div><span>Physical cell (PCI)</span><b>{r.pci || '–'}</b></div>
            <div><span>Area code (TAC)</span><b>{r.tac || '–'}</b></div>
            <div><span>MCC-MNC</span><b>{r.mcc && r.mnc ? `${r.mcc}-${r.mnc}` : '–'}</b></div>
            <div><span>Band</span><b>{r.band || 'not reported'}</b></div>
            <div><span>Router</span><b>{r.model}</b></div>
          </div>
          <p className="muted small">The sector tells you which side of the tower’s antennas you’re on (most towers have 3, each covering ~120°).</p>
        </Card>

        <Card className="span-4" title="How far is the tower?" icon="pin" help="towerDistance">
          {range ? (
            <>
              <div className="cov-big">
                {range[0] < 1 ? `${Math.round(range[0] * 1000)} m` : `${range[0].toFixed(1)}`}
                <small>{range[0] < 1 ? '' : ' km'}</small> – {range[1] < 1 ? `${Math.round(range[1] * 1000)} m` : `${range[1].toFixed(1)} km`}
              </div>
              <p className="muted small">
                Estimated from signal power alone (radio path-loss model). Walls, hills and trees all weaken the signal, so treat this as a rough range.
              </p>
            </>
          ) : (
            <p className="muted">Waiting for RSRP…</p>
          )}
          {tower && (
            <div className="tower-found">
              <div className="row gap">
                {brg != null && <Compass deg={brg} />}
                <div>
                  <div className="small muted">Tower location (OpenCelliD)</div>
                  <b>{tower.lat.toFixed(5)}, {tower.lon.toFixed(5)}</b>
                  <div className="small muted">Tower data © OpenCelliD contributors, CC BY-SA 4.0</div>
                  {dist != null && brg != null && (
                    <div className="mint">
                      {fmtDistance(dist * 1000)} to the {compass(brg)} ({Math.round(brg)}°)
                    </div>
                  )}
                  {!home && <div className="small muted">Add your home location in Settings to get distance and direction.</div>}
                </div>
              </div>
              <button className="btn small" onClick={() => api.openExternal(`https://www.google.com/maps?q=${tower.lat},${tower.lon}`)}>
                <Icon name="external" size={14} /> Open in Google Maps
              </button>
            </div>
          )}
        </Card>

        <Card className="span-4" title="Locate the exact tower" icon="globe" help="locate">
          <p className="small">
            OpenCelliD is a free, crowd-sourced map of cell towers. With a free API key, WaveSight can look up where tower <b>{r.enb}</b> is.
          </p>
          {s?.openCellIdKey ? (
            <button className="btn primary full" onClick={lookup} disabled={busy}>
              <Icon name="pin" size={15} /> {busy ? 'Looking up…' : tower ? 'Look up again' : 'Find my tower'}
            </button>
          ) : (
            <div className="row gap">
              <button className="btn small" onClick={() => api.openExternal('https://opencellid.org/')}>
                <Icon name="external" size={14} /> Get a free key
              </button>
              <button className="btn small primary" onClick={() => go('settings')}>
                Add key in Settings
              </button>
            </div>
          )}
          {err && <div className="error-line">{err}</div>}
          <p className="muted small">Only the cell ID is sent to OpenCelliD, never your location.</p>
        </Card>

        <Card className="span-12" title="What this means for you" icon="info" help="advice">
          <Advice rsrp={r.rsrp} sinr={r.sinr} rsrq={r.rsrq} />
        </Card>
      </div>
    </>
  );
}

function Metric({ name, value, unit, grade, hint, className, help, tour }: { help: HelpKey; tour?: string; name: string; value: number | null; unit: string; grade: Grade; hint: string; className: string }) {
  return (
    <Card className={className} tour={tour}>
      <div className="metric-top">
        <span className="metric-name">{name} <Help id={help} /></span>
        <Pill level={grade.level}>{grade.label}</Pill>
      </div>
      <div className="metric-value">
        {value ?? '–'}
        <small> {unit}</small>
      </div>
      <Meter value={grade.score} level={grade.level} />
      <p className="muted small">{hint}</p>
    </Card>
  );
}

function Compass({ deg }: { deg: number }) {
  return (
    <svg viewBox="-30 -30 60 60" width={64} height={64} className="compass">
      <circle r={27} />
      {['N', 'E', 'S', 'W'].map((d, i) => (
        <text key={d} x={Math.sin((i * Math.PI) / 2) * 20} y={-Math.cos((i * Math.PI) / 2) * 20 + 3} textAnchor="middle">
          {d}
        </text>
      ))}
      <g transform={`rotate(${deg})`}>
        <path d="M0 -17 L5 2 L0 -2 L-5 2 Z" className="compass-needle" />
      </g>
    </svg>
  );
}

function Advice({ rsrp, sinr, rsrq }: { rsrp: number | null; sinr: number | null; rsrq: number | null }) {
  const tips: { level: 'good' | 'warn' | 'bad'; text: string }[] = [];
  if (rsrp != null) {
    if (rsrp < -100)
      tips.push({ level: 'bad', text: `Signal power is weak (${rsrp} dBm). Every 3 dB you gain doubles the signal power: try the router on a high shelf next to a window, ideally on the side of the house facing the tower.` });
    else if (rsrp < -90) tips.push({ level: 'warn', text: `Signal power is fair (${rsrp} dBm). A spot nearer a window or higher up can still add several dB.` });
    else tips.push({ level: 'good', text: `Signal power is strong (${rsrp} dBm), so placement isn’t your problem.` });
  }
  if (sinr != null) {
    if (sinr < 0) tips.push({ level: 'bad', text: `SINR is negative (${sinr} dB): more noise than signal. Usually caused by being between two towers. Moving the router even 1–2 m can lock it to a cleaner cell.` });
    else if (sinr < 13) tips.push({ level: 'warn', text: `SINR is ${sinr} dB. Speeds drop sharply below ~13 dB. Try a few spots and watch the SINR chart for 30 s at each.` });
    else tips.push({ level: 'good', text: `SINR is ${sinr} dB, a clean signal.` });
  }
  if (rsrq != null && rsrq < -12 && (rsrp ?? -200) > -95)
    tips.push({ level: 'warn', text: `Strong signal but low quality (RSRQ ${rsrq} dB) means the tower is crowded. Slowdowns at peak hours (7–11 pm) are the tower, not you. The Speed Test page’s time-of-day chart will show it.` });
  tips.push({ level: 'good', text: 'Tip: walk the router around with this page open. The charts update every 2 seconds, so you can find the best spot in a few minutes.' });
  return (
    <ul className="advice">
      {tips.map((t, i) => (
        <li key={i} className={`lvl-${t.level}`}>
          <Icon name={t.level === 'good' ? 'check' : 'alert'} size={16} />
          <span>{t.text}</span>
        </li>
      ))}
    </ul>
  );
}
