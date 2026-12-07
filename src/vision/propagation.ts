import type { Material, Room, Wall } from '../types';

/**
 * Indoor WiFi propagation model.
 *   RSSI = TxPower - PL0 - 10·n·log10(d) - Σ wall losses (+ calibration offset)
 * PL0 is free-space loss at 1 m; walls are counted by line-of-sight intersection.
 * This is the same idea commercial WiFi planners use (minus reflections).
 */

export const MATERIALS: Record<Material, { label: string; loss24: number; loss5: number; color: string }> = {
  drywall: { label: 'Board / drywall', loss24: 3, loss5: 4, color: '#d9d2c5' },
  wood: { label: 'Wood / door', loss24: 4, loss5: 6, color: '#a87a52' },
  glass: { label: 'Glass / window', loss24: 2, loss5: 6, color: '#8fb8cc' },
  brick: { label: 'Brick', loss24: 8, loss5: 12, color: '#b0654a' },
  concrete: { label: 'Concrete', loss24: 12, loss5: 18, color: '#8e8a84' },
  metal: { label: 'Metal', loss24: 25, loss5: 32, color: '#5b6470' },
};

export type Band = '2.4' | '5';

const TX_POWER = 20; // dBm EIRP, typical home router
const EXPONENT = 2.3; // walls are modelled explicitly, so keep this near free-space
const PL0: Record<Band, number> = { '2.4': 40.05, '5': 46.4 };

export interface HeatMap {
  cols: number;
  rows: number;
  res: number; // metres per cell
  width: number;
  height: number;
  values: Float32Array; // dBm, row-major, row r = y
  offset: number; // calibration offset applied (dB)
}

function segmentsCross(ax: number, ay: number, bx: number, by: number, w: Wall): boolean {
  const cx = w.x1, cy = w.y1, dx = w.x2, dy = w.y2;
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (d === 0) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t > 0 && t < 1 && u >= 0 && u <= 1;
}

export function predictAt(room: Room, band: Band, x: number, y: number, rx = room.router.x, ry = room.router.y): number {
  const dist = Math.max(0.3, Math.hypot(x - rx, y - ry));
  let loss = PL0[band] + 10 * EXPONENT * Math.log10(dist);
  for (const w of room.walls) {
    if (segmentsCross(rx, ry, x, y, w)) loss += band === '5' ? MATERIALS[w.material].loss5 : MATERIALS[w.material].loss24;
  }
  return TX_POWER - loss;
}

export function simulate(room: Room, band: Band, opts: { measured?: number | null; cells?: number; router?: { x: number; y: number } } = {}): HeatMap {
  const target = opts.cells ?? 150;
  const res = Math.max(room.width, room.height) / target;
  const cols = Math.max(2, Math.ceil(room.width / res));
  const rows = Math.max(2, Math.ceil(room.height / res));
  const rx = opts.router?.x ?? room.router.x;
  const ry = opts.router?.y ?? room.router.y;

  let offset = 0;
  if (opts.measured != null) {
    const predicted = predictAt(room, band, room.laptop.x, room.laptop.y, rx, ry);
    offset = Math.max(-20, Math.min(20, opts.measured - predicted));
  }

  const values = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * res;
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * res;
      values[r * cols + c] = predictAt(room, band, x, y, rx, ry) + offset;
    }
  }
  return { cols, rows, res, width: room.width, height: room.height, values, offset };
}

export function sampleHeat(map: HeatMap, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x > map.width || y > map.height) return null;
  const c = Math.min(map.cols - 1, Math.floor(x / map.res));
  const r = Math.min(map.rows - 1, Math.floor(y / map.res));
  return map.values[r * map.cols + c];
}

/** Share of the floor that gets at least `threshold` dBm (default: good for video calls). */
export function coverage(map: HeatMap, threshold = -67): number {
  let ok = 0;
  for (const v of map.values) if (v >= threshold) ok++;
  return ok / map.values.length;
}

/** Brute-force search for the router position with the best coverage. */
export function bestRouterSpot(room: Room, band: Band, step = 0.5): { x: number; y: number; coverage: number } {
  let best = { x: room.router.x, y: room.router.y, coverage: -1 };
  for (let y = step / 2; y < room.height; y += step) {
    for (let x = step / 2; x < room.width; x += step) {
      const m = simulate(room, band, { cells: 36, router: { x, y } });
      const cov = coverage(m) + avgStrength(m) * 0.0005; // tie-break on average strength
      if (cov > best.coverage) best = { x, y, coverage: cov };
    }
  }
  return { ...best, coverage: Math.min(1, best.coverage) };
}

function avgStrength(m: HeatMap) {
  let s = 0;
  for (const v of m.values) s += v;
  return s / m.values.length + 100;
}

// ------------------------------------------------------------------ colours
const STOPS: [number, [number, number, number]][] = [
  [-35, [63, 158, 103]],
  [-55, [141, 182, 84]],
  [-65, [227, 192, 77]],
  [-72, [224, 138, 60]],
  [-80, [200, 69, 58]],
  [-90, [107, 39, 55]],
];

