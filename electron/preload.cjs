'use strict';
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, cb) {
  const handler = (_e, data) => cb(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('wavesight', {
  onLive: (cb) => subscribe('live', cb),
  onSpeedProgress: (cb) => subscribe('speedtest:progress', cb),
  runSpeedTest: (profile) => ipcRenderer.invoke('speedtest:run', profile),
  cancelSpeedTest: () => ipcRenderer.invoke('speedtest:cancel'),
  speedProfiles: () => ipcRenderer.invoke('speedtest:profiles'),
  getState: () => ipcRenderer.invoke('state:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  rescan: () => ipcRenderer.invoke('wifi:rescan'),
  lookupTower: () => ipcRenderer.invoke('tower:lookup'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  setTitleBar: (colors) => ipcRenderer.send('theme:titlebar', colors),
});
