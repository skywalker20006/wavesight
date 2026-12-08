'use strict';
const { app, BrowserWindow, ipcMain, shell, screen } = require('electron');
const path = require('path');
const { getInterface, getNetworks, triggerScan } = require('./lib/wifi.cjs');
const { getGateway, ping, getCounters, getDevices, sweepSubnet, isPrivateIPv4 } = require('./lib/net.cjs');
const { HiLinkRouter } = require('./lib/router.cjs');
const { UpnpGateway, counterDelta } = require('./lib/upnp.cjs');
const { runSpeedTest, PROFILES } = require('./lib/speedtest.cjs');
const { Store, dayKey } = require('./lib/store.cjs');

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
// WAVESIGHT_DEMO=1: run the UI on built-in fictional data (for screenshots); no real readings
const DEMO = !!process.env.WAVESIGHT_DEMO;
if (DEMO) app.setPath('userData', path.join(app.getPath('appData'), 'wavesight-demo')); // keep demo runs away from real data
// dev/test aids: a throwaway profile, and a UPnP description URL to use instead of discovery
if (process.env.WAVESIGHT_PROFILE) app.setPath('userData', path.join(app.getPath('appData'), 'wavesight-' + process.env.WAVESIGHT_PROFILE.replace(/[^a-z0-9-]/gi, '')));
const UPNP_TEST_LOCATION = process.env.WAVESIGHT_UPNP_LOCATION || null;
let win = null;
let store = null;

// ---------------------------------------------------------------- live state
const live = {
  wifi: null,
  wifiError: null,
  gateway: null,
  localIp: null,
  networks: [],
  networksError: null,
  devices: [],
  router: null,
  routerState: 'unknown', // unknown | hilink | unsupported
  rxBps: 0,
  txBps: 0,
  lastScan: 0,
};
let router = null;
// whole-home traffic from routers without the Huawei API, via UPnP
let upnp = null;
let upnpTriedAt = 0;
let upnpPrev = null;
let wifiReady = false;
let prevCounters = null;
let prevCountersAt = 0;
let stopped = false;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

async function refreshGateway() {
  const g = await getGateway();
  const gw = g ? g.gateway : null;
  live.localIp = g ? g.localIp : null;
  if (gw !== live.gateway) {
    live.gateway = gw;
    router = null;
    live.router = null;
    live.routerState = 'unknown';
    live.home = null;
    upnp = null;
    upnpTriedAt = 0;
    upnpPrev = null;
    if (gw) {
      const r = new HiLinkRouter(gw);
      const ok = UPNP_TEST_LOCATION ? false : await r.detect();
      if (live.gateway === gw) {
        router = ok ? r : null;
        live.routerState = ok ? 'hilink' : 'unsupported';
      }
    }
  }
}

function addLaptopUsage(rx, tx) {
  const k = dayKey();
  const u = store.data.usage[k] || (store.data.usage[k] = { rx: 0, tx: 0 });
  u.rx += rx;
  u.tx += tx;
  store.save();
}

function trackRouterDay(r) {
  if (!r || !r.totalDown) return;
  const k = dayKey();
  let d = store.data.routerDays[k];
  if (d && d.startDown === undefined) {
    // today was counted via UPnP so far: carry on from that total
    d.startDown = r.totalDown - (d.down || 0);
    d.startUp = r.totalUp - (d.up || 0);
  }
  if (!d || r.totalDown < d.startDown || r.totalUp < d.startUp) {
    d = store.data.routerDays[k] = { startDown: r.totalDown, startUp: r.totalUp, down: 0, up: 0 };
  }
  d.down = r.totalDown - d.startDown;
  d.up = r.totalUp - d.startUp;
  store.save();
}

