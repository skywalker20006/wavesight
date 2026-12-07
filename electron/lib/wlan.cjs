'use strict';
/**
 * Long-running PowerShell process hosting the Native WiFi API helper (wlan.ps1).
 * Compiling the C# part takes ~1 s, so it is started once and reused.
 * If it can't start (PowerShell blocked, etc.) callers fall back to netsh.
 */
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const SCRIPT = path.join(__dirname, 'wlan.ps1').replace('app.asar', 'app.asar.unpacked');
const REQUEST_TIMEOUT = 6000;
const RETRY_AFTER = 60000;

let proc = null;
let ready = null; // Promise<boolean>
let queue = []; // FIFO of { resolve, timer }
let failedAt = 0;

function stop() {
  if (proc) {
    try {
      proc.kill();
    } catch {
      /* already gone */
    }
  }
  proc = null;
  ready = null;
  for (const q of queue) {
    clearTimeout(q.timer);
    q.resolve(null);
  }
  queue = [];
}

function start() {
  if (ready) return ready;
  if (Date.now() - failedAt < RETRY_AFTER) return Promise.resolve(false);
  ready = new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      if (!ok) {
        failedAt = Date.now();
        stop();
      }
      resolve(ok);
    };
    try {
      proc = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch {
      done(false);
      return;
    }
    const startTimer = setTimeout(() => done(false), 20000);
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      if (!settled) {
        if (line.trim() === 'READY') {
          clearTimeout(startTimer);
          done(true);
        }
        return;
      }
      const q = queue.shift();
      if (!q) return;
      clearTimeout(q.timer);
      try {
        q.resolve(JSON.parse(line));
      } catch {
        q.resolve(null);
      }
    });
    proc.stderr.on('data', () => {});
    proc.on('error', () => done(false));
    proc.on('exit', () => {
      clearTimeout(startTimer);
      if (!settled) done(false);
      else {
        failedAt = Date.now();
        stop();
      }
    });
  });
  return ready;
}

/** Send one command; resolves with the parsed JSON reply, or null if unavailable. */
async function request(cmd) {
  if (!(await start()) || !proc) return null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      // a late reply would land on the wrong request, so restart the helper
      failedAt = 0;
      stop();
      resolve(null);
    }, REQUEST_TIMEOUT);
    queue.push({ resolve, timer });
    proc.stdin.write(cmd + '\n');
  });
}

process.on('exit', stop);

module.exports = { request, stop };
