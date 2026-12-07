'use strict';
// Quick backend self-check without the UI:  npm run probe
const { getInterface, getNetworks } = require('../electron/lib/wifi.cjs');
const { getGateway, ping, getCounters, getDevices } = require('../electron/lib/net.cjs');
const { HiLinkRouter } = require('../electron/lib/router.cjs');

(async () => {
  const wifi = await getInterface();
  console.log('wifi', { ssid: wifi.ssid, band: wifi.band, channel: wifi.channel, rssi: wifi.rssi, signalPct: wifi.signalPct, rx: wifi.rxRate, error: wifi.error });
  const g = await getGateway();
  console.log('gateway', g && g.gateway);
  console.log('ping gw', await ping(g && g.gateway), 'ping 1.1.1.1', await ping('1.1.1.1'));
  console.log('counters', await getCounters());
  const nets = await getNetworks(wifi.bssid);
  console.log('networks', nets.error || nets.networks.map((n) => `${n.ssid || '(hidden)'} ch${n.channel} ${n.rssi}dBm${n.connected ? ' *' : ''}`));
  const devs = await getDevices(g && g.localIp, g && g.gateway);
  console.log('devices', devs.length, devs.map((d) => d.ip + (d.isRouter ? ' (router)' : '') + (d.randomMac ? ' (private MAC)' : '')));
  if (g) {
    const r = new HiLinkRouter(g.gateway);
    if (await r.detect()) {
      const p = await r.poll();
      console.log('router', { model: p.model, operator: p.operator, mcc: p.mcc, mnc: p.mnc, type: p.networkType, rsrp: p.rsrp, rsrq: p.rsrq, sinr: p.sinr, enb: p.enb, sector: p.sector, eci: p.eci, tac: p.tac, downRate: p.downRate, monthDown: p.monthDown });
    } else console.log('router: not a HiLink router');
  }
})();