async function fastTick() {
  const target = store.data.settings.pingTarget || '1.1.1.1';
  const [wifi, gwPing, netPing, counters] = await Promise.all([
    getInterface(),
    ping(live.gateway),
    ping(target),
    getCounters(),
  ]);
  if (wifi && wifi.error) {
    live.wifi = null;
    live.wifiError = wifi.error;
  } else {
    live.wifi = wifi;
    live.wifiError = null;
  }
  wifiReady = true;

  const now = Date.now();
  if (counters && prevCounters) {
    const dt = (now - prevCountersAt) / 1000;
    let drx = counters.rx - prevCounters.rx;
    let dtx = counters.tx - prevCounters.tx;
    if (drx < 0) drx += 2 ** 32; // netstat counters are 32-bit and wrap at 4 GB
    if (dtx < 0) dtx += 2 ** 32;
    if (dt > 0 && drx < 5e9 && dtx < 5e9) {
      live.rxBps = drx / dt;
      live.txBps = dtx / dt;
      addLaptopUsage(drx, dtx);
    }
  }
  if (counters) {
    prevCounters = counters;
    prevCountersAt = now;
  }

  const today = store.data.usage[dayKey()] || { rx: 0, tx: 0 };
  send('live', {
    t: now,
    wifi: live.wifi,
    wifiError: live.wifiError,
    gateway: live.gateway,
    localIp: live.localIp,
    gwPing,
    netPing,
    netTarget: target,
    rxBps: live.rxBps,
    txBps: live.txBps,
    router: live.router,
    home: live.home,
    routerState: live.routerState,
    networks: live.networks,
    networksError: live.networksError,
    devices: live.devices,
    discovery: discoveryState(),
    today,
    lastScan: live.lastScan,
  });
}

async function routerTick() {
  if (router) {
    try {
      live.router = await router.poll();
      trackRouterDay(live.router);
      live.home = { source: 'hilink', downRate: live.router.downRate, upRate: live.router.upRate };
    } catch {
      live.router = null;
      live.home = null;
    }
    return;
  }
  live.router = null;
  if (live.routerState !== 'unsupported' || !live.gateway) {
    live.home = null;
    return;
  }
  await upnpTick();
}

/** Whole-home traffic for any router with UPnP: rates now, plus daily totals while running. */
async function upnpTick() {
  if (!upnp) {
    if (Date.now() - upnpTriedAt < 5 * 60 * 1000) return; // look again every 5 minutes
    upnpTriedAt = Date.now();
    const g = new UpnpGateway(live.gateway, live.localIp);
    if (!(await g.discover(UPNP_TEST_LOCATION || undefined))) {
      live.home = null;
      return;
    }
    upnp = g;
    upnpPrev = null;
  }
  try {
    const c = await upnp.counters();
    const now = Date.now();
    if (upnpPrev) {
      const dt = (now - upnpPrev.t) / 1000;
      const drx = counterDelta(upnpPrev.rx, c.rx);
      const dtx = counterDelta(upnpPrev.tx, c.tx);
      if (dt > 0 && drx < 2e9 && dtx < 2e9) {
        live.home = { source: 'upnp', downRate: drx / dt, upRate: dtx / dt };
        addRouterDay(drx, dtx);
      }
    }
    upnpPrev = { ...c, t: now };
  } catch {
    upnp = null; // router stopped answering: rediscover later
    live.home = null;
  }
}

function addRouterDay(down, up) {
  const k = dayKey();
  const d = store.data.routerDays[k] || (store.data.routerDays[k] = { down: 0, up: 0 });
  d.down = (d.down || 0) + down;
  d.up = (d.up || 0) + up;
  if (d.startDown !== undefined) {
    d.startDown -= down; // keep a Huawei-style entry consistent if the source switches
    d.startUp -= up;
  }
  store.save();
}

async function networksTick(forceScan = false) {
  if (forceScan || Date.now() - live.lastScan > 60000) {
    live.lastScan = Date.now();
    if (await triggerScan()) await new Promise((r) => setTimeout(r, 3500));
  }
  const res = await getNetworks(live.wifi ? live.wifi.bssid : '');
  live.networks = res.networks;
  live.networksError = res.error || null;
}

// Devices seen recently, by MAC. Phones doze and drop out of the ARP table for a
// while, so a device stays listed (marked offline) for 10 minutes after last seen.
const knownDevices = new Map();
const DEVICE_TTL = 10 * 60 * 1000;

/**
 * Device discovery permission. The active sweep pings every address on the
 * network, which is fine at home but can break the rules on university, work or
 * public networks. So it only runs on networks the user has explicitly allowed,
 * only on private address ranges, and never when switched off in Settings.
 */
