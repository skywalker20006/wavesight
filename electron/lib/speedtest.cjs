'use strict';
/**
 * Speed test against Cloudflare's public speed endpoints (anycast: you are
 * served by the nearest Cloudflare data centre). Every phase has a byte budget
 * AND a time cap so a slow 4G link never burns more data than the user chose.
 */
const crypto = require('crypto');

const BASE = 'https://speed.cloudflare.com';
const MB = 1e6;

const PROFILES = {
  lite: { down: 10 * MB, up: 3 * MB, label: 'Lite' },
  standard: { down: 40 * MB, up: 10 * MB, label: 'Standard' },
  full: { down: 120 * MB, up: 30 * MB, label: 'Full' },
};

const DOWN_STREAMS = 4;
const UP_STREAMS = 3;
const DOWN_MAX_MS = 20000;
const UP_MAX_MS = 15000;

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

async function getMeta(signal) {
  try {
    const res = await fetch(`${BASE}/meta`, { signal });
    if (!res.ok) throw new Error();
    const j = await res.json();
    return {
      colo: j.colo || '',
      city: j.city || '',
      country: j.country || '',
      isp: j.asOrganization || '',
    };
  } catch {
    return { colo: '', city: '', country: '', isp: '' };
  }
}

async function measureLatency(signal, n = 12) {
  const times = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    try {
      const res = await fetch(`${BASE}/__down?bytes=0`, { signal, cache: 'no-store' });
      await res.arrayBuffer();
      times.push(performance.now() - t0);
    } catch (e) {
      if (signal.aborted) throw e;
    }
  }
  const warm = times.slice(1); // first request includes the TLS handshake
  if (!warm.length) return { ping: null, jitter: null };
  let jit = 0;
  for (let i = 1; i < warm.length; i++) jit += Math.abs(warm[i] - warm[i - 1]);
  return { ping: median(warm), jitter: warm.length > 1 ? jit / (warm.length - 1) : 0 };
}

function makeMeter(onProgress, phase, budget) {
  const t0 = performance.now();
  let bytes = 0;
  let windowBytes = 0;
  let windowStart = t0;
  let lastMbps = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    const dt = (now - windowStart) / 1000;
    if (dt > 0) lastMbps = (windowBytes * 8) / dt / MB;
    windowBytes = 0;
    windowStart = now;
    onProgress({ phase, mbps: lastMbps, bytes, progress: Math.min(1, bytes / budget) });
  }, 250);
  return {
    add(n) { bytes += n; windowBytes += n; },
    get bytes() { return bytes; },
    finish() {
      clearInterval(timer);
      const secs = (performance.now() - t0) / 1000;
      return { bytes, secs, mbps: secs > 0 ? (bytes * 8) / secs / MB : 0 };
    },
  };
}

async function measureDownload(budget, signal, onProgress) {
  const meter = makeMeter(onProgress, 'download', budget);
  const chunk = Math.max(250000, Math.floor(budget / 10));
  let remaining = budget;
  const phaseAbort = new AbortController();
  const stop = () => phaseAbort.abort();
  signal.addEventListener('abort', stop);
  const cap = setTimeout(stop, DOWN_MAX_MS);
  const worker = async () => {
    while (remaining > 0 && !phaseAbort.signal.aborted) {
      const size = Math.min(chunk, remaining);
      remaining -= size;
      try {
        const res = await fetch(`${BASE}/__down?bytes=${size}`, { signal: phaseAbort.signal, cache: 'no-store' });
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          meter.add(value.byteLength);
        }
      } catch {
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: DOWN_STREAMS }, worker));
  clearTimeout(cap);
  signal.removeEventListener('abort', stop);
  if (signal.aborted) throw new Error('cancelled');
  return meter.finish();
}

async function measureUpload(budget, signal, onProgress) {
  const meter = makeMeter(onProgress, 'upload', budget);
  const chunk = Math.max(200000, Math.min(2 * MB, Math.floor(budget / 8)));
  const payload = crypto.randomBytes(chunk);
  let remaining = budget;
  const phaseAbort = new AbortController();
  const stop = () => phaseAbort.abort();
  signal.addEventListener('abort', stop);
  const cap = setTimeout(stop, UP_MAX_MS);
  const worker = async () => {
    while (remaining > 0 && !phaseAbort.signal.aborted) {
      const size = Math.min(chunk, remaining);
      remaining -= size;
      try {
        const res = await fetch(`${BASE}/__up`, {
          method: 'POST',
          body: size === chunk ? payload : payload.subarray(0, size),
          headers: { 'Content-Type': 'application/octet-stream' },
          signal: phaseAbort.signal,
        });
        await res.arrayBuffer();
        meter.add(size);
      } catch {
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: UP_STREAMS }, worker));
  clearTimeout(cap);
  signal.removeEventListener('abort', stop);
  if (signal.aborted) throw new Error('cancelled');
  return meter.finish();
}

async function runSpeedTest(profileName, signal, onProgress) {
  const profile = PROFILES[profileName] || PROFILES.lite;
  onProgress({ phase: 'connecting', mbps: 0, bytes: 0, progress: 0 });
  const server = await getMeta(signal);
  onProgress({ phase: 'ping', mbps: 0, bytes: 0, progress: 0, server });
  const lat = await measureLatency(signal);
  const down = await measureDownload(profile.down, signal, onProgress);
  const up = await measureUpload(profile.up, signal, onProgress);
  return {
    ts: Date.now(),
    profile: profileName in PROFILES ? profileName : 'lite',
    ping: lat.ping,
    jitter: lat.jitter,
    down: down.mbps,
    up: up.mbps,
    usedBytes: down.bytes + up.bytes,
    server,
  };
}

module.exports = { runSpeedTest, PROFILES };
