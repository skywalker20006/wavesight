import type { HistPoint } from '../live';
import type { LiveSample } from '../types';

export type Level = 'good' | 'warn' | 'bad' | 'unknown';

export interface Grade {
  label: string;
  level: Level;
  score: number; // 0..1, for bars and gauges
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function wifiGrade(rssi: number | null | undefined): Grade {
  if (rssi == null) return { label: 'No signal', level: 'unknown', score: 0 };
  const score = clamp01((rssi + 90) / 60);
  if (rssi >= -50) return { label: 'Excellent', level: 'good', score };
  if (rssi >= -60) return { label: 'Good', level: 'good', score };
  if (rssi >= -67) return { label: 'Fair', level: 'warn', score };
  if (rssi >= -75) return { label: 'Weak', level: 'warn', score };
  return { label: 'Poor', level: 'bad', score };
}

export function rsrpGrade(v: number | null | undefined): Grade {
  if (v == null) return { label: 'n/a', level: 'unknown', score: 0 };
  const score = clamp01((v + 125) / 55);
  if (v >= -80) return { label: 'Excellent', level: 'good', score };
  if (v >= -90) return { label: 'Good', level: 'good', score };
  if (v >= -100) return { label: 'Fair', level: 'warn', score };
  if (v >= -110) return { label: 'Weak', level: 'bad', score };
  return { label: 'Very weak', level: 'bad', score };
}

export function rsrqGrade(v: number | null | undefined): Grade {
  if (v == null) return { label: 'n/a', level: 'unknown', score: 0 };
  const score = clamp01((v + 25) / 22);
  if (v >= -10) return { label: 'Excellent', level: 'good', score };
  if (v >= -15) return { label: 'Good', level: 'good', score };
  if (v >= -20) return { label: 'Fair', level: 'warn', score };
  return { label: 'Poor', level: 'bad', score };
}

export function sinrGrade(v: number | null | undefined): Grade {
  if (v == null) return { label: 'n/a', level: 'unknown', score: 0 };
  const score = clamp01((v + 5) / 30);
  if (v >= 20) return { label: 'Excellent', level: 'good', score };
  if (v >= 13) return { label: 'Good', level: 'good', score };
  if (v >= 0) return { label: 'Fair', level: 'warn', score };
  return { label: 'Poor', level: 'bad', score };
}

/**
 * Rough distance from a WiFi signal using the log-distance path-loss model.
 * Assumes ~17 dBm transmit power and an indoor exponent of 3 (walls/furniture).
 */
export function wifiDistance(rssi: number, band: string): number {
  const pl0 = band.startsWith('5') ? 46.4 : band.startsWith('6') ? 48 : 40;
  const d = Math.pow(10, (17 - pl0 - rssi) / 30);
  return Math.max(0.5, d);
}

/**
 * Rough tower distance range from LTE RSRP (3GPP macro-cell model
 * PL = 128.1 + 37.6 log10(d km), reference-signal EIRP ~ 30 dBm).
 * Low end assumes ~12 dB of building loss, high end assumes none.
 */
export function towerRangeKm(rsrp: number): [number, number] {
  const pl = 30 - rsrp;
  const d = (loss: number) => Math.pow(10, (pl - loss - 128.1) / 37.6);
  return [d(12), d(0)];
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number) {
  const toR = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toR(lon2 - lon1)) * Math.cos(toR(lat2));
  const x = Math.cos(toR(lat1)) * Math.sin(toR(lat2)) - Math.sin(toR(lat1)) * Math.cos(toR(lat2)) * Math.cos(toR(lon2 - lon1));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const compass = (deg: number) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

// ------------------------------------------------------------ ping statistics
export interface PingStats {
  avg: number | null;
  loss: number; // 0..1
  jitter: number | null;
  count: number;
}

export function pingStats(values: (number | null)[]): PingStats {
  const ok = values.filter((v): v is number => v != null);
  if (!values.length) return { avg: null, loss: 0, jitter: null, count: 0 };
  let jit = 0;
  for (let i = 1; i < ok.length; i++) jit += Math.abs(ok[i] - ok[i - 1]);
  return {
    avg: ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null,
    loss: 1 - ok.length / values.length,
    jitter: ok.length > 1 ? jit / (ok.length - 1) : null,
    count: values.length,
  };
}

// ------------------------------------------------------------ bottleneck check
export interface LinkReport {
  level: Level;
  title: string;
  detail: string;
}

export interface Diagnosis {
  wifi: LinkReport;
  lte: LinkReport;
  headline: string;
  advice: string;
  gw: PingStats;
  net: PingStats;
}

const worst = (a: Level, b: Level): Level => {
  const order: Level[] = ['unknown', 'good', 'warn', 'bad'];
  return order.indexOf(a) > order.indexOf(b) ? a : b;
};

export function diagnose(live: LiveSample | null, hist: HistPoint[]): Diagnosis {
  const recent = hist.slice(-30);
  const gw = pingStats(recent.map((h) => h.gw));
  const net = pingStats(recent.map((h) => h.net));
  const rssi = live?.wifi?.rssi ?? null;
  const r = live?.router ?? null;

  // WiFi hop: laptop -> router
  let wifiLevel: Level = 'unknown';
  const wifiBits: string[] = [];
  if (gw.count >= 3) {
    wifiLevel = 'good';
    if (gw.loss > 0.05 || (gw.avg ?? 0) > 50) wifiLevel = 'bad';
    else if (gw.loss > 0.01 || (gw.avg ?? 0) > 15) wifiLevel = 'warn';
    wifiBits.push(`${gw.avg != null ? gw.avg.toFixed(gw.avg < 10 ? 1 : 0) : '-'} ms to router`);
    if (gw.loss > 0) wifiBits.push(`${Math.round(gw.loss * 100)}% loss`);
  }
  if (rssi != null) {
    const g = wifiGrade(rssi);
    wifiLevel = worst(wifiLevel, g.level === 'unknown' ? 'good' : g.level);
    wifiBits.unshift(`${rssi} dBm (${g.label.toLowerCase()})`);
  }

  // 4G hop: router -> tower -> internet
  let lteLevel: Level = 'unknown';
  const lteBits: string[] = [];
  if (net.count >= 3) {
    const extra = net.avg != null ? Math.max(0, net.avg - (gw.avg ?? 0)) : null;
    lteLevel = 'good';
    if (net.loss > 0.05 || (extra ?? 0) > 150) lteLevel = 'bad';
    else if (net.loss > 0.01 || (extra ?? 0) > 70 || (net.jitter ?? 0) > 30) lteLevel = 'warn';
    if (extra != null) lteBits.push(`+${Math.round(extra)} ms ${r ? 'over 4G' : 'to the internet'}`);
    if (net.loss > 0) lteBits.push(`${Math.round(net.loss * 100)}% loss`);
    if (net.jitter != null) lteBits.push(`jitter ${Math.round(net.jitter)} ms`);
  }
  if (r) {
    const rg = rsrpGrade(r.rsrp);
    const sg = sinrGrade(r.sinr);
    if (rg.level !== 'unknown') lteLevel = worst(lteLevel, rg.level);
    if (sg.level !== 'unknown') lteLevel = worst(lteLevel, sg.level);
    if (r.rsrp != null) lteBits.unshift(`RSRP ${Math.round(r.rsrp)} dBm (${rg.label.toLowerCase()})`);
  }

  let headline = 'Measuring your connection…';
  let advice = 'Give it a few seconds to collect samples.';
  const wBad = wifiLevel === 'bad' || wifiLevel === 'warn';
  const lBad = lteLevel === 'bad' || lteLevel === 'warn';
  if (wifiLevel !== 'unknown' && lteLevel !== 'unknown') {
    if (!wBad && !lBad) {
      headline = 'Both links look healthy';
      advice = r
        ? 'If things still feel slow, run a speed test. The tower may be congested at busy hours.'
        : 'If things still feel slow, run a speed test. Your provider’s network may be busy at peak hours.';
    } else if (!wBad && lBad) {
      headline = r ? 'WiFi is fine, the 4G link is the bottleneck' : 'WiFi is fine, your internet connection is the bottleneck';
      advice = r
        ? 'Moving closer to the router won’t help here. Try placing the router near a window facing the tower (see the 4G Tower page).'
        : 'The slowdown is between your router and the internet. Try restarting the router, and if it keeps happening, contact your internet provider.';
    } else if (wBad && !lBad) {
      headline = 'Your WiFi is the weak link';
      advice = 'Move closer to the router, or check WiFi Vision for a better router spot and the Channels page for interference.';
    } else {
      headline = r ? 'Both WiFi and 4G are struggling' : 'Both WiFi and your internet connection are struggling';
      advice = r
        ? 'Fix the WiFi first (move closer or reduce interference), then check the 4G signal on the Tower page.'
        : 'Fix the WiFi first (move closer or reduce interference), then run a speed test to check your internet connection.';
    }
  }

  return {
    wifi: { level: wifiLevel, title: 'WiFi link', detail: wifiBits.join(' · ') || 'Waiting for data' },
    lte: { level: lteLevel, title: r ? '4G link' : 'Internet link', detail: lteBits.join(' · ') || 'Waiting for data' },
    headline,
    advice,
    gw,
    net,
  };
}
