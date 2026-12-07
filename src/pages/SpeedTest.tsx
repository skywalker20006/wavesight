import { useEffect, useState } from 'react';
import { Help } from '../components/Help';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Card, Empty, Gauge, Stat } from '../components/ui';
import { useLive } from '../live';
import { fmtBytes, fmtMs, timeAgo } from '../lib/format';
import type { SpeedProfile, SpeedProgress, SpeedResult } from '../types';

const PROFILE_INFO: Record<SpeedProfile, { label: string; bytes: number; note: string }> = {
  lite: { label: 'Lite', bytes: 13e6, note: 'Quick check, light on data' },
  standard: { label: 'Standard', bytes: 50e6, note: 'More accurate' },
  full: { label: 'Full', bytes: 150e6, note: 'Most accurate, heavy' },
};

const PHASE_TEXT: Record<SpeedProgress['phase'], string> = {
  connecting: 'Finding nearest server…',
  ping: 'Measuring latency…',
  download: 'Testing download',
  upload: 'Testing upload',
};

// Gauge scale is logarithmic so 1 Mbps and 100 Mbps both read well.
const scale = (mbps: number) => Math.min(1, Math.log10(1 + mbps) / Math.log10(1 + 200));

export function SpeedTest() {
  const { app, refreshApp, updateSettings } = useLive();
  const [profile, setProfile] = useState<SpeedProfile>('lite');
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState<SpeedProgress | null>(null);
  const [result, setResult] = useState<SpeedResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (app?.settings.speedProfile) setProfile(app.settings.speedProfile);
  }, [app?.settings.speedProfile]);

  useEffect(() => api.onSpeedProgress((p) => setProg(p)), []);

  const start = async () => {
    setRunning(true);
    setResult(null);
    setError(null);
    setProg({ phase: 'connecting', mbps: 0, bytes: 0, progress: 0 });
    const res = await api.runSpeedTest(profile);
    setRunning(false);
    setProg(null);
    if (res.result) {
      setResult(res.result);
      refreshApp();
    } else if (res.error && res.error !== 'cancelled') setError(res.error);
  };

  const choose = (p: SpeedProfile) => {
    setProfile(p);
    updateSettings({ speedProfile: p });
  };

  const history = app?.speedHistory ?? [];
  const shown = running ? prog?.mbps ?? 0 : result ? result.down : 0;
  const best = history.length ? Math.max(...history.map((h) => h.down)) : 0;
  const totalUsed = history.reduce((a, h) => a + (h.usedBytes || 0), 0);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Speed Test <Help id="speed" /></h1>
          <p className="muted">Measures your real internet speed against the nearest Cloudflare server. Every test uses data, so pick a size.</p>
        </div>
      </header>

      <div className="grid">
        <Card className="span-7 speed-main" title="Run a test" icon="speed" help="speedMain" tour="speed">
          <div className="speed-stage">
            <Gauge
              size={300}
              value={scale(shown)}
              center={running && prog && (prog.phase === 'connecting' || prog.phase === 'ping') ? '…' : shown.toFixed(shown >= 100 ? 0 : 1)}
              unit="Mbps"
              color={prog?.phase === 'upload' ? 'var(--c2)' : 'var(--accent)'}
              caption={
                <span className="muted">
                  {running && prog ? PHASE_TEXT[prog.phase] : result ? 'Download speed' : 'Ready'}
                </span>
              }
            />
            {running && prog && (prog.phase === 'download' || prog.phase === 'upload') && (
              <div className="speed-progress">
                <div className="speed-progress-bar" style={{ width: `${prog.progress * 100}%` }} />
              </div>
            )}
            {(result || prog?.server) && (
              <div className="speed-server muted">
                <Icon name="pin" size={14} />
                {(result?.server ?? prog?.server)?.city || 'Nearest'} {(result?.server ?? prog?.server)?.colo ? `(${(result?.server ?? prog?.server)?.colo})` : ''}
                {(result?.server ?? prog?.server)?.isp ? ` · via ${(result?.server ?? prog?.server)?.isp}` : ''}
              </div>
            )}
          </div>

          {result && (
            <div className="stat-row result-row">
              <Stat label="Download" value={`${result.down.toFixed(1)} Mbps`} color="var(--c1)" />
              <Stat label="Upload" value={`${result.up.toFixed(1)} Mbps`} color="var(--c2)" />
              <Stat label="Ping" value={fmtMs(result.ping)} sub={`jitter ${fmtMs(result.jitter)}`} />
              <Stat label="Data used" value={fmtBytes(result.usedBytes)} />
            </div>
          )}
          {error && <div className="error-line">Test failed: {error}</div>}

          <div className="speed-controls">
            <div className="segmented">
              {(Object.keys(PROFILE_INFO) as SpeedProfile[]).map((p) => (
                <button key={p} className={profile === p ? 'on' : ''} disabled={running} onClick={() => choose(p)}>
                  <b>{PROFILE_INFO[p].label}</b>
                  <span>≈ {fmtBytes(PROFILE_INFO[p].bytes, 0)}</span>
                </button>
              ))}
            </div>
            {running ? (
              <button className="btn danger big" onClick={() => api.cancelSpeedTest()}>
                <Icon name="stop" size={16} /> Stop
              </button>
            ) : (
              <button className="btn primary big" onClick={start}>
                <Icon name="play" size={16} /> Start test
              </button>
            )}
          </div>
          <p className="muted small center">
            {PROFILE_INFO[profile].note}. Uses up to ≈ {fmtBytes(PROFILE_INFO[profile].bytes, 0)} of your data plan; slow links stop early and use less.
          </p>
        </Card>

        <Card className="span-5" title="Your speed by time of day" icon="pulse" help="timeOfDay">
          {history.length ? (
            <>
              <HourChart history={history} />
              <div className="stat-row">
                <Stat label="Tests" value={history.length} />
                <Stat label="Best ↓" value={`${best.toFixed(1)} Mbps`} />
                <Stat label="Data spent" value={fmtBytes(totalUsed)} />
              </div>
            </>
          ) : (
            <Empty icon="speed" title="No tests yet">
              Run a few tests at different times and this chart will show when your provider’s network is busiest.
            </Empty>
          )}
        </Card>

        <Card className="span-12" title="History" icon="refresh" help="history">
          {history.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Download</th>
                    <th>Upload</th>
                    <th>Ping</th>
                    <th>Jitter</th>
                    <th>Server</th>
                    <th>Size</th>
                    <th>Data used</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().slice(0, 25).map((h) => (
                    <tr key={h.ts}>
                      <td>
                        {new Date(h.ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                        <span className="muted small"> · {timeAgo(h.ts)}</span>
                      </td>
                      <td className="num cyan">{h.down.toFixed(1)} Mbps</td>
                      <td className="num violet">{h.up.toFixed(1)} Mbps</td>
                      <td className="num">{fmtMs(h.ping)}</td>
                      <td className="num">{fmtMs(h.jitter)}</td>
                      <td>{h.server.city || h.server.colo || '–'}</td>
                      <td>{PROFILE_INFO[h.profile]?.label ?? h.profile}</td>
                      <td className="num">{fmtBytes(h.usedBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Results will appear here.</p>
          )}
        </Card>
      </div>
    </>
  );
}

function HourChart({ history }: { history: SpeedResult[] }) {
  const buckets = Array.from({ length: 8 }, () => [] as number[]); // 3-hour buckets
  for (const h of history) buckets[Math.floor(new Date(h.ts).getHours() / 3)].push(h.down);
  const avgs = buckets.map((b) => (b.length ? b.reduce((a, c) => a + c, 0) / b.length : null));
  const hi = Math.max(1, ...avgs.map((a) => a ?? 0));
  const labels = ['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p'];
  const nowB = Math.floor(new Date().getHours() / 3);
  return (
    <div className="hour-chart">
      {avgs.map((a, i) => (
        <div key={i} className={`hour-col ${i === nowB ? 'now' : ''}`} title={a != null ? `${a.toFixed(1)} Mbps average` : 'No tests in this window'}>
          <div className="hour-val">{a != null ? a.toFixed(1) : ''}</div>
          <div className="hour-bar-bg">
            <div className="hour-bar" style={{ height: a != null ? `${(a / hi) * 100}%` : '0%' }} />
          </div>
          <div className="hour-label">{labels[i]}</div>
        </div>
      ))}
    </div>
  );
}
