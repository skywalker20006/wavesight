import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from './api';
import type { AppState, LiveSample, Settings } from './types';

export interface HistPoint {
  t: number;
  gw: number | null;
  net: number | null;
  rx: number;
  tx: number;
  rssi: number | null;
  rsrp: number | null;
  sinr: number | null;
  r4d: number | null;
  r4u: number | null;
}

const MAX_POINTS = 180; // 3 minutes at 1 Hz

interface LiveCtx {
  live: LiveSample | null;
  hist: HistPoint[];
  app: AppState | null;
  refreshApp: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => Promise<void>;
}

const Ctx = createContext<LiveCtx | null>(null);

export function LiveProvider({ children }: { children: ReactNode }) {
  const [live, setLive] = useState<LiveSample | null>(null);
  const [hist, setHist] = useState<HistPoint[]>([]);
  const [app, setApp] = useState<AppState | null>(null);
  const histRef = useRef<HistPoint[]>([]);

  const refreshApp = useCallback(async () => {
    setApp(await api.getState());
  }, []);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const settings = await api.setSettings(patch);
    setApp((a) => (a ? { ...a, settings } : a));
  }, []);

  useEffect(() => {
    refreshApp();
    return api.onLive((s) => {
      const p: HistPoint = {
        t: s.t,
        gw: s.gwPing,
        net: s.netPing,
        rx: s.rxBps,
        tx: s.txBps,
        rssi: s.wifi?.rssi ?? null,
        rsrp: s.router?.rsrp ?? null,
        sinr: s.router?.sinr ?? null,
        r4d: s.router ? s.router.downRate : null,
        r4u: s.router ? s.router.upRate : null,
      };
      const next = histRef.current.length >= MAX_POINTS ? histRef.current.slice(1) : histRef.current.slice();
      next.push(p);
      histRef.current = next;
      setHist(next);
      setLive(s);
    });
  }, [refreshApp]);

  return <Ctx.Provider value={{ live, hist, app, refreshApp, updateSettings }}>{children}</Ctx.Provider>;
}

export function useLive() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useLive outside LiveProvider');
  return c;
}
