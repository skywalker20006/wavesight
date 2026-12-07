import { useState } from 'react';
import { Help } from '../components/Help';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Card, Empty, Pill } from '../components/ui';
import { useLive } from '../live';
import type { WifiNetwork } from '../types';

const CH5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165];
const PALETTE = ['var(--c1)', 'var(--c2)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c3)', 'var(--c1)', 'var(--c6)'];

/** How much a network on `other` channel disturbs channel `c` (2.4 GHz, 20 MHz wide = ±4 channels). */
const overlap24 = (c: number, other: number) => Math.max(0, 1 - Math.abs(c - other) / 5);
const weight = (rssi: number) => Math.max(0, rssi + 100) ** 2 / 100;

function congestion24(nets: WifiNetwork[]) {
  const others = nets.filter((n) => !n.connected && n.band.startsWith('2') && n.channel != null);
  return Array.from({ length: 13 }, (_, i) => {
    const c = i + 1;
    return { c, score: others.reduce((s, n) => s + weight(n.rssi) * overlap24(c, n.channel!), 0) };
  });
}

export function Channels() {
  const { live } = useLive();
  const [band, setBand] = useState<'2.4' | '5'>('2.4');
  const [scanning, setScanning] = useState(false);
  const nets = live?.networks ?? [];
  const own = live?.wifi;
  const shown = nets.filter((n) => (band === '2.4' ? n.band.startsWith('2') : n.band.startsWith('5')) && n.channel != null);

  const cong = congestion24(nets);
  const maxScore = Math.max(1, ...cong.map((c) => c.score));
  const best = [1, 6, 11].map((c) => cong[c - 1]).sort((a, b) => a.score - b.score)[0];
  const ownScore = own?.channel && own.channel <= 13 ? cong[own.channel - 1].score : null;
  const ownOn24 = !!own?.band.startsWith('2');

  const rescan = async () => {
    setScanning(true);
    await api.rescan();
    setScanning(false);
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Channels &amp; interference <Help id="channels" /></h1>
          <p className="muted">Networks on the same or overlapping channels have to take turns, so the more crowded your channel, the slower your WiFi.</p>
        </div>
        <div className="row gap">
          <div className="segmented tabs">
            <button className={band === '2.4' ? 'on' : ''} onClick={() => setBand('2.4')}>2.4 GHz</button>
            <button className={band === '5' ? 'on' : ''} onClick={() => setBand('5')}>5 GHz</button>
          </div>
          <button className="btn" onClick={rescan} disabled={scanning}>
            <Icon name="refresh" size={15} className={scanning ? 'spin' : ''} /> {scanning ? 'Scanning…' : 'Rescan'}
          </button>
        </div>
      </header>

      <div className="grid">
        <Card className="span-8" title={`${band} GHz spectrum`} icon="channels" help="spectrum">
          {shown.length ? <Spectrum nets={shown} band={band} /> : <Empty icon="channels" title={`No ${band} GHz networks visible`}>{band === '5' ? 'Many routers, including most 4G home routers, only broadcast on 2.4 GHz, so this is normal unless you or your neighbours have a 5 GHz router.' : 'Try Rescan.'}</Empty>}
        </Card>

        <Card className="span-4" title="Recommendation" icon="check" help="recommendation" tour="channel-rec">
          {ownOn24 && own?.channel ? (
            <>
              <div className="rec-big">
                <div>
                  <span className="muted small">You’re on</span>
                  <b>ch {own.channel}</b>
                </div>
                <Icon name="arrowUp" size={20} className="rec-arrow" />
                <div>
                  <span className="muted small">Best channel</span>
                  <b className="mint">ch {best.c}</b>
                </div>
              </div>
              <p className="small">
                {ownScore != null && best.score >= ownScore * 0.8
                  ? 'Your current channel is already one of the quietest. No change needed.'
                  : `Channel ${best.c} has the least overlap with your neighbours. ${[1, 6, 11].includes(own.channel) ? '' : `Channel ${own.channel} also overlaps both of its neighbours (1/6/11 are the only channels that don’t overlap each other).`}`}
              </p>
              <div className="howto">
                <b>How to change it</b>
                <ol>
                  <li>Open <code>{live?.gateway || 'your router’s address'}</code> in a browser and log in.</li>
                  <li>Settings → WLAN → WLAN Advanced Settings.</li>
                  <li>Set Channel to <b>{best.c}</b> and Apply. Devices reconnect in a few seconds.</li>
                </ol>
              </div>
            </>
          ) : (
            <p className="muted">Connect to a 2.4 GHz network to get a channel recommendation.</p>
          )}
        </Card>

        <Card className="span-12" title="2.4 GHz congestion by channel" icon="pulse" help="congestion" extra={<span className="muted small">lower is better · weighted by signal strength</span>}>
          <div className="cong">
            {cong.map((c) => (
              <div key={c.c} className={`cong-col ${own?.channel === c.c && ownOn24 ? 'own' : ''} ${c.c === best.c ? 'best' : ''}`}>
                <div className="cong-bar-bg">
                  <div className="cong-bar" style={{ height: `${Math.max(2, (c.score / maxScore) * 100)}%` }} />
                </div>
                <div className="cong-label">{c.c}</div>
                {[1, 6, 11].includes(c.c) && <div className="cong-tag">clean</div>}
              </div>
            ))}
          </div>
        </Card>

        <Card className="span-12" title={`All networks (${nets.length})`} icon="wifi" help="allNetworks">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Network</th>
                  <th>Signal</th>
                  <th>Band</th>
                  <th>Channel</th>
                  <th>Standard</th>
                  <th>Security</th>
                  <th>BSSID</th>
                </tr>
              </thead>
              <tbody>
                {[...nets].sort((a, b) => b.rssi - a.rssi).map((n) => (
                  <tr key={n.bssid} className={n.connected ? 'own' : ''}>
                    <td>
                      {n.ssid || <i className="muted">hidden</i>} {n.connected && <Pill level="good">you</Pill>}
                    </td>
                    <td className="num">{n.rssi} dBm</td>
                    <td>{n.band}</td>
                    <td className="num">{n.channel ?? '–'}</td>
                    <td>{n.radio}</td>
                    <td>{n.auth}</td>
                    <td className="mono muted">{n.bssid}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}

function Spectrum({ nets, band }: { nets: WifiNetwork[]; band: '2.4' | '5' }) {
  const W = 800;
  const H = 260;
  const padL = 40;
  const padB = 28;
  const lo = -100;
  const hi = -20;
  const xs = band === '2.4' ? { min: -1, max: 15 } : { min: -1, max: CH5.length };
  const xOf = (ch: number) => {
    const v = band === '2.4' ? ch : CH5.indexOf(ch) === -1 ? CH5.findIndex((c) => c > ch) : CH5.indexOf(ch);
    return padL + ((v - xs.min) / (xs.max - xs.min)) * (W - padL - 10);
  };
  const half = band === '2.4' ? 2 : 0.5;
  const xUnit = (W - padL - 10) / (xs.max - xs.min);
  const yOf = (dbm: number) => (H - padB) - ((Math.max(lo, Math.min(hi, dbm)) - lo) / (hi - lo)) * (H - padB - 14);
  const ticks = band === '2.4' ? Array.from({ length: 13 }, (_, i) => i + 1) : CH5;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spectrum">
      {[-90, -80, -70, -60, -50, -40, -30].map((d) => (
        <g key={d}>
          <line x1={padL} x2={W - 10} y1={yOf(d)} y2={yOf(d)} className="chart-grid" />
          <text x={padL - 6} y={yOf(d) + 4} className="axis-label" textAnchor="end">{d}</text>
        </g>
      ))}
      {ticks.map((c) => (
        <text key={c} x={xOf(c)} y={H - 8} className="axis-label" textAnchor="middle">{c}</text>
      ))}
      {nets.map((n, i) => {
        const cx = xOf(n.channel!);
        const x0 = cx - half * xUnit;
        const x1 = cx + half * xUnit;
        const base = yOf(lo);
        const peak = yOf(n.rssi);
        const color = n.connected ? 'var(--c3)' : PALETTE[i % PALETTE.length];
        const d = `M ${x0} ${base} C ${x0 + (x1 - x0) * 0.3} ${peak - 8}, ${x1 - (x1 - x0) * 0.3} ${peak - 8}, ${x1} ${base}`;
        return (
          <g key={n.bssid} className="hump">
            <path d={d} style={{ fill: color, stroke: color }} fillOpacity={n.connected ? 0.18 : 0.08} strokeWidth={n.connected ? 2 : 1.4} />
            <text x={cx} y={peak - 6} textAnchor="middle" className="hump-label" style={{ fill: color }}>
              {n.ssid || '(hidden)'}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
