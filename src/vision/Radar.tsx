import { useEffect, useRef, useState } from 'react';
import { fmtDistance } from '../lib/format';
import { wifiDistance } from '../lib/signal';
import { useResolvedTheme, themeRgb } from '../theme';
import type { Device, WifiInfo, WifiNetwork } from '../types';

interface Blip {
  key: string;
  net: WifiNetwork;
  angle: number;
  r: number; // current (animated) radius 0..1
  target: number;
  x: number;
  y: number;
}

const SWEEP_MS = 5000;
const COLOR_KEYS = ['text', 'muted', 'dim', 'line', 'line-2', 'surface', 'accent', 'good', 'bad', 'c2', 'c4', 'c5'];

function hashAngle(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (((h >>> 0) % 3600) / 3600) * Math.PI * 2;
}

/** RSSI -> radius on the radar (0 = centre, 1 = edge). */
const radiusFor = (rssi: number) => Math.max(0.1, Math.min(1, (-rssi - 30) / 65));

const RINGS = [-45, -60, -75, -90];

function overlaps(a: WifiNetwork, own: WifiInfo | null) {
  if (!own || a.connected || a.channel == null || own.channel == null) return false;
  if (a.band !== own.band) return false;
  return a.band.startsWith('2') ? Math.abs(a.channel - own.channel) < 5 : a.channel === own.channel;
}