export function heatColor(dbm: number): [number, number, number] {
  if (dbm >= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) {
    const [v1, c1] = STOPS[i];
    const [v0, c0] = STOPS[i - 1];
    if (dbm >= v1) {
      const t = (dbm - v1) / (v0 - v1);
      return [c1[0] + (c0[0] - c1[0]) * t, c1[1] + (c0[1] - c1[1]) * t, c1[2] + (c0[2] - c1[2]) * t];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export const LEGEND = [
  { dbm: -45, label: 'Excellent' },
  { dbm: -58, label: 'Good' },
  { dbm: -66, label: 'Fair' },
  { dbm: -73, label: 'Weak' },
  { dbm: -82, label: 'Poor' },
];

/** RGBA pixels (alpha = normalised strength), row 0 = room y 0. */
export function heatPixels(map: HeatMap, alpha = 255): Uint8ClampedArray {
  const px = new Uint8ClampedArray(map.cols * map.rows * 4);
  for (let i = 0; i < map.values.length; i++) {
    const [r, g, b] = heatColor(map.values[i]);
    px[i * 4] = r;
    px[i * 4 + 1] = g;
    px[i * 4 + 2] = b;
    px[i * 4 + 3] = alpha === 255 ? Math.round(Math.max(0, Math.min(1, (map.values[i] + 95) / 65)) * 255) : alpha;
  }
  return px;
}

// ------------------------------------------------------------------ templates
let wallSeq = 0;
const W = (x1: number, y1: number, x2: number, y2: number, material: Material = 'brick'): Wall => ({
  id: `w${++wallSeq}-${Math.random().toString(36).slice(2, 7)}`,
  x1, y1, x2, y2, material,
});

function box(w: number, h: number, windows: [number, number, number, number][] = []): Wall[] {
  const walls = [W(0, 0, w, 0), W(w, 0, w, h), W(w, h, 0, h), W(0, h, 0, 0)];
  return [...walls, ...windows.map(([a, b, c, d]) => W(a, b, c, d, 'glass'))];
}

export const TEMPLATES: Record<string, () => Room> = {
  'Single room': () => ({
    name: 'Single room',
    width: 5,
    height: 4,
    walls: [W(0, 0, 1.5, 0), W(1.5, 0, 3.5, 0, 'glass'), W(3.5, 0, 5, 0), W(5, 0, 5, 4), W(5, 4, 1.2, 4), W(1.2, 4, 0.2, 4, 'wood'), W(0, 4, 0, 0)],
    router: { x: 0.8, y: 0.8 },
    laptop: { x: 3.6, y: 2.8 },
  }),
  Apartment: () => ({
    name: 'Apartment',
    width: 10,
    height: 7,
    walls: [
      W(0, 0, 2, 0), W(2, 0, 3.5, 0, 'glass'), W(3.5, 0, 10, 0), W(10, 0, 10, 7), W(10, 7, 6, 7), W(6, 7, 4.5, 7, 'glass'), W(4.5, 7, 0, 7), W(0, 7, 0, 0),
      // bedroom 1 (top-left)
      W(4, 0, 4, 2.4), W(4, 2.4, 4, 3.3, 'wood'), W(0, 3.5, 4, 3.5),
      // bedroom 2 (bottom-left)
      W(4, 4.6, 4, 7), W(4, 3.7, 4, 4.6, 'wood'),
      // bathroom (top-right)
      W(7.5, 0, 7.5, 1.5), W(7.5, 1.5, 7.5, 2.4, 'wood'), W(7.5, 2.5, 10, 2.5, 'concrete'),
      // kitchen counter (bottom-right)
      W(7.5, 4.5, 10, 4.5, 'drywall'), W(7.5, 4.5, 7.5, 5.4, 'drywall'),
    ],
    router: { x: 6, y: 5.2 },
    laptop: { x: 1.8, y: 1.6 },
  }),
  House: () => ({
    name: 'House',
    width: 14,
    height: 10,
    walls: [
      ...box(14, 10, [[1.5, 0, 3.5, 0], [10.5, 0, 12.5, 0], [1.5, 10, 3.5, 10], [10.5, 10, 12.5, 10], [14, 4, 14, 6]]),
      W(5, 0, 5, 4), W(5, 6, 5, 10), W(9, 0, 9, 4), W(9, 6, 9, 10),
      W(0, 4, 2, 4), W(3, 4, 5, 4), W(2, 4, 3, 4, 'wood'),
      W(0, 6, 2, 6), W(3, 6, 5, 6), W(2, 6, 3, 6, 'wood'),
      W(9, 4, 11, 4), W(12, 4, 14, 4), W(11, 4, 12, 4, 'wood'),
      W(9, 6, 11, 6), W(12, 6, 14, 6), W(11, 6, 12, 6, 'wood'),
    ],
    router: { x: 7, y: 1.5 },
    laptop: { x: 11.5, y: 8 },
  }),
  'Empty floor': () => ({
    name: 'Empty floor',
    width: 8,
    height: 6,
    walls: box(8, 6),
    router: { x: 4, y: 3 },
    laptop: { x: 6.5, y: 4.5 },
  }),
};

export const newWallId = () => `w${++wallSeq}-${Math.random().toString(36).slice(2, 7)}`;
