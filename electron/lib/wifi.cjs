'use strict';
/**
 * WiFi readings. Primary source is the Native WiFi API helper (wlan.cjs), which
 * is language-independent. If it isn't available we fall back to parsing
 * `netsh wlan` output, which only works on English Windows.
 */
const { run } = require('./exec.cjs');
const wlan = require('./wlan.cjs');

const PHY = { 4: '802.11a', 5: '802.11b', 6: '802.11g', 7: '802.11n', 8: '802.11ac', 10: '802.11ax', 11: '802.11be' };
const AUTH = {
  1: 'Open', 2: 'Shared key', 3: 'WPA-Enterprise', 4: 'WPA-Personal', 6: 'WPA2-Enterprise',
  7: 'WPA2-Personal', 8: 'WPA3-Enterprise', 9: 'WPA3-Personal', 10: 'Enhanced Open', 11: 'WPA3-Enterprise',
};

/** Centre frequency (kHz) -> { band, channel }. */
function fromFrequency(khz) {
  const mhz = Math.round((khz || 0) / 1000);
  if (mhz >= 2400 && mhz < 2500) return { band: '2.4 GHz', channel: mhz === 2484 ? 14 : Math.round((mhz - 2407) / 5) };
  if (mhz >= 5150 && mhz < 5900) return { band: '5 GHz', channel: Math.round((mhz - 5000) / 5) };
  if (mhz >= 5925 && mhz < 7125) return { band: '6 GHz', channel: Math.round((mhz - 5950) / 5) };
  return { band: '', channel: null };
}

const pctFromRssi = (rssi) => Math.max(0, Math.min(100, 2 * (rssi + 100)));

async function nativeInterface() {
  const r = await wlan.request('iface');
  if (!r) return null;
  if (r.error) return r.error === 'location' || r.error === 'no-wifi' ? { error: r.error } : null;
  const connected = r.state === 1;
  const fq = fromFrequency(r.freqKhz);
  const rssi = typeof r.rssi === 'number' ? r.rssi : r.quality != null ? Math.round(r.quality / 2 - 100) : null;
  return {
    connected,
    name: 'Wi-Fi',
    description: r.description || '',
    ssid: connected ? r.ssid || '' : '',
    bssid: connected ? r.bssid || '' : '',
    band: fq.band || (r.channel ? bandFromChannel(r.channel) : ''),
    channel: r.channel ?? fq.channel,
    radio: PHY[r.phy] || '',
    auth: AUTH[r.auth] || '',
    rxRate: r.rxKbps ? Math.round(r.rxKbps / 1000) : null,
    txRate: r.txKbps ? Math.round(r.txKbps / 1000) : null,
    signalPct: rssi != null ? pctFromRssi(rssi) : r.quality ?? null,
    rssi: connected ? rssi : null,
  };
}

async function nativeNetworks(connectedBssid) {
  const r = await wlan.request('nets');
  if (!r) return null;
  if (r.error && r.error !== 'location') return null;
  const networks = (r.networks || []).map((n) => {
    const fq = fromFrequency(n.freqKhz);
    return {
      ssid: n.ssid || '',
      bssid: n.bssid,
      auth: AUTH[n.auth] || '',
      signalPct: pctFromRssi(n.rssi),
      rssi: n.rssi,
      radio: PHY[n.phy] || '',
      band: fq.band,
      channel: fq.channel,
      connected: !!connectedBssid && n.bssid === connectedBssid,
    };
  });
  return { networks, error: r.error || undefined };
}

const LOCATION_HINT = /location permission|location services|ms-settings:privacy-location/i;

/** Windows maps RSSI to "quality %" roughly linearly: pct = 2 * (dBm + 100). */
const pctToDbm = (pct) => Math.round(pct / 2 - 100);

function bandFromChannel(channel, bandText) {
  if (bandText) return bandText.replace(/\s+/g, ' ').trim();
  if (channel == null) return '';
  return channel <= 14 ? '2.4 GHz' : '5 GHz';
}

