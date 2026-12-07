'use strict';
// Dev mode: start the Vite dev server, then launch Electron pointed at it.
const { spawn } = require('child_process');
const electronPath = require('electron');

(async () => {
  const { createServer } = await import('vite');
  const server = await createServer();
  await server.listen();
  const url = server.resolvedUrls.local[0];
  console.log(`[dev] renderer at ${url}`);
  const env = { ...process.env, VITE_DEV_SERVER_URL: url };
  delete env.ELECTRON_RUN_AS_NODE; // set when launched from some Electron-based terminals
  const child = spawn(electronPath, ['.'], { stdio: 'inherit', env });
  child.on('close', (code) => {
    server.close();
    process.exit(code ?? 0);
  });
})();
