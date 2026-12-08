'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  settings: {
    openCellIdKey: '',
    homeLat: null,
    homeLon: null,
    planGB: 0,
    speedProfile: 'lite',
    pingTarget: '1.1.1.1',
    room: null, // legacy single room
    rooms: [], // saved floor plans
    activeRoomId: null,
    deviceNames: {}, // { mac: 'My phone' }
    tourDone: false,
    // device discovery: master switch + per-network permission ('allow' | 'deny')
    discovery: { enabled: true, networks: {} },
  },
  speedHistory: [],
  usage: {}, // laptop bytes per day: { 'YYYY-MM-DD': { rx, tx } }
  routerDays: {}, // household bytes per day, from the router totals
  tower: null,
  window: null, // last window bounds { x, y, width, height, maximized }
};

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'wavesight-data.json');
    this.data = structuredClone(DEFAULTS);
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = { ...this.data, ...raw, settings: { ...DEFAULTS.settings, ...(raw.settings || {}) } };
    } catch {
      /* first run */
    }
    this.timer = null;
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 1500);
  }

  flush() {
    clearTimeout(this.timer);
    try {
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.error('[store] save failed', e);
    }
  }
}

const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

module.exports = { Store, dayKey };