function networkKey() {
  if (!wifiReady) return null; // don't guess "wired" before the first WiFi reading arrives
  if (live.wifi && live.wifi.connected && live.wifi.ssid) return { key: `wifi:${live.wifi.ssid}`, label: live.wifi.ssid };
  if (live.gateway) return { key: `wired:${live.gateway}`, label: `Wired network (${live.gateway})` };
  return null;
}

function discoveryState() {
  const d = store.data.settings.discovery || { enabled: true, networks: {} };
  const net = networkKey();
  if (!net) return { state: 'unknown', key: null, label: '' };
  if (!d.enabled) return { state: 'off', ...net };
  if (!isPrivateIPv4(live.localIp)) return { state: 'public', ...net };
  const choice = d.networks && d.networks[net.key];
  return { state: choice === 'allow' ? 'active' : choice === 'deny' ? 'denied' : 'ask', ...net };
}

function sanitizeDiscovery(v) {
  const out = { enabled: !(v && v.enabled === false), networks: {} };
  if (v && v.networks && typeof v.networks === 'object') {
    for (const [k, c] of Object.entries(v.networks).slice(0, 200)) {
      if (k.length <= 120 && (c === 'allow' || c === 'deny')) out.networks[k] = c;
    }
  }
  return out;
}

let lastNetworkKey = null;
let devicesBusy = false;

async function devicesTick() {
  if (devicesBusy) return;
  devicesBusy = true;
  try {
    await refreshDevices();
  } finally {
    devicesBusy = false;
  }
}

async function refreshDevices() {
  const ds = discoveryState();
  if (ds.key !== lastNetworkKey) {
    knownDevices.clear(); // new network, new devices
    lastNetworkKey = ds.key;
  }
  if (process.env.WAVESIGHT_DEBUG) console.log(`[discovery] ${ds.label || '-'}: ${ds.state}${ds.state === 'active' ? ' (sweeping)' : ' (no packets sent)'}`);
  if (ds.state === 'active') {
    await sweepSubnet(live.localIp);
    await new Promise((r) => setTimeout(r, 2500)); // let ARP replies arrive
  }
  // Without permission we only read what Windows already knows (sends nothing).
  const now = Date.now();
  const found = await getDevices(live.localIp, live.gateway);
  for (const d of found) {
    const prev = knownDevices.get(d.mac);
    knownDevices.set(d.mac, { ...d, firstSeen: prev ? prev.firstSeen : now, lastSeen: now });
  }
  for (const [mac, d] of knownDevices) if (now - d.lastSeen > DEVICE_TTL) knownDevices.delete(mac);
  live.devices = [...knownDevices.values()]
    .map((d) => ({ ...d, online: d.lastSeen === now }))
    .sort((a, b) => Number(b.isRouter) - Number(a.isRouter) || ipNum(a.ip) - ipNum(b.ip));
}
const ipNum = (ip) => ip.split('.').reduce((a, b) => a * 256 + Number(b), 0);

/** Run `fn` every `ms`, never overlapping with itself. */
function loop(fn, ms) {
  const step = async () => {
    if (stopped) return;
    const t0 = Date.now();
    try {
      await fn();
    } catch (e) {
      console.error('[loop]', e);
    }
    setTimeout(step, Math.max(50, ms - (Date.now() - t0)));
  };
  step();
}

// ---------------------------------------------------------------- speed test
let speedAbort = null;

ipcMain.handle('speedtest:run', async (_e, profile) => {
  if (speedAbort) return { error: 'A test is already running' };
  speedAbort = new AbortController();
  try {
    const result = await runSpeedTest(profile, speedAbort.signal, (p) => send('speedtest:progress', p));
    store.data.speedHistory.push(result);
    if (store.data.speedHistory.length > 300) store.data.speedHistory.shift();
    store.save();
    return { result };
  } catch (e) {
    return { error: speedAbort.signal.aborted ? 'cancelled' : String(e.message || e) };
  } finally {
    speedAbort = null;
  }
});

ipcMain.handle('speedtest:cancel', () => {
  if (speedAbort) speedAbort.abort();
});

ipcMain.handle('speedtest:profiles', () =>
  Object.fromEntries(Object.entries(PROFILES).map(([k, v]) => [k, { label: v.label, bytes: v.down + v.up }]))
);

