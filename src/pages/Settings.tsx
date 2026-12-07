import { useEffect, useState } from 'react';
import { Help } from '../components/Help';
import { DiscoverySettingsPanel } from '../components/Discovery';
import { api, isElectron } from '../api';
import { Icon } from '../components/Icon';
import { Card } from '../components/ui';
import { useLive } from '../live';
import { setLightTone, setThemeMode, useLightTone, useResolvedTheme, useThemeMode, type LightTone, type ThemeMode } from '../theme';

export function SettingsPage() {
  const { app, updateSettings } = useLive();
  const themeMode = useThemeMode();
  const tone = useLightTone();
  const resolved = useResolvedTheme();
  const s = app?.settings;
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [home, setHome] = useState('');
  const [target, setTarget] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!s) return;
    setKey(s.openCellIdKey);
    setHome(s.homeLat != null && s.homeLon != null ? `${s.homeLat}, ${s.homeLon}` : '');
    setTarget(s.pingTarget);
  }, [s?.openCellIdKey, s?.homeLat, s?.homeLon, s?.pingTarget]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 2500);
  };

  const saveHome = () => {
    if (!home.trim()) {
      updateSettings({ homeLat: null, homeLon: null });
      flash('Home location cleared');
      return;
    }
    const m = home.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if (!m) return flash('Use the format: 6.9271, 79.8612');
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return flash('That doesn’t look like a valid location');
    updateSettings({ homeLat: lat, homeLon: lon });
    flash('Home location saved');
  };

  const saveTarget = () => {
    const t = target.trim();
    if (!/^(?!-)[a-z0-9.-]{1,253}$/i.test(t)) return flash('Enter an IP address or hostname');
    updateSettings({ pingTarget: t });
    flash('Ping target saved');
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Settings <Help id="settings" /></h1>
          <p className="muted">Everything is stored locally on this PC.</p>
        </div>
        {msg && <div className="toast">{msg}</div>}
      </header>

      <div className="grid">
        <Card className="span-12" title="Appearance" icon="overview" help="appearance">
          <div className="appearance-row">
            <div className="appearance-label">
              <b>Theme</b>
              <span>Auto follows your Windows setting.</span>
            </div>
            <div className="segmented" role="radiogroup" aria-label="Theme">
              {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
                <button key={m} className={themeMode === m ? 'on' : ''} onClick={() => setThemeMode(m)} role="radio" aria-checked={themeMode === m}>
                  {m === 'system' ? 'Auto' : m === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </div>
          <div className="appearance-row">
            <div className="appearance-label">
              <b>Light mode background</b>
              <span>{resolved === 'dark' ? 'Switch to light mode to see the difference.' : 'Warm white is a calm cream. Soft white glows golden, like a soft-white bulb.'}</span>
            </div>
            <div className="tone-options" role="radiogroup" aria-label="Light mode background">
              {(['warm', 'soft'] as LightTone[]).map((t) => (
                <button key={t} className={`tone-option ${tone === t ? 'on' : ''}`} onClick={() => setLightTone(t)} role="radio" aria-checked={tone === t}>
                  <span className={`tone-swatch ${t}`} />
                  {t === 'warm' ? 'Warm white' : 'Soft white'}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card className="span-12" title="Device discovery" icon="devices" help="discovery">
          <DiscoverySettingsPanel />
        </Card>

        <Card className="span-6" title="Tower lookup (OpenCelliD)" icon="tower">
          <p className="small muted">A free API key lets WaveSight find your 4G tower on the map. Sign up at opencellid.org, then paste the key here.</p>
          <div className="row gap">
            <input className="input grow" type={showKey ? 'text' : 'password'} value={key} placeholder="pk.xxxxxxxx…" onChange={(e) => setKey(e.target.value)} />
            <button className="btn small ghost" onClick={() => setShowKey((v) => !v)}>{showKey ? 'Hide' : 'Show'}</button>
            <button className="btn small primary" onClick={() => { updateSettings({ openCellIdKey: key.trim() }); flash('API key saved'); }}>Save</button>
          </div>
          <button className="btn small link" onClick={() => api.openExternal('https://opencellid.org/')}>
            <Icon name="external" size={13} /> Get a free key
          </button>
        </Card>

        <Card className="span-6" title="Home location" icon="pin">
          <p className="small muted">
            Used only on this PC, to work out how far away the tower is and in which direction. In Google Maps, right-click your house and click the coordinates to copy them.
          </p>
          <div className="row gap">
            <input className="input grow" value={home} placeholder="6.9271, 79.8612" onChange={(e) => setHome(e.target.value)} />
            <button className="btn small primary" onClick={saveHome}>Save</button>
          </div>
        </Card>

        <Card className="span-6" title="Internet ping target" icon="globe">
          <p className="small muted">Pinged every second to measure the hop from your router to the internet. Cloudflare’s 1.1.1.1 is a good default.</p>
          <div className="row gap">
            <input className="input grow" value={target} onChange={(e) => setTarget(e.target.value)} />
            <button className="btn small primary" onClick={saveTarget}>Save</button>
          </div>
        </Card>

        <Card className="span-6" title="Guided tour" icon="play" tour="tour-card">
          <p className="small muted">A one-minute walkthrough of every page. It opens by itself the first time WaveSight starts.</p>
          <button className="btn small primary" onClick={() => window.dispatchEvent(new Event('ws-start-tour'))}>
            Replay the tour
          </button>
        </Card>

        <Card className="span-12" title="Saved rooms" icon="cube">
          <p className="small muted">
            You have {s?.rooms?.length || 1} saved floor plan{(s?.rooms?.length || 1) === 1 ? '' : 's'}. Rename, duplicate or delete them in WiFi Vision, under Room
            simulation. Every change saves automatically.
          </p>
        </Card>

        <Card className="span-12" title="About WaveSight" icon="info">
          <div className="about">
            <div>
              <b>Data use</b>
              <p className="small muted">
                Background monitoring uses well under 1 MB a day. Router readings stay on your home network and use no internet data. Speed tests are the only heavy
                feature, and show their cost before you run them.
              </p>
            </div>
            <div>
              <b>Privacy</b>
              <p className="small muted">
                No accounts, no cloud. Your router is read without a password. Only two things ever leave this PC: speed-test traffic to Cloudflare, and (if you use it)
                the tower’s cell ID to OpenCelliD.
              </p>
            </div>
            <div>
              <b>Accuracy</b>
              <p className="small muted">
                Signal, ping, channels and router data are real measurements. Distances, the room heat map and motion sense are estimates from radio models,
                good for comparing spots, not for exact numbers.
              </p>
            </div>
          </div>
          <p className="muted small">Mode: {isElectron ? 'Desktop app (live data)' : 'Browser demo (synthetic data)'}</p>
        </Card>
      </div>
    </>
  );
}
