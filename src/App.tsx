import { useEffect, useRef, useState } from 'react';
import { isElectron, isShots } from './api';
import { Icon } from './components/Icon';
import { useLive } from './live';
import { wifiGrade } from './lib/signal';
import { Channels } from './pages/Channels';
import { Overview } from './pages/Overview';
import { SettingsPage } from './pages/Settings';
import { SpeedTest } from './pages/SpeedTest';
import { TowerPage } from './pages/Tower';
import { Usage } from './pages/Usage';
import { Vision } from './pages/Vision';
import { flushSync } from 'react-dom';
import { Tour } from './components/Tour';
import { DiscoveryPrompt } from './components/Discovery';

const PAGES = [
  { id: 'overview', label: 'Overview', icon: 'overview' },
  { id: 'vision', label: 'WiFi Vision', icon: 'vision' },
  { id: 'speed', label: 'Speed Test', icon: 'speed' },
  { id: 'channels', label: 'Channels', icon: 'channels' },
  { id: 'tower', label: '4G Tower', icon: 'tower' },
  { id: 'usage', label: 'Data Usage', icon: 'usage' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const;

export type PageId = (typeof PAGES)[number]['id'];

function readPage(): PageId {
  try {
    const p = localStorage.getItem('ws.page');
    if (p && PAGES.some((x) => x.id === p)) return p as PageId;
  } catch {
    /* storage unavailable */
  }
  return 'overview';
}

export function App() {
  const [page, setPage] = useState<PageId>(readPage);
  const { live, app, updateSettings } = useLive();
  const [tourOpen, setTourOpen] = useState(false);
  const tourChecked = useRef(false);

  // first launch: start the guided tour once settings have loaded
  useEffect(() => {
    if (tourChecked.current || !app) return;
    tourChecked.current = true;
    if (!app.settings.tourDone) setTourOpen(true);
  }, [app]);

  // Settings page "Replay the tour" button
  useEffect(() => {
    const start = () => setTourOpen(true);
    window.addEventListener('ws-start-tour', start);
    return () => window.removeEventListener('ws-start-tour', start);
  }, []);

  const closeTour = () => {
    setTourOpen(false);
    updateSettings({ tourDone: true });
  };
  const contentRef = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('ws.page', page);
    } catch {
      /* ignore */
    }
  }, [page]);

  /** Switch pages with a soft cross-fade (View Transitions API when available). */
  const go = (p: PageId) => {
    if (p === page) return;
    const swap = () => {
      flushSync(() => setPage(p));
      contentRef.current?.scrollTo({ top: 0 });
    };
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduce) swap();
    else document.startViewTransition(swap);
  };

  const g = wifiGrade(live?.wifi?.rssi);

  return (
    <div className="app">
      <div className="titlebar">
        {!isElectron && !isShots && <span className="demo-badge">Demo data. Run npm run dev for live readings.</span>}
      </div>
      <aside className="sidebar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 13.5a14 14 0 0 1 20 0" />
            <path d="M10 17.5a8.5 8.5 0 0 1 12 0" />
            <circle cx="16" cy="22.5" r="2" fill="currentColor" stroke="none" />
          </svg>
          <div className="brand-name">WaveSight</div>
        </div>
        <nav className="nav" data-tour="nav">
          {PAGES.map((p) => (
            <button key={p.id} className={`nav-item ${page === p.id ? 'active' : ''}`} onClick={() => go(p.id)}>
              <Icon name={p.icon} size={18} />
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-status">
            <div className={`side-dot lvl-${g.level}`} />
            <div className="side-status-text">
              <div className="side-ssid">{live?.wifi?.ssid || (live?.wifiError ? 'WiFi unavailable' : 'Connecting…')}</div>
              <div className="side-meta">{live?.wifi?.rssi != null ? `${live.wifi.rssi} dBm · ${g.label}` : 'No signal yet'}</div>
            </div>
          </div>
        </div>
      </aside>
      <main className="content" ref={contentRef}>
        {live?.wifiError === 'location' && (
          <div className="banner">
            <Icon name="alert" size={18} />
            <span>
              Windows needs <b>Location services</b> turned on to read WiFi details (a Windows 11 privacy rule).
            </span>
            <button className="btn small" onClick={() => window.wavesight?.openExternal('ms-settings:privacy-location')}>
              Open settings
            </button>
          </div>
        )}
        <DiscoveryPrompt />
        <div className="page" key={page}>
          {page === 'overview' && <Overview go={go} />}
          {page === 'vision' && <Vision />}
          {page === 'speed' && <SpeedTest />}
          {page === 'channels' && <Channels />}
          {page === 'tower' && <TowerPage go={go} />}
          {page === 'usage' && <Usage />}
          {page === 'settings' && <SettingsPage />}
        </div>
      </main>
      {tourOpen && <Tour go={go} onClose={closeTour} />}
    </div>
  );
}