// ---------------------------------------------------------------- misc IPC
ipcMain.handle('state:get', () => ({
  settings: store.data.settings,
  speedHistory: store.data.speedHistory,
  usage: store.data.usage,
  routerDays: store.data.routerDays,
  tower: store.data.tower,
}));

const SETTING_KEYS = ['openCellIdKey', 'homeLat', 'homeLon', 'planGB', 'speedProfile', 'pingTarget', 'room', 'rooms', 'activeRoomId', 'deviceNames', 'tourDone'];
ipcMain.handle('settings:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return store.data.settings;
  for (const k of SETTING_KEYS) if (k in patch) store.data.settings[k] = patch[k];
  if ('discovery' in patch) {
    store.data.settings.discovery = sanitizeDiscovery(patch.discovery);
    setTimeout(devicesTick, 0); // apply the new permission right away
  }
  // settings hold user work (floor plans), so write them to disk straight away
  store.flush();
  return store.data.settings;
});

ipcMain.handle('wifi:rescan', async () => {
  await networksTick(true);
  return live.networks;
});

ipcMain.handle('tower:lookup', async () => {
  const r = live.router;
  const key = (store.data.settings.openCellIdKey || '').trim();
  if (!key) return { error: 'Add a free OpenCelliD API key in Settings first.' };
  if (!r || r.eci == null || !r.tac || !r.mcc) return { error: 'The router has not reported a cell ID yet.' };
  const qs = new URLSearchParams({
    key, mcc: r.mcc, mnc: String(Number(r.mnc)), lac: String(r.tac), cellid: String(r.eci), radio: 'LTE', format: 'json',
  });
  try {
    const res = await fetch(`https://opencellid.org/cell/get?${qs}`, { signal: AbortSignal.timeout(10000) });
    const j = await res.json();
    if (j.error || j.lat == null) return { error: j.error || 'Tower not found in OpenCelliD.' };
    store.data.tower = { eci: r.eci, lat: Number(j.lat), lon: Number(j.lon), range: Number(j.range) || null, samples: j.samples || null, ts: Date.now() };
    store.save();
    return { tower: store.data.tower };
  } catch (e) {
    return { error: 'Lookup failed: ' + (e.message || e) };
  }
});

const HEX = /^#[0-9a-f]{6}$/i;
ipcMain.on('theme:titlebar', (_e, c) => {
  if (!win || !c || !HEX.test(c.color) || !HEX.test(c.symbolColor)) return;
  win.setTitleBarOverlay({ color: c.color, symbolColor: c.symbolColor, height: 38 });
  win.setBackgroundColor(c.color);
});

const EXTERNAL_OK = [/^https:\/\/(www\.)?google\.com\/maps/, /^https:\/\/opencellid\.org\//, /^ms-settings:privacy-location$/];
ipcMain.handle('open:external', (_e, url) => {
  if (typeof url === 'string' && EXTERNAL_OK.some((re) => re.test(url))) shell.openExternal(url);
});

// ---------------------------------------------------------------- window
const MIN_W = 1100;
const MIN_H = 720;

/** Last window size/position, if it still fits on a connected screen. */
function savedBounds() {
  const b = store.data.window;
  if (!b || !Number.isFinite(b.width) || !Number.isFinite(b.height)) return null;
  const size = { width: Math.max(MIN_W, Math.round(b.width)), height: Math.max(MIN_H, Math.round(b.height)), maximized: !!b.maximized };
  if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) return size;
  // keep the position only if the title bar is reachable on some display
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x + size.width > a.x + 80 && b.x < a.x + a.width - 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 40);
  return onScreen ? { ...size, x: Math.round(b.x), y: Math.round(b.y) } : size;
}

let restoringBounds = true; // ignore the resize events our own restore causes

function rememberBounds() {
  if (!win || win.isDestroyed() || DEMO || restoringBounds) return;
  const prev = store.data.window || {};
  const b = win.getNormalBounds(); // the restored size, even while maximised or minimised
  // display scaling rounds sizes by a pixel or two; don't let that creep into the saved size
  const same = (k) => Number.isFinite(prev[k]) && Math.abs(prev[k] - b[k]) <= 3;
  const next = {
    x: same('x') ? prev.x : b.x,
    y: same('y') ? prev.y : b.y,
    width: same('width') ? prev.width : b.width,
    height: same('height') ? prev.height : b.height,
    maximized: win.isMinimized() ? !!prev.maximized : win.isMaximized(),
  };
  store.data.window = next;
  store.save();
}

