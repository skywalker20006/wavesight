'use strict';
const { execFile } = require('child_process');

/**
 * Run a Windows command and always resolve with its stdout.
 * Many tools we use (ping, netsh) exit non-zero on "soft" failures but still
 * print useful output, so we never reject.
 */
function run(cmd, args = [], timeout = 6000) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({ ok: !err, out: String(stdout || ''), err: String(stderr || '') });
      }
    );
  });
}

module.exports = { run };
