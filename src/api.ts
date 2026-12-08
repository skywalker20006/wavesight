import type { AppState, LiveSample, RouterInfo, Settings, SpeedProgress, SpeedResult, WaveSightApi, WifiNetwork } from './types';

declare global {
  interface Window {
    wavesight?: WaveSightApi;
  }
}

/** Screenshot mode (?shots): demo data without the demo badge, tour or prompts. */
export const isShots = typeof location !== 'undefined' && new URLSearchParams(location.search).has('shots');

/** True when running inside Electron with the real backend. */
export const isElectron = typeof window !== 'undefined' && !!window.wavesight;

// ---------------------------------------------------------------------------
// Demo backend: used when the UI is opened in a normal browser (`npm run preview:web`)
// so the interface can be designed without Electron. All values are made up:
// network names, hardware addresses, IPs and cell IDs are fictional.
// ---------------------------------------------------------------------------
function createMockApi(): WaveSightApi {
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  let settings: Settings = {
    openCellIdKey: '',
    homeLat: null,
    homeLon: null,
    planGB: 60,
    speedProfile: 'lite',
    pingTarget: '1.1.1.1',
    room: null,
    rooms: [],
    activeRoomId: null,
    deviceNames: {},
    tourDone: isShots,
    discovery: { enabled: true, networks: isShots ? { 'wifi:Aurora Home': 'allow' } : {} },
  };
  const history: SpeedResult[] = Array.from({ length: 9 }, (_, i) => ({
    ts: Date.now() - (9 - i) * 3.6e6 * 5,
    profile: 'lite',
    ping: rnd(28, 70),
    jitter: rnd(3, 18),
    down: rnd(4, 22),
    up: rnd(1.5, 8),
    usedBytes: 12e6,
    server: { colo: 'SIN', city: 'Singapore', country: 'SG', isp: 'Example ISP' },
  }));
  const usage: AppState['usage'] = {};
  const routerDays: AppState['routerDays'] = {};
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.now() - i * 864e5);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    usage[k] = { rx: rnd(2e8, 1.6e9), tx: rnd(3e7, 2e8) };
    routerDays[k] = { down: rnd(8e8, 3e9), up: rnd(1e8, 4e8) };
  }
  const networks: WifiNetwork[] = [
    { ssid: 'Aurora Home', bssid: '02:1a:3f:5c:7e:90', auth: 'WPA2-Personal', signalPct: 94, rssi: -45, radio: '802.11n', band: '2.4 GHz', channel: 7, connected: true },
    { ssid: 'Neighbour_2.4G', bssid: '06:4b:2e:91:0c:13', auth: 'WPA2-Personal', signalPct: 38, rssi: -81, radio: '802.11n', band: '2.4 GHz', channel: 7, connected: false },
    { ssid: 'TP-Link_4A2C', bssid: '0a:7d:52:e4:33:21', auth: 'WPA2-Personal', signalPct: 24, rssi: -88, radio: '802.11n', band: '2.4 GHz', channel: 6, connected: false },
    { ssid: 'Galaxy A55', bssid: '0e:3c:88:19:a7:42', auth: 'WPA3-Personal', signalPct: 62, rssi: -69, radio: '802.11ax', band: '2.4 GHz', channel: 11, connected: false },
    { ssid: 'Willow-5G', bssid: '12:9f:40:6b:d2:55', auth: 'WPA2-Personal', signalPct: 30, rssi: -85, radio: '802.11ac', band: '5 GHz', channel: 44, connected: false },
    { ssid: '', bssid: '16:2e:c1:08:5f:66', auth: 'WPA2-Personal', signalPct: 46, rssi: -77, radio: '802.11n', band: '2.4 GHz', channel: 1, connected: false },
  ];
  let rssi = -45;
  let rsrp = -103;
  let sinr = 8;
  let totalDown = 483e9;
  const today = { rx: 6.2e8, tx: 7.1e7 };
  let speedCb: ((p: SpeedProgress) => void) | null = null;
  let cancelled = false;

  const mockDiscovery = () => {
    const key = 'wifi:Aurora Home';
    const d = settings.discovery;
    const c = d.networks[key];
    const state = !d.enabled ? 'off' : c === 'allow' ? 'active' : c === 'deny' ? 'denied' : 'ask';
    return { state, key, label: 'Aurora Home' } as const;
  };

  const noRouter = () => {
    try {
      return localStorage.getItem('ws.demo.router') === 'none';
    } catch {
      return false;
    }
  };

  const router = (): RouterInfo => ({
    model: 'B535-232', operator: 'Example Mobile', mcc: '001', mnc: '01', networkType: '4G LTE', connected: true,
    signalIcon: rsrp > -95 ? 3 : 2, maxSignal: 5, wifiUsers: 4,
    rsrp, rsrq: Math.round(rnd(-12, -8)), rssi: -77, sinr, pci: '302', cellId: '0041823-001',
    enb: 41823, sector: 1, eci: 10706689, tac: '1207', band: '',
    downRate: rnd(2e3, 4e5), upRate: rnd(5e2, 3e4), sessionDown: 1.74e9, sessionUp: 8.8e7, sessionTime: 9520,
    totalDown, totalUp: 59e9, monthDown: 15.1e9, monthUp: 2.0e9, monthClear: '2026-12-1',
  });

  return {
    onLive(cb) {
      const id = setInterval(() => {
        rssi = Math.max(-80, Math.min(-35, rssi + rnd(-1.5, 1.5) + (Math.random() < 0.06 ? rnd(-6, 6) : 0)));
        rsrp = Math.round(Math.max(-115, Math.min(-90, rsrp + rnd(-1.4, 1.4))));
        sinr = Math.round(Math.max(-2, Math.min(18, sinr + rnd(-1.2, 1.2))));
        const rx = rnd(2e3, 6e5);
        const tx = rnd(1e3, 8e4);
        today.rx += rx;
        today.tx += tx;
        totalDown += rx;
        for (const n of networks) if (!n.connected) n.rssi = Math.round(n.rssi + rnd(-1, 1));
        networks[0].rssi = Math.round(rssi);
        cb({
          t: Date.now(),
          wifi: {
            connected: true, name: 'Wi-Fi', description: 'Intel(R) Wi-Fi 6E AX211 160MHz', ssid: 'Aurora Home',
            bssid: '02:1a:3f:5c:7e:90', band: '2.4 GHz', channel: 7, radio: '802.11n', auth: 'WPA2-Personal',
            rxRate: 300, txRate: 300, signalPct: Math.min(100, Math.round(2 * (rssi + 100))), rssi: Math.round(rssi),
          },
          wifiError: null,
          gateway: '192.168.1.1',
          localIp: '192.168.1.20',
          gwPing: Math.random() < 0.02 ? null : rnd(0.5, 4),
          netPing: Math.random() < 0.03 ? null : rnd(28, 45) + (Math.random() < 0.15 ? rnd(20, 160) : 0),
          netTarget: '1.1.1.1',
          rxBps: rx,
          txBps: tx,
          // demo switch: localStorage ws.demo.router = 'none' simulates a fibre/cable router
          router: noRouter() ? null : router(),
          routerState: noRouter() ? 'unsupported' : 'hilink',
          home: { source: noRouter() ? 'upnp' : 'hilink', downRate: rnd(2e3, 4e5), upRate: rnd(5e2, 3e4) },
          networks: networks.map((n) => ({ ...n })),
          networksError: null,
          devices: [
            { ip: '192.168.1.1', ips: ['192.168.1.1'], mac: '02:1a:3f:5c:7e:90', isRouter: true, randomMac: false, online: true, firstSeen: 0, lastSeen: Date.now() },
            { ip: '192.168.1.21', ips: ['192.168.1.21'], mac: '1a:2b:3c:4d:5e:01', isRouter: false, randomMac: true, online: true, firstSeen: 0, lastSeen: Date.now() },
            { ip: '192.168.1.22', ips: ['192.168.1.22'], mac: '00:00:5e:00:53:02', isRouter: false, randomMac: false, online: true, firstSeen: 0, lastSeen: Date.now() },
            { ip: '192.168.1.23', ips: ['192.168.1.23'], mac: '1a:2b:3c:4d:5e:03', isRouter: false, randomMac: true, online: false, firstSeen: 0, lastSeen: Date.now() - 180000 },
          ],
          today: { ...today },
          lastScan: Date.now(),
          discovery: mockDiscovery(),
        });
      }, 1000);
      return () => clearInterval(id);
    },
    onSpeedProgress(cb) {
      speedCb = cb;
      return () => {
        speedCb = null;
      };
    },
    async runSpeedTest(profile) {
      cancelled = false;
      const server = { colo: 'SIN', city: 'Singapore', country: 'SG', isp: 'Example ISP' };
      const emit = (p: SpeedProgress) => speedCb?.(p);
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      emit({ phase: 'connecting', mbps: 0, bytes: 0, progress: 0 });
      await wait(500);
      emit({ phase: 'ping', mbps: 0, bytes: 0, progress: 0, server });
      await wait(900);
      const target = { down: rnd(6, 20), up: rnd(2, 7) };
      for (const phase of ['download', 'upload'] as const) {
        for (let i = 0; i <= 24; i++) {
          if (cancelled) return { error: 'cancelled' };
          const ramp = Math.min(1, i / 6);
          emit({ phase, mbps: target[phase === 'download' ? 'down' : 'up'] * ramp * rnd(0.85, 1.1), bytes: i * 4e5, progress: i / 24 });
          await wait(200);
        }
      }
      const result: SpeedResult = { ts: Date.now(), profile, ping: rnd(28, 45), jitter: rnd(3, 12), down: target.down, up: target.up, usedBytes: 12.6e6, server };
      history.push(result);
      return { result };
    },
    async cancelSpeedTest() {
      cancelled = true;
    },
    async speedProfiles() {
      return { lite: { label: 'Lite', bytes: 13e6 }, standard: { label: 'Standard', bytes: 50e6 }, full: { label: 'Full', bytes: 150e6 } };
    },
    async getState() {
      return { settings, speedHistory: history, usage, routerDays, tower: null };
    },
    async setSettings(patch) {
      settings = { ...settings, ...patch };
      return settings;
    },
    async rescan() {
      await new Promise((r) => setTimeout(r, 1200));
      return networks;
    },
    async lookupTower() {
      return { error: 'Demo mode: tower lookup runs in the desktop app.' };
    },
    async openExternal(url) {
      window.open(url, '_blank', 'noopener');
    },
  };
}

export const api: WaveSightApi = window.wavesight ?? createMockApi();