export function Radar({ networks, wifi, devices, motion }: { networks: WifiNetwork[]; wifi: WifiInfo | null; devices: Device[]; motion: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blips = useRef(new Map<string, Blip>());
  const propsRef = useRef({ wifi, devices, motion });
  const hoverRef = useRef<string | null>(null);
  const ripples = useRef<number[]>([]);
  const theme = useResolvedTheme();
  const colors = useRef(themeRgb(...COLOR_KEYS));
  const [hover, setHover] = useState<{ net: WifiNetwork; x: number; y: number } | null>(null);

  propsRef.current = { wifi, devices, motion };

  useEffect(() => {
    colors.current = themeRgb(...COLOR_KEYS);
  }, [theme]);

  // sync network list -> blip targets
  useEffect(() => {
    const seen = new Set<string>();
    for (const n of networks) {
      const key = n.bssid;
      seen.add(key);
      const target = radiusFor(n.rssi);
      const b = blips.current.get(key);
      if (b) {
        b.net = n;
        b.target = target;
      } else {
        blips.current.set(key, { key, net: n, angle: hashAngle(key), r: 1.08, target, x: 0, y: 0 });
      }
    }
    for (const k of [...blips.current.keys()]) if (!seen.has(k)) blips.current.delete(k);
  }, [networks]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let W = 0;
    let H = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const ro = new ResizeObserver(() => {
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    });
    ro.observe(wrap);
    let lastMotionRipple = 0;
    const FONT = '"Schibsted Grotesk Variable", "Segoe UI", sans-serif';

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (!W || !H) return;
      const c = colors.current;
      const rgba = (k: string, a: number) => `rgba(${c[k]},${a})`;
      const { wifi: own, devices: devs, motion: mot } = propsRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H / 2;
      const R = Math.min(W, H) / 2 - 30;
      const sweep = ((now % SWEEP_MS) / SWEEP_MS) * Math.PI * 2 - Math.PI / 2;

      // rings + labels
      ctx.font = `11px ${FONT}`;
      ctx.lineWidth = 1;
      for (const dbm of RINGS) {
        const rr = radiusFor(dbm) * R;
        ctx.strokeStyle = rgba('line-2', 0.9);
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = rgba('dim', 1);
        ctx.fillText(`${dbm} dBm · ~${fmtDistance(wifiDistance(dbm, '2.4'))}`, cx + 6, cy - rr + 13);
      }
      ctx.strokeStyle = rgba('line-2', 1);
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba('line', 1);
      ctx.beginPath();
      ctx.moveTo(cx - R, cy);
      ctx.lineTo(cx + R, cy);
      ctx.moveTo(cx, cy - R);
      ctx.lineTo(cx, cy + R);
      ctx.stroke();
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const len = i % 6 === 0 ? 6 : 3;
        ctx.strokeStyle = rgba('line-2', 1);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len));
        ctx.stroke();
      }

      // sweep: a soft trailing wedge plus a fine leading line
      const cone = ctx.createConicGradient(sweep - 0.9, cx, cy);
      cone.addColorStop(0, rgba('accent', 0));
      cone.addColorStop(0.9 / (Math.PI * 2), rgba('accent', 0.14));
      cone.addColorStop(0.9 / (Math.PI * 2) + 0.0001, rgba('accent', 0));
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, sweep - 0.9, sweep);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = rgba('accent', 0.7);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
      ctx.stroke();

      // blips
      let ownBlip: Blip | null = null;
      for (const b of blips.current.values()) {
        b.r += (b.target - b.r) * 0.06;
        b.x = cx + Math.cos(b.angle) * b.r * R;
        b.y = cy + Math.sin(b.angle) * b.r * R;
        if (b.net.connected) ownBlip = b;
        let delta = (sweep - b.angle) % (Math.PI * 2);
        if (delta < 0) delta += Math.PI * 2;
        const lit = 0.55 + 0.45 * Math.exp(-delta * 0.9);
        const conflict = overlaps(b.net, own);
        const key = b.net.connected ? 'good' : conflict ? 'bad' : b.net.band.startsWith('5') ? 'c5' : 'c2';
        const size = b.net.connected ? 6 : 4;
        ctx.fillStyle = rgba(key, 0.14 * lit);
        ctx.beginPath();
        ctx.arc(b.x, b.y, size * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgba(key, lit);
        ctx.beginPath();
        ctx.arc(b.x, b.y, size, 0, Math.PI * 2);
        ctx.fill();
        if (hoverRef.current === b.key) {
          ctx.strokeStyle = rgba('text', 0.8);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(b.x, b.y, size + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = rgba('text', 0.6 + 0.4 * lit);
        ctx.font = `${b.net.connected ? 650 : 550} 12px ${FONT}`;
        ctx.fillText(b.net.ssid || '(hidden)', b.x + size + 7, b.y + 1);
        ctx.fillStyle = rgba('muted', 1);
        ctx.font = `11px ${FONT}`;
        ctx.fillText(`${b.net.rssi} dBm · ch ${b.net.channel ?? '?'}`, b.x + size + 7, b.y + 15);
      }

      // devices orbit the router they are connected to
      if (ownBlip) {
        const clients = devs.filter((d) => !d.isRouter && d.online);
        clients.forEach((d, i) => {
          const a = now / 3200 + (i / Math.max(1, clients.length)) * Math.PI * 2;
          ctx.fillStyle = d.randomMac ? rgba('c4', 1) : rgba('muted', 1);
          ctx.beginPath();
          ctx.arc(ownBlip!.x + Math.cos(a) * 20, ownBlip!.y + Math.sin(a) * 20, 2.4, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.strokeStyle = rgba('good', 0.3);
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.arc(ownBlip.x, ownBlip.y, 20, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = rgba('good', 0.45);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ownBlip.x, ownBlip.y);
        ctx.stroke();

        // motion ripples
        if (mot && now - lastMotionRipple > 900) {
          ripples.current.push(now);
          lastMotionRipple = now;
        }
        ripples.current = ripples.current.filter((t0) => now - t0 < 1800);
        for (const t0 of ripples.current) {
          const p = (now - t0) / 1800;
          ctx.strokeStyle = rgba('c4', 0.6 * (1 - p));
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc((cx + ownBlip.x) / 2, (cy + ownBlip.y) / 2, 8 + p * 60, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // you (centre)
      ctx.fillStyle = rgba('surface', 1);
      ctx.strokeStyle = rgba('text', 1);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = rgba('muted', 1);
      ctx.font = `650 10.5px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('YOU', cx, cy + 21);
      ctx.textAlign = 'start';
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  const onMove = (e: React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best: Blip | null = null;
    let bd = 16;
    for (const b of blips.current.values()) {
      const d = Math.hypot(b.x - mx, b.y - my);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    hoverRef.current = best?.key ?? null;
    setHover(best ? { net: best.net, x: best.x, y: best.y } : null);
  };

  return (
    <div
      className="radar"
      ref={wrapRef}
      onMouseMove={onMove}
      onMouseLeave={() => {
        hoverRef.current = null;
        setHover(null);
      }}
    >
      <canvas ref={canvasRef} />
      {hover && (
        <div className="radar-tip" style={{ left: hover.x + 16, top: hover.y - 10 }}>
          <b>{hover.net.ssid || '(hidden network)'}</b>
          <span>{hover.net.bssid}</span>
          <span>
            {hover.net.rssi} dBm · {hover.net.signalPct}% · {hover.net.band} ch {hover.net.channel ?? '?'}
          </span>
          <span>
            {hover.net.radio} · {hover.net.auth}
          </span>
          <span>About {fmtDistance(wifiDistance(hover.net.rssi, hover.net.band))} away (estimate)</span>
          {overlaps(hover.net, wifi) && <span className="bad">Overlaps your channel</span>}
        </div>
      )}
    </div>
  );
}