function toNum(v) {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Parse `netsh wlan show interfaces` (one block per adapter). */
function parseInterfaces(text) {
  const blocks = [];
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^\s*([^:]+?)\s*:\s?(.*)$/);
    if (!m) continue;
    const key = m[1].trim().toLowerCase();
    const val = m[2].trim();
    if (key === 'name') {
      cur = {};
      blocks.push(cur);
    }
    if (cur) cur[key] = val;
  }
  return blocks.map((b) => {
    const signalPct = toNum(b['signal']);
    const rssiRaw = toNum(b['rssi']);
    const channel = toNum(b['channel']);
    return {
      connected: (b['state'] || '').toLowerCase() === 'connected',
      name: b['name'] || '',
      description: b['description'] || '',
      ssid: b['ssid'] || '',
      bssid: (b['ap bssid'] || b['bssid'] || '').toLowerCase(),
      band: bandFromChannel(channel, b['band']),
      channel,
      radio: b['radio type'] || '',
      auth: b['authentication'] || '',
      rxRate: toNum(b['receive rate (mbps)']),
      txRate: toNum(b['transmit rate (mbps)']),
      signalPct,
      rssi: rssiRaw != null ? rssiRaw : signalPct != null ? pctToDbm(signalPct) : null,
    };
  });
}

async function getInterface() {
  const native = await nativeInterface();
  if (native) return native;
  const { out } = await run('netsh', ['wlan', 'show', 'interfaces']);
  if (LOCATION_HINT.test(out)) return { error: 'location' };
  if (/no wireless interface|wlan autoconfig service.*not running/i.test(out)) return { error: 'no-wifi' };
  const ifaces = parseInterfaces(out);
  if (!ifaces.length) return { error: 'no-wifi' };
  return ifaces.find((i) => i.connected) || ifaces[0];
}

/** Parse `netsh wlan show networks mode=bssid`. */
function parseNetworks(text, connectedBssid) {
  const list = [];
  let ssid = '';
  let auth = '';
  let bss = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^SSID \d+\s*:\s?(.*)$/))) {
      ssid = m[1].trim();
      auth = '';
      bss = null;
    } else if ((m = line.match(/^Authentication\s*:\s*(.*)$/))) {
      auth = m[1].trim();
    } else if ((m = line.match(/^BSSID \d+\s*:\s*(.*)$/))) {
      bss = { ssid, bssid: m[1].trim().toLowerCase(), auth, signalPct: 0, rssi: -100, radio: '', band: '', channel: null };
      list.push(bss);
    } else if (bss && (m = line.match(/^Signal\s*:\s*(\d+)%/))) {
      bss.signalPct = Number(m[1]);
      bss.rssi = pctToDbm(bss.signalPct);
    } else if (bss && (m = line.match(/^Radio type\s*:\s*(.*)$/))) {
      bss.radio = m[1].trim();
    } else if (bss && (m = line.match(/^Band\s*:\s*(.*)$/))) {
      bss.band = m[1].trim();
    } else if (bss && (m = line.match(/^Channel\s*:\s*(\d+)/))) {
      bss.channel = Number(m[1]);
    }
  }
  for (const b of list) {
    b.band = bandFromChannel(b.channel, b.band);
    b.connected = !!connectedBssid && b.bssid === connectedBssid;
  }
  return list;
}

async function getNetworks(connectedBssid) {
  const native = await nativeNetworks(connectedBssid);
  if (native) return native;
  const { out } = await run('netsh', ['wlan', 'show', 'networks', 'mode=bssid']);
  if (LOCATION_HINT.test(out)) return { error: 'location', networks: [] };
  return { networks: parseNetworks(out, connectedBssid) };
}

/**
 * Ask Windows to do a fresh WiFi scan (netsh only shows the cached list).
 * Uses the native wlanapi WlanScan through a tiny inline C# helper.
 */
const SCAN_PS = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public static class WaveSightScan {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr r);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);
  public static int Scan() {
    uint nv; IntPtr h;
    int e = WlanOpenHandle(2, IntPtr.Zero, out nv, out h);
    if (e != 0) return -e;
    IntPtr list;
    e = WlanEnumInterfaces(h, IntPtr.Zero, out list);
    if (e != 0) { WlanCloseHandle(h, IntPtr.Zero); return -e; }
    int n = Marshal.ReadInt32(list); int ok = 0;
    for (int i = 0; i < n; i++) {
      IntPtr p = new IntPtr(list.ToInt64() + 8 + i * 532);
      Guid g = (Guid)Marshal.PtrToStructure(p, typeof(Guid));
      if (WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) ok++;
    }
    WlanFreeMemory(list); WlanCloseHandle(h, IntPtr.Zero);
    return ok;
  }
}
"@
[WaveSightScan]::Scan()
`;

async function triggerScan() {
  const native = await wlan.request('scan');
  if (native && typeof native.scanned === 'number') return native.scanned > 0;
  const { out } = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', SCAN_PS], 15000);
  const n = parseInt(out.trim(), 10);
  return Number.isFinite(n) && n > 0;
}

module.exports = { getInterface, getNetworks, triggerScan, parseInterfaces, parseNetworks, pctToDbm };
