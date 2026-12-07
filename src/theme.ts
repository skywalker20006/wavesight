import { useEffect, useState, useSyncExternalStore } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type Resolved = 'light' | 'dark';

const KEY = 'ws.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {
    /* storage unavailable */
  }
  return 'system';
}

export type LightTone = 'warm' | 'soft';
const TONE_KEY = 'ws.tone';

function readTone(): LightTone {
  try {
    return localStorage.getItem(TONE_KEY) === 'soft' ? 'soft' : 'warm';
  } catch {
    return 'warm';
  }
}

let mode: ThemeMode = readMode();
let tone: LightTone = readTone();
let resolved: Resolved = resolve(mode);

function resolve(m: ThemeMode): Resolved {
  return m === 'system' ? (media.matches ? 'dark' : 'light') : m;
}

/** Match the native window buttons (Electron title bar) to the page. */
function syncTitleBar(tries = 0) {
  const css = getComputedStyle(document.documentElement);
  const color = css.getPropertyValue('--bg').trim();
  if (!color && tries < 20) {
    setTimeout(() => syncTitleBar(tries + 1), 50); // stylesheet not applied yet
    return;
  }
  window.wavesight?.setTitleBar?.({ color, symbolColor: css.getPropertyValue('--muted').trim() });
}

function apply() {
  resolved = resolve(mode);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.tone = tone;
  setTimeout(syncTitleBar, 0);
  listeners.forEach((l) => l());
}

media.addEventListener('change', () => mode === 'system' && apply());
apply();

export function setThemeMode(m: ThemeMode) {
  mode = m;
  try {
    localStorage.setItem(KEY, m);
  } catch {
    /* ignore */
  }
  apply();
}

export function setLightTone(t: LightTone) {
  tone = t;
  try {
    localStorage.setItem(TONE_KEY, t);
  } catch {
    /* ignore */
  }
  apply();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, () => mode);
}

export function useLightTone(): LightTone {
  return useSyncExternalStore(subscribe, () => tone);
}

export function useResolvedTheme(): Resolved {
  return useSyncExternalStore(subscribe, () => resolved);
}

/** Read theme colours (as "r,g,b" strings) for canvas / WebGL drawing. */
export function themeRgb(...names: string[]): Record<string, string> {
  const css = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const n of names) out[n] = hexToRgb(css.getPropertyValue(`--${n}`).trim());
  return out;
}

/** A theme colour as "#rrggbb" (for three.js materials). */
export function cssHex(name: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#888888';
}

export function hexToRgb(hex: string): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return '128,128,128';
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

/** Re-read theme colours whenever the theme changes. */
export function useThemeRgb(...names: string[]) {
  const t = useResolvedTheme();
  const [c, setC] = useState(() => themeRgb(...names));
  useEffect(() => setC(themeRgb(...names)), [t]); // eslint-disable-line react-hooks/exhaustive-deps
  return c;
}
