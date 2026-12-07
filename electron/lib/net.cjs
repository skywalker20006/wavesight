'use strict';
const dgram = require('dgram');
const { run } = require('./exec.cjs');

/**
 * Wake up the ARP table: send one tiny UDP packet to every address in the
 * local /24. Windows must ARP-resolve each address first, and devices answer
 * ARP even when they ignore pings (most phones do), so afterwards `arp -a`
 * lists every device on the network. Stays on the LAN - no internet data.
 */
function sweepSubnet(localIp) {
  return new Promise((resolve) => {
    // never sweep public address space, only home-style private ranges
    if (!isPrivateIPv4(localIp)) return resolve(0);
    const prefix = localIp.split('.').slice(0, 3).join('.');
    const sock = dgram.createSocket('udp4');
    sock.on('error', () => {});
    let pending = 0;
    const payload = Buffer.from([0]);
    for (let i = 1; i < 255; i++) {
      const ip = `${prefix}.${i}`;
      if (ip === localIp) continue;
      pending++;
      sock.send(payload, 9, ip, () => {
        if (--pending === 0) {
          sock.close();
          resolve(254);
        }
      });
    }
  });
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** RFC 1918 private ranges: 10/8, 172.16/12, 192.168/16. */
function isPrivateIPv4(ip) {
  if (!ip || !IPV4.test(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
const HOST = /^(?!-)[a-z0-9.-]{1,253}$/i; // no leading "-" (would be read as a ping option)

/** Default gateway + the local IP on that route, from `route print`. */
async function getGateway() {
  const { out } = await run('route', ['print', '-4', '0.0.0.0']);
  let best = null;
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+)/);
    if (m && (!best || Number(m[3]) < best.metric)) {
      best = { gateway: m[1], localIp: m[2], metric: Number(m[3]) };
    }
  }
  return best;
}

/** One ICMP ping. Returns round-trip ms, or null on timeout/loss. */
async function ping(host, timeoutMs = 1000) {
  if (!host || !(IPV4.test(host) || HOST.test(host))) return null;
  const { out } = await run('ping', ['-n', '1', '-w', String(timeoutMs), host], timeoutMs + 3000);
  if (/time<1ms/i.test(out)) return 0.5;
  const m = out.match(/time[=<]\s*(\d+(?:\.\d+)?)\s*ms/i) || out.match(/[=<](\d+)ms\s+TTL/i);
  return m ? Number(m[1]) : null;
}

/** Total bytes received/sent on all adapters (`netstat -e`). */
async function getCounters() {
  const { out } = await run('netstat', ['-e']);
  const m = out.match(/^Bytes\s+(\d+)\s+(\d+)/m);
  return m ? { rx: Number(m[1]), tx: Number(m[2]) } : null;
}

/** Devices the laptop has recently talked to on the local network (`arp -a`). */
async function getDevices(localIp, gateway) {
  const { out } = await run('arp', ['-a']);
  const devices = [];
  let inSection = !localIp;
  for (const line of out.split(/\r?\n/)) {
    const sec = line.match(/^Interface:\s+(\d+\.\d+\.\d+\.\d+)/i);
    if (sec) {
      inSection = !localIp || sec[1] === localIp;
      continue;
    }
    if (!inSection) continue;
    const m = line.match(/^\s*(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\s+(\w+)/i);
    if (!m) continue;
    const [, ip, macRaw, type] = m;
    const mac = macRaw.toLowerCase().replace(/-/g, ':');
    const first = parseInt(mac.slice(0, 2), 16);
    const lastOctet = Number(ip.split('.')[3]);
    if (type.toLowerCase() !== 'dynamic') continue;
    if (mac === 'ff:ff:ff:ff:ff:ff' || first & 1 || lastOctet === 255) continue; // broadcast / multicast
    const existing = devices.find((d) => d.mac === mac);
    if (existing) {
      existing.ips.push(ip); // same device holding two addresses
      continue;
    }
    devices.push({
      ip,
      ips: [ip],
      mac,
      isRouter: ip === gateway,
      randomMac: !!(first & 2), // locally administered => usually a phone with MAC privacy
    });
  }
  return devices;
}

module.exports = { getGateway, ping, getCounters, getDevices, sweepSubnet, isPrivateIPv4 };
