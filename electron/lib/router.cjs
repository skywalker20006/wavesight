'use strict';
/**
 * Read-only client for Huawei "HiLink" routers (B310, B311, B315, B525, E5xxx...).
 * Many firmwares - including the user's B310s-925 - expose signal/traffic data
 * with just a session cookie, so no admin password is needed or handled here.
 */

const NETWORK_TYPES = {
  0: 'No service', 1: 'GSM', 2: 'GPRS', 3: 'EDGE', 4: 'WCDMA', 5: 'HSDPA', 6: 'HSUPA', 7: 'HSPA',
  8: 'TD-SCDMA', 9: 'HSPA+', 19: '4G LTE', 41: '3G', 44: 'HSPA+', 45: 'DC-HSPA+', 46: 'DC-HSPA+',
  101: '4G LTE', 1011: '4G LTE+',
};

function parseXml(text) {
  const err = text.match(/<error>\s*<code>(\d+)<\/code>/);
  if (err) return { __error: Number(err[1]) };
  const obj = {};
  const re = /<([A-Za-z_][\w]*)>([^<]*)<\/\1>/g;
  let m;
  while ((m = re.exec(text))) obj[m[1]] = m[2];
  return obj;
}

const num = (v) => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** "0041823-001" -> eNB 41823, sector 1.  Plain decimal ECI is also handled. */
function parseCellId(cellId) {
  if (!cellId) return { enb: null, sector: null, eci: null };
  const dash = cellId.match(/^(\d+)-(\d+)$/);
  if (dash) {
    const enb = Number(dash[1]);
    const sector = Number(dash[2]);
    return { enb, sector, eci: enb * 256 + sector };
  }
  const eci = /^\d+$/.test(cellId) ? Number(cellId) : /^[0-9a-f]+$/i.test(cellId) ? parseInt(cellId, 16) : null;
  if (eci == null) return { enb: null, sector: null, eci: null };
  return { enb: Math.floor(eci / 256), sector: eci % 256, eci };
}

class HiLinkRouter {
  constructor(host) {
    this.host = host;
    this.base = `http://${host}`;
    this.cookie = null;
    this.token = null;
    this.model = '';
  }

  async fetchText(path, timeoutMs = 2500) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (this.token) headers.__RequestVerificationToken = this.token;
    const res = await fetch(this.base + path, { headers, signal: AbortSignal.timeout(timeoutMs) });
    return res.text();
  }

  async newSession() {
    const t = await this.fetchText('/api/webserver/SesTokInfo');
    const ses = t.match(/<SesInfo>([^<]*)/);
    const tok = t.match(/<TokInfo>([^<]*)/);
    if (!ses) throw new Error('not-hilink');
    this.cookie = ses[1];
    this.token = tok ? tok[1] : null;
  }

  /** GET an API path, refreshing the session once if the router rejects it. */
  async get(path) {
    if (!this.cookie) await this.newSession();
    let data = parseXml(await this.fetchText(path));
    if (data.__error === 125002 || data.__error === 125003 || data.__error === 100003) {
      await this.newSession();
      data = parseXml(await this.fetchText(path));
    }
    return data;
  }

  /** True when the gateway looks like a HiLink router. */
  async detect() {
    try {
      await this.newSession();
      const info = await this.get('/api/device/basic_information');
      this.model = info.devicename || info.DeviceName || 'Huawei router';
      return true;
    } catch {
      return false;
    }
  }

  async poll() {
    const safe = (p) => this.get(p).catch(() => ({}));
    const [status, signal, traffic, plmn, month] = await Promise.all([
      safe('/api/monitoring/status'),
      safe('/api/device/signal'),
      safe('/api/monitoring/traffic-statistics'),
      safe('/api/net/current-plmn'),
      safe('/api/monitoring/month_statistics'),
    ]);
    const typeCode = num(status.CurrentNetworkTypeEx) ?? num(status.CurrentNetworkType);
    const cell = parseCellId(signal.cell_id);
    const plmnNum = plmn.Numeric || '';
    return {
      model: this.model,
      operator: plmn.FullName || plmn.ShortName || '',
      mcc: plmnNum.slice(0, 3),
      mnc: plmnNum.slice(3),
      networkType: NETWORK_TYPES[typeCode] || (typeCode != null ? `Type ${typeCode}` : ''),
      connected: status.ConnectionStatus === '901',
      signalIcon: num(status.SignalIcon) ?? 0,
      maxSignal: num(status.maxsignal) ?? 5,
      wifiUsers: num(status.CurrentWifiUser),
      rsrp: num(signal.rsrp),
      rsrq: num(signal.rsrq),
      rssi: num(signal.rssi),
      sinr: num(signal.sinr),
      pci: signal.pci || '',
      cellId: signal.cell_id || '',
      ...cell,
      tac: signal.tac || signal.lac || '',
      band: signal.band || '',
      downRate: num(traffic.CurrentDownloadRate) ?? 0,
      upRate: num(traffic.CurrentUploadRate) ?? 0,
      sessionDown: num(traffic.CurrentDownload) ?? 0,
      sessionUp: num(traffic.CurrentUpload) ?? 0,
      sessionTime: num(traffic.CurrentConnectTime) ?? 0,
      totalDown: num(traffic.TotalDownload) ?? 0,
      totalUp: num(traffic.TotalUpload) ?? 0,
      monthDown: num(month.CurrentMonthDownload),
      monthUp: num(month.CurrentMonthUpload),
      monthClear: month.MonthLastClearTime || '',
    };
  }
}

module.exports = { HiLinkRouter, parseXml, parseCellId };
