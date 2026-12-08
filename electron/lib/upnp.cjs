'use strict';
/**
 * Whole-home traffic from any router that supports UPnP IGD (most home routers).
 * Reads the standard WANCommonInterfaceConfig counters: total bytes received / sent
 * since the router last restarted. Read-only, no password, and it only ever talks
 * to the default gateway (replies from any other device are ignored).
 */
const dgram = require('dgram');

const SSDP_ADDR = '239.255.255.250';
const SSDP_PORT = 1900;
const SEARCH_TARGETS = [
  'urn:schemas-upnp-org:service:WANCommonInterfaceConfig:1',
  'urn:schemas-upnp-org:device:InternetGatewayDevice:1',
  'urn:schemas-upnp-org:device:InternetGatewayDevice:2',
];
const MAX_XML = 256 * 1024;

/** Find the router's UPnP description URL via SSDP (unicast to the gateway, then multicast). */
function ssdpSearch(gateway, localIp, timeoutMs = 2500) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    let done = false;
    const finish = (loc) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        sock.close();
      } catch {
        /* closed */
      }
      resolve(loc);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    sock.on('error', () => finish(null));
    sock.on('message', (msg, rinfo) => {
      if (rinfo.address !== gateway) return; // only trust our own router
      const loc = /^location:\s*(\S+)/im.exec(msg.toString());
      if (loc) finish(loc[1]);
    });
    sock.bind(0, () => {
      try {
        if (localIp) sock.setMulticastInterface(localIp);
      } catch {
        /* default interface */
      }
      for (const st of SEARCH_TARGETS) {
        const m = Buffer.from(`M-SEARCH * HTTP/1.1\r\nHOST: ${SSDP_ADDR}:${SSDP_PORT}\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ${st}\r\n\r\n`);
        sock.send(m, SSDP_PORT, gateway, () => {}); // unicast: replies pass the firewall as a normal response
        sock.send(m, SSDP_PORT, SSDP_ADDR, () => {}); // multicast: what most routers listen for
      }
    });
  });
}

async function fetchText(url, init = {}, timeoutMs = 3000) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (text.length > MAX_XML) throw new Error('response too large');
  return { ok: res.ok, status: res.status, text };
}

/** From a device description, find the WANCommonInterfaceConfig control URL. */
function parseDescription(xml, locationUrl) {
  const base = (/<URLBase>\s*([^<\s]+)\s*<\/URLBase>/i.exec(xml) || [])[1] || locationUrl;
  const services = xml.match(/<service>[\s\S]*?<\/service>/gi) || [];
  for (const s of services) {
    const type = (/<serviceType>\s*([^<\s]+)\s*<\/serviceType>/i.exec(s) || [])[1] || '';
    if (!/:service:WANCommonInterfaceConfig:\d/i.test(type)) continue;
    const ctrl = (/<controlURL>\s*([^<\s]+)\s*<\/controlURL>/i.exec(s) || [])[1];
    if (!ctrl) continue;
    return { serviceType: type, controlUrl: new URL(ctrl, base).toString() };
  }
  return null;
}

function soapBody(serviceType, action) {
  return (
    '<?xml version="1.0"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">' +
    `<s:Body><u:${action} xmlns:u="${serviceType}"></u:${action}></s:Body></s:Envelope>`
  );
}

class UpnpGateway {
  constructor(gateway, localIp) {
    this.gateway = gateway;
    this.localIp = localIp;
    this.service = null; // { serviceType, controlUrl }
  }

  /** Locate the counters service. Resolves true if this router supports it. */
  async discover(locationOverride) {
    const location = locationOverride || (await ssdpSearch(this.gateway, this.localIp));
    if (!location) return false;
    let url;
    try {
      url = new URL(location);
    } catch {
      return false;
    }
    if (!locationOverride && url.hostname !== this.gateway) return false; // never follow links to other hosts
    try {
      const { ok, text } = await fetchText(url.toString());
      if (!ok) return false;
      const svc = parseDescription(text, url.toString());
      if (!svc) return false;
      if (!locationOverride && new URL(svc.controlUrl).hostname !== this.gateway) return false;
      this.service = svc;
      return true;
    } catch {
      return false;
    }
  }

  async action(name, field) {
    const { serviceType, controlUrl } = this.service;
    const { ok, text } = await fetchText(controlUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPAction: `"${serviceType}#${name}"` },
      body: soapBody(serviceType, name),
    });
    const m = new RegExp(`<${field}>\\s*(\\d+)\\s*</${field}>`, 'i').exec(text);
    if (!ok || !m) throw new Error(`${name} failed`);
    return Number(m[1]);
  }

  /** Total bytes the router has received/sent on its internet side since it started. */
  async counters() {
    if (!this.service) return null;
    const [rx, tx] = await Promise.all([
      this.action('GetTotalBytesReceived', 'NewTotalBytesReceived'),
      this.action('GetTotalBytesSent', 'NewTotalBytesSent'),
    ]);
    return { rx, tx };
  }
}

/**
 * Turn two counter readings into a byte delta. UPnP counters are often 32-bit
 * (they wrap at 4 GiB) and reset to zero when the router restarts.
 */
function counterDelta(prev, cur) {
  if (cur >= prev) return cur - prev;
  if (prev > 2 ** 31) return cur + 2 ** 32 - prev; // 32-bit wrap
  return cur; // router restarted: count from zero
}

module.exports = { UpnpGateway, parseDescription, counterDelta, ssdpSearch };