function createWindow() {
  const saved = DEMO ? null : savedBounds();
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: MIN_W,
    minHeight: MIN_H,
    backgroundColor: '#1a1a2e',
    title: 'WaveSight',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#1a1a2e', symbolColor: '#b9b2a6', height: 38 },
    show: false,
    webPreferences: {
      preload: DEMO ? undefined : path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // apply the saved size with setBounds, the mirror of getNormalBounds (the constructor
  // measures slightly differently on Windows, which would grow the window every launch)
  if (saved) {
    const b = win.getBounds();
    win.setBounds({ width: saved.width, height: saved.height, x: saved.x ?? Math.round(b.x + (b.width - saved.width) / 2), y: saved.y ?? Math.round(b.y + (b.height - saved.height) / 2) });
  }
  win.once('ready-to-show', () => {
    if (saved && saved.maximized) win.maximize();
    win.show();
    setTimeout(() => (restoringBounds = false), 800);
  });
  let boundsTimer = null;
  const rememberSoon = () => {
    clearTimeout(boundsTimer);
    boundsTimer = setTimeout(rememberBounds, 400);
  };
  win.on('resize', rememberSoon);
  win.on('move', rememberSoon);
  win.on('maximize', rememberBounds);
  win.on('unmaximize', rememberBounds);
  win.on('close', () => {
    clearTimeout(boundsTimer);
    rememberBounds();
    store.flush();
  });
  // surface renderer warnings/errors in the terminal
  win.webContents.on('console-message', (e) => {
    if (e.level === 'warning' || e.level === 'error') console.log(`[renderer:${e.level}] ${e.message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer gone]', d.reason));
  // dev aid: WAVESIGHT_SNAPSHOT=<file.png> saves a screenshot of the window after startup
  if (process.env.WAVESIGHT_SNAPSHOT) {
    win.webContents.once('did-finish-load', () => {
      const page = process.env.WAVESIGHT_PAGE; // e.g. "vision"
      const theme = process.env.WAVESIGHT_THEME; // light | dark | system
      const js = [];
      if (page && /^[a-z]+$/.test(page)) js.push(`localStorage.setItem('ws.page', '${page}');`);
      if (theme && /^(light|dark|system)$/.test(theme)) js.push(`localStorage.setItem('ws.theme', '${theme}');`);
      const tone = process.env.WAVESIGHT_TONE; // warm | soft
      if (tone && /^(warm|soft)$/.test(tone)) js.push(`localStorage.setItem('ws.tone', '${tone}');`);
      // wait for React's first effects (which also write ws.page) before overriding
      try {
        for (const [k, v] of Object.entries(JSON.parse(process.env.WAVESIGHT_LS || '{}'))) js.push(`localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(String(v))});`);
      } catch {
        /* ignore bad JSON */
      }
      if (js.length) setTimeout(() => win.webContents.executeJavaScript(js.join('')).then(() => win.webContents.reload()), 1500);
      setTimeout(async () => {
        const img = await win.webContents.capturePage();
        require('fs').writeFileSync(process.env.WAVESIGHT_SNAPSHOT, img.toPNG());
        console.log('[snapshot] saved', process.env.WAVESIGHT_SNAPSHOT);
      }, Number(process.env.WAVESIGHT_SNAPSHOT_DELAY || 9000));
    });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!DEV_URL || !url.startsWith(DEV_URL)) e.preventDefault();
  });
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), DEMO ? { query: { shots: '1' } } : undefined);
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  store = new Store(app.getPath('userData'));
  createWindow();
  if (DEMO) return;
  await refreshGateway();
  loop(fastTick, 1000);
  loop(routerTick, 2000);
  loop(networksTick, 8000);
  loop(devicesTick, 20000);
  loop(refreshGateway, 20000);
});

app.on('window-all-closed', () => {
  stopped = true;
  if (store) store.flush();
  app.quit();
});
