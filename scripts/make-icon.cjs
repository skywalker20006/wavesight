'use strict';
// Renders build/icon.png (512x512) from the WaveSight logo using Electron itself.
// Run with: npx electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'build', 'icon.png');

const html = `<!doctype html><html><style>html,body{margin:0;overflow:hidden;background:transparent}</style><body>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2a45"/>
      <stop offset="1" stop-color="#1a1a2e"/>
    </linearGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="108" fill="url(#bg)"/>
  <g fill="none" stroke="#e2865f" stroke-linecap="round" stroke-width="38">
    <path d="M106 222 a212 212 0 0 1 300 0"/>
    <path d="M166 286 a127 127 0 0 1 180 0"/>
  </g>
  <circle cx="256" cy="362" r="32" fill="#f3eee6"/>
</svg></body></html>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  setTimeout(async () => {
    const img = await win.webContents.capturePage();
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, img.resize({ width: 512, height: 512 }).toPNG());
    console.log('wrote', OUT);
    app.quit();
  }, 600);
});
