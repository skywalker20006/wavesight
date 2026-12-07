import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Help } from '../components/Help';
import { DiscoveryNote } from '../components/Discovery';
import { api } from '../api';
import { Icon } from '../components/Icon';
import { Card, Meter, Pill } from '../components/ui';
import { useLive } from '../live';
import { fmtDistance, timeAgo } from '../lib/format';
import { wifiDistance, wifiGrade } from '../lib/signal';
import type { Device, Material, Room, SavedRoom, Settings } from '../types';
import { LEGEND, MATERIALS, TEMPLATES, bestRouterSpot, coverage, heatColor, predictAt, simulate, type Band } from '../vision/propagation';
import { Radar } from '../vision/Radar';
import { Room3D } from '../vision/Room3D';
import { RoomEditor, type Tool } from '../vision/RoomEditor';

type Tab = 'radar' | 'room';
type View = '3d' | '2d' | 'split';

function readLS<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    if (v && (allowed as readonly string[]).includes(v)) return v as T;
  } catch {
    /* ignore */
  }
  return fallback;
}
function writeLS(key: string, v: string) {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* ignore */
  }
}

export function Vision() {
  const [tab, setTab] = useState<Tab>(() => readLS('ws.vision.tab', ['radar', 'room'] as const, 'radar'));
  useEffect(() => writeLS('ws.vision.tab', tab), [tab]);

  // the guided tour switches tabs
  useEffect(() => {
    const onTab = (e: Event) => {
      const t = (e as CustomEvent).detail;
      if (t === 'radar' || t === 'room') setTab(t);
    };
    window.addEventListener('ws-vision-tab', onTab);
    return () => window.removeEventListener('ws-vision-tab', onTab);
  }, []);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>WiFi Vision <Help id="vision" /></h1>
          <p className="muted">Nearby networks on radar, and how your router’s signal fills your home.</p>
        </div>
        <div className="segmented tabs">
          <button className={tab === 'radar' ? 'on' : ''} onClick={() => setTab('radar')}>
            <Icon name="vision" size={16} /> Radar
          </button>
          <button className={tab === 'room' ? 'on' : ''} onClick={() => setTab('room')}>
            <Icon name="cube" size={16} /> Room simulation
          </button>
        </div>
      </header>
      {tab === 'radar' ? <RadarTab /> : <RoomTab />}
    </>
  );
}

// ------------------------------------------------------------------ radar tab
function useMotion() {
  const { hist } = useLive();
  return useMemo(() => {
    const vals = hist.map((h) => h.rssi).filter((v): v is number => v != null);
    if (vals.length < 20) return { motion: false, level: 0, ready: false };
    const sd = (a: number[]) => {
      const m = a.reduce((x, y) => x + y, 0) / a.length;
      return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length);
    };
    const short = sd(vals.slice(-6));
    const long = sd(vals.slice(-90, -6));
    const level = short / Math.max(0.9, long);
    return { motion: short >= 1.6 && level > 1.7, level: Math.min(1, level / 3), ready: true };
  }, [hist]);
}

function RadarTab() {
  const { live } = useLive();
  const motion = useMotion();
  const [scanning, setScanning] = useState(false);
  const nets = [...(live?.networks ?? [])].sort((a, b) => b.rssi - a.rssi);
  const own = live?.wifi ?? null;

  const rescan = async () => {
    setScanning(true);
    await api.rescan();
    setScanning(false);
  };

  return (
    <div className="grid">
      <Card className="span-8 radar-card" title="Radar" icon="vision" help="radar" tour="radar">
        <div className="radar-head">
          <div className="radar-legend">
            <span><i style={{ background: 'var(--good)' }} /> Your router</span>
            <span><i style={{ background: 'var(--c2)' }} /> 2.4 GHz</span>
            <span><i style={{ background: 'var(--c5)' }} /> 5 GHz</span>
            <span><i style={{ background: 'var(--bad)' }} /> Interferes with you</span>
            <span><i style={{ background: 'var(--c4)' }} /> Phone (private MAC)</span>
          </div>
          <button className="btn small" onClick={rescan} disabled={scanning}>
            <Icon name="refresh" size={14} className={scanning ? 'spin' : ''} /> {scanning ? 'Scanning…' : 'Rescan'}
          </button>
        </div>
        <Radar networks={nets} wifi={own} devices={live?.devices ?? []} motion={motion.motion} />
        <p className="muted small radar-note">
          <Icon name="info" size={13} /> Distance from the centre is real (signal strength → estimated metres). Direction isn’t: a laptop WiFi card can’t tell
          which way a signal comes from, so each network gets a fixed spot.
        </p>
      </Card>

      <div className="span-4 stack">
        <Card title="Motion sense" icon="pulse" help="motion" extra={<Pill level={motion.motion ? 'warn' : motion.ready ? 'good' : 'unknown'}>{motion.motion ? 'Movement' : motion.ready ? 'Calm' : 'Calibrating'}</Pill>}>
          <p className="muted small">
            People moving between you and the router make the signal wobble. WaveSight watches for that wobble. Experimental; works best when you sit still.
          </p>
          <Meter value={motion.level} level={motion.motion ? 'warn' : 'good'} />
        </Card>
        <DevicesCard />
        <Card title={`Nearby networks (${nets.length})`} icon="wifi" help="nearby" className="grow">
          {live?.networksError === 'location' ? (
            <p className="muted">Turn on Windows Location services to see nearby networks.</p>
          ) : (
            <div className="net-list">
              {nets.map((n) => {
                const g = wifiGrade(n.rssi);
                const conflict =
                  !n.connected && own && n.band === own.band && n.channel != null && own.channel != null &&
                  (n.band.startsWith('2') ? Math.abs(n.channel - own.channel) < 5 : n.channel === own.channel);
                return (
                  <div key={n.bssid} className={`net-row ${n.connected ? 'own' : ''}`}>
                    <div className="net-main">
                      <div className="net-name">
                        {n.ssid || <i className="muted">hidden</i>} {n.connected && <Pill level="good">connected</Pill>}
                        {conflict && <Pill level="bad">overlaps</Pill>}
                      </div>
                      <div className="net-meta">
                        {n.band} · ch {n.channel ?? '?'} · ≈{fmtDistance(wifiDistance(n.rssi, n.band))}
                      </div>
                    </div>
                    <div className="net-sig">
                      <b>{n.rssi}</b> dBm
                      <Meter value={g.score} level={g.level} />
                    </div>
                  </div>
                );
              })}
              {!nets.length && <p className="muted">No networks found yet. Try Rescan.</p>}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function deviceLabel(d: Device, names: Record<string, string>) {
  if (names[d.mac]) return names[d.mac];
  if (d.isRouter) return 'Router';
  return d.randomMac ? 'Phone / tablet' : 'Device';
}

function DevicesCard() {
  const { live, app, updateSettings } = useLive();
  const names = app?.settings.deviceNames ?? {};
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const devices = live?.devices ?? [];
  const routerCount = live?.router?.wifiUsers;

  const startEdit = (d: Device) => {
    setEditing(d.mac);
    setDraft(names[d.mac] ?? '');
  };
  const save = () => {
    if (!editing) return;
    const next = { ...names };
    const v = draft.trim().slice(0, 40);
    if (v) next[editing] = v;
    else delete next[editing];
    updateSettings({ deviceNames: next });
    setEditing(null);
  };

  return (
    <Card
      title={`Devices (${devices.filter((d) => !d.isRouter).length + 1})`}
      icon="devices"
      help="devices"
      tour="devices"
      extra={routerCount != null ? <span className="muted small">router says {routerCount} on WiFi</span> : undefined}
    >
      <DiscoveryNote />
      <div className="dev-list">
        <div className="dev-row">
          <div className="dev-icon self"><Icon name="laptop" size={16} /></div>
          <div className="dev-main">
            <div className="dev-name">This laptop</div>
            <div className="dev-meta">{live?.localIp ?? '–'} · you</div>
          </div>
          <span className="dev-dot on" />
        </div>
        {devices.map((d) => (
          <div key={d.mac} className={`dev-row ${d.online ? '' : 'offline'}`}>
            <div className={`dev-icon ${d.isRouter ? 'router' : d.randomMac ? 'phone' : ''}`}>
              <Icon name={d.isRouter ? 'router' : d.randomMac ? 'phone' : 'devices'} size={16} />
            </div>
            <div className="dev-main">
              {editing === d.mac ? (
                <input
                  className="input dev-input"
                  autoFocus
                  value={draft}
                  placeholder="e.g. My phone"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') save();
                    if (e.key === 'Escape') setEditing(null);
                  }}
                  onBlur={save}
                />
              ) : (
                <button className="dev-name editable" onClick={() => startEdit(d)} title="Click to rename">
                  {deviceLabel(d, names)}
                </button>
              )}
              <div className="dev-meta">
                {d.ips.join(', ')}
                {d.randomMac && ' · private address'}
                {!d.online && ` · last seen ${timeAgo(d.lastSeen)}`}
              </div>
            </div>
            <span className={`dev-dot ${d.online ? 'on' : ''}`} title={d.online ? 'Online' : 'Not answering right now'} />
          </div>
        ))}
        {!devices.length && <p className="muted small">Scanning your network…</p>}
      </div>
      <p className="muted small">Phones use a private address that stays the same on your network, so names you give them stick.</p>
    </Card>
  );
}

// ------------------------------------------------------------------ room tab
const newRoomId = () => `room-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function uniqueName(base: string, rooms: SavedRoom[]) {
  const names = new Set(rooms.map((r) => r.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
}

/** Saved rooms from settings, migrating the old single-room setting if needed. */
function initialRooms(s: Settings | undefined): { rooms: SavedRoom[]; active: string } {
  if (s?.rooms?.length) {
    const active = s.rooms.some((r) => r.id === s.activeRoomId) ? (s.activeRoomId as string) : s.rooms[0].id;
    return { rooms: s.rooms, active };
  }
  const base: Room = s?.room ?? { ...TEMPLATES.Apartment(), name: 'My home' };
  const first: SavedRoom = { ...base, id: newRoomId(), updatedAt: Date.now() };
  return { rooms: [first], active: first.id };
}

const HISTORY_MAX = 80;
const isTyping = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement;

function RoomTab() {
  const { live, hist, app, updateSettings } = useLive();
  const [init] = useState(() => initialRooms(app?.settings));
  const [rooms, setRooms] = useState<SavedRoom[]>(init.rooms);
  const [activeId, setActiveId] = useState(init.active);
  const loaded = useRef(!!app); // never save before the real settings have loaded
  const [band, setBand] = useState<Band>(live?.wifi?.band?.startsWith('5') ? '5' : '2.4');
  const [tool, setTool] = useState<Tool>('move');
  const [material, setMaterial] = useState<Material>('brick');
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View>(() => readLS('ws.vision.view', ['3d', '2d', 'split'] as const, 'split'));
  const [terrain, setTerrain] = useState(false);
  const [waves, setWaves] = useState(true);
  const [calibrate, setCalibrate] = useState(true);
  const [suggestion, setSuggestion] = useState<{ x: number; y: number; coverage: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const room: SavedRoom = rooms.find((r) => r.id === activeId) ?? rooms[0];

  // refs so callbacks always see the latest values
  const roomRef = useRef<Room>(room);
  roomRef.current = room;
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const draggingRef = useRef(false);

  // undo / redo history (per open room)
  const past = useRef<Room[]>([]);
  const future = useRef<Room[]>([]);
  const [, bump] = useState(0);

  useEffect(() => writeLS('ws.vision.view', view), [view]);

  // settings may arrive after the first render
  useEffect(() => {
    if (loaded.current || !app) return;
    loaded.current = true;
    const i = initialRooms(app.settings);
    setRooms(i.rooms);
    setActiveId(i.active);
  }, [app]);

  // autosave (short debounce, never mid-drag)
  useEffect(() => {
    if (dragging || !loaded.current) return;
    const id = setTimeout(() => updateSettings({ rooms, activeRoomId: activeId, room: null }), 350);
    return () => clearTimeout(id);
  }, [rooms, activeId, dragging, updateSettings]);

  const writeRoom = useCallback((r: Room) => {
    setRooms((rs) => rs.map((x) => (x.id === activeRef.current ? { ...x, ...r, id: x.id, name: x.name, updatedAt: Date.now() } : x)));
  }, []);

  const remember = () => {
    past.current.push(roomRef.current);
    if (past.current.length > HISTORY_MAX) past.current.shift();
    future.current = [];
    bump((n) => n + 1);
  };

  const change = useCallback(
    (r: Room) => {
      if (!draggingRef.current) remember();
      writeRoom(r);
      setSuggestion(null);
    },
    [writeRoom]
  );

  const onDragging = useCallback((d: boolean) => {
    if (d && !draggingRef.current) remember(); // one undo step per drag
    draggingRef.current = d;
    setDragging(d);
  }, []);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(roomRef.current);
    writeRoom(prev);
    setSelected(null);
    setSuggestion(null);
    bump((n) => n + 1);
  }, [writeRoom]);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(roomRef.current);
    writeRoom(next);
    setSelected(null);
    setSuggestion(null);
    bump((n) => n + 1);
  }, [writeRoom]);

  const switchTo = (id: string) => {
    setActiveId(id);
    past.current = [];
    future.current = [];
    setSelected(null);
    setSuggestion(null);
    setRenaming(false);
    setConfirmDelete(false);
  };

  const addFromTemplate = (templateName: string) => {
    const t = TEMPLATES[templateName];
    if (!t) return;
    const r: SavedRoom = { ...t(), name: uniqueName(templateName === 'Empty floor' ? 'New room' : templateName, rooms), id: newRoomId(), updatedAt: Date.now() };
    setRooms((rs) => [...rs, r]);
    switchTo(r.id);
  };

  const duplicate = () => {
    const r: SavedRoom = { ...structuredClone(room), name: uniqueName(`${room.name} copy`, rooms), id: newRoomId(), updatedAt: Date.now() };
    setRooms((rs) => [...rs, r]);
    switchTo(r.id);
  };

  const saveName = () => {
    const name = nameDraft.trim().slice(0, 40);
    if (name) setRooms((rs) => rs.map((x) => (x.id === activeId ? { ...x, name } : x)));
    setRenaming(false);
  };

  const removeRoom = () => {
    if (rooms.length < 2) return;
    const rest = rooms.filter((r) => r.id !== activeId);
    setRooms(rest);
    switchTo(rest[0].id);
  };

  // smoothed live RSSI for calibration (only when the live band matches)
  const liveBand: Band | null = live?.wifi?.band ? (live.wifi.band.startsWith('5') ? '5' : '2.4') : null;
  const recent = hist.slice(-10).map((h) => h.rssi).filter((v): v is number => v != null);
  const measured = recent.length ? Math.round(recent.reduce((a, b) => a + b, 0) / recent.length) : null;
  const useMeasured = calibrate && measured != null && liveBand === band ? measured : null;

  const heat = useMemo(() => simulate(room, band, { measured: useMeasured }), [room, band, useMeasured]);
  const cov = coverage(heat);
  const predictedRaw = predictAt(room, band, room.laptop.x, room.laptop.y);

  const findBest = () => setSuggestion(bestRouterSpot(room, band));

  const sel = room.walls.find((w) => w.id === selected) ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        change({ ...room, walls: room.walls.filter((w) => w.id !== selected) });
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, room, change, undo, redo]);

  const setSize = (k: 'width' | 'height', v: number) => {
    if (!Number.isFinite(v)) return;
    const val = Math.max(2, Math.min(40, v));
    change({
      ...room,
      [k]: val,
      router: { x: Math.min(room.router.x, (k === 'width' ? val : room.width) - 0.2), y: Math.min(room.router.y, (k === 'height' ? val : room.height) - 0.2) },
      laptop: { x: Math.min(room.laptop.x, (k === 'width' ? val : room.width) - 0.2), y: Math.min(room.laptop.y, (k === 'height' ? val : room.height) - 0.2) },
    });
  };

  const materialOptions = (Object.keys(MATERIALS) as Material[]).map((m) => (
    <option key={m} value={m}>
      {MATERIALS[m].label} (−{band === '5' ? MATERIALS[m].loss5 : MATERIALS[m].loss24} dB)
    </option>
  ));

  return (
    <div className="grid">
      <Card className="span-9 room-card" title={room.name} icon="cube" help="room" tour="room">
        <div className="toolbar">
          <div className="segmented small">
            {(['move', 'wall', 'erase'] as Tool[]).map((t) => (
              <button key={t} className={tool === t ? 'on' : ''} onClick={() => setTool(t)} title={t === 'move' ? 'Drag router / laptop, click walls to select' : t === 'wall' ? 'Click and drag to draw a wall' : 'Click a wall to delete it'}>
                <Icon name={t === 'move' ? 'move' : t === 'wall' ? 'wall' : 'eraser'} size={15} />
                {t === 'move' ? 'Move' : t === 'wall' ? 'Draw wall' : 'Erase'}
              </button>
            ))}
          </div>
          <div className="segmented small">
            <button onClick={undo} disabled={!past.current.length} title="Undo (Ctrl+Z)">
              <Icon name="undo" size={15} /> Undo
            </button>
            <button onClick={redo} disabled={!future.current.length} title="Redo (Ctrl+Y)" aria-label="Redo">
              <Icon name="redo" size={15} />
            </button>
          </div>
          {tool === 'wall' && (
            <select value={material} onChange={(e) => setMaterial(e.target.value as Material)} className="select">
              {materialOptions}
            </select>
          )}
          <div className="toolbar-spacer" />
          <div className="segmented small">
            {(['2.4', '5'] as Band[]).map((b) => (
              <button key={b} className={band === b ? 'on' : ''} onClick={() => setBand(b)}>
                {b} GHz
              </button>
            ))}
          </div>
          <div className="segmented small">
            {(['2d', 'split', '3d'] as View[]).map((v) => (
              <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                {v === '2d' ? 'Plan' : v === '3d' ? '3D' : 'Both'}
              </button>
            ))}
          </div>
        </div>

        <div className={`room-views view-${view}`}>
          {view !== '3d' && (
            <RoomEditor
              room={room}
              heat={heat}
              tool={tool}
              material={material}
              selected={selected}
              suggestion={suggestion}
              onSelect={setSelected}
              onChange={change}
              onDragging={onDragging}
            />
          )}
          {view !== '2d' && (
            <div className="room3d-wrap">
              <Room3D room={room} heat={heat} terrain={terrain} waves={waves} suggestion={suggestion} onMoveRouter={(x, y) => change({ ...room, router: { x, y } })} />
              <div className="room3d-toggles">
                <label className="check">
                  <input type="checkbox" checked={waves} onChange={(e) => setWaves(e.target.checked)} /> Waves
                </label>
                <label className="check">
                  <input type="checkbox" checked={terrain} onChange={(e) => setTerrain(e.target.checked)} /> Signal terrain
                </label>
              </div>
            </div>
          )}
        </div>
      </Card>

      <div className="span-3 stack">
        <Card title="Your rooms" icon="grid" help="rooms" tour="rooms">
          {renaming ? (
            <div className="row gap">
              <input
                className="input grow"
                autoFocus
                value={nameDraft}
                maxLength={40}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveName();
                  if (e.key === 'Escape') setRenaming(false);
                }}
              />
              <button className="btn small primary" onClick={saveName}>
                Save
              </button>
            </div>
          ) : (
            <select className="select full" value={room.id} onChange={(e) => switchTo(e.target.value)} aria-label="Open a saved room">
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
          {!renaming && (
            <div className="row gap room-actions">
              <button
                className="btn small"
                onClick={() => {
                  setNameDraft(room.name);
                  setRenaming(true);
                }}
              >
                Rename
              </button>
              <button className="btn small" onClick={duplicate}>
                Duplicate
              </button>
              <button className="btn small danger" disabled={rooms.length < 2} onClick={() => setConfirmDelete(true)} title={rooms.length < 2 ? 'You need at least one room' : undefined}>
                Delete
              </button>
            </div>
          )}
          {confirmDelete && (
            <div className="confirm">
              <p className="small">
                Delete “{room.name}”? This can’t be undone.
              </p>
              <div className="row gap">
                <button className="btn small danger" onClick={removeRoom}>
                  Delete room
                </button>
                <button className="btn small ghost" onClick={() => setConfirmDelete(false)}>
                  Keep it
                </button>
              </div>
            </div>
          )}
          <select className="select full new-room" value="" onChange={(e) => addFromTemplate(e.target.value)} aria-label="New room from a template">
            <option value="" disabled>
              + New room from a template…
            </option>
            {Object.keys(TEMPLATES).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <div className="row gap">
            <label className="field">
              <span>Width (m)</span>
              <input type="number" min={2} max={40} step={0.5} value={room.width} onChange={(e) => setSize('width', parseFloat(e.target.value))} />
            </label>
            <label className="field">
              <span>Depth (m)</span>
              <input type="number" min={2} max={40} step={0.5} value={room.height} onChange={(e) => setSize('height', parseFloat(e.target.value))} />
            </label>
          </div>
          <p className="muted small">Changes save automatically. New rooms never replace existing ones.</p>
        </Card>

        {sel && (
          <Card title="Selected wall" icon="wall">
            <select
              className="select full"
              value={sel.material}
              onChange={(e) => change({ ...room, walls: room.walls.map((w) => (w.id === sel.id ? { ...w, material: e.target.value as Material } : w)) })}
            >
              {materialOptions}
            </select>
            <div className="row gap">
              <button
                className="btn small danger"
                onClick={() => {
                  change({ ...room, walls: room.walls.filter((w) => w.id !== sel.id) });
                  setSelected(null);
                }}
              >
                Delete wall
              </button>
              <button className="btn small ghost" onClick={() => setSelected(null)}>
                Done
              </button>
            </div>
          </Card>
        )}

        <Card title="Coverage" icon="wifi" help="coverage">
          <div className="cov-big">
            {Math.round(cov * 100)}
            <small>%</small>
          </div>
          <p className="muted small">of the floor gets a good signal (≥ −67 dBm, enough for HD video calls).</p>
          <Meter value={cov} level={cov > 0.8 ? 'good' : cov > 0.5 ? 'warn' : 'bad'} />
          <button className="btn primary full" onClick={findBest}>
            <Icon name="pin" size={15} /> Find best router spot
          </button>
          {suggestion && (
            <div className="suggest">
              <p className="small">
                Putting the router at the dashed marker reaches <b>{Math.round(suggestion.coverage * 100)}%</b> coverage
                {suggestion.coverage > cov + 0.005 ? ` (+${Math.round((suggestion.coverage - cov) * 100)}%)` : '. Your current spot is already about as good'}.
              </p>
              <div className="row gap">
                <button className="btn small" onClick={() => change({ ...room, router: { x: suggestion.x, y: suggestion.y } })}>
                  Move it there
                </button>
                <button className="btn small ghost" onClick={() => setSuggestion(null)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </Card>

        <Card title="Live calibration" icon="pulse" help="calibration">
          <label className="check">
            <input type="checkbox" checked={calibrate} onChange={(e) => setCalibrate(e.target.checked)} /> Tune the model with my real signal
          </label>
          <div className="kv-grid tight">
            <div><span>Model at laptop</span><b>{Math.round(predictedRaw)} dBm</b></div>
            <div><span>You measure</span><b>{measured != null ? `${measured} dBm` : '–'}</b></div>
            <div><span>Correction</span><b>{heat.offset ? `${heat.offset > 0 ? '+' : ''}${heat.offset.toFixed(0)} dB` : 'none'}</b></div>
          </div>
          <p className="muted small">
            {liveBand && liveBand !== band
              ? `You're connected on ${liveBand} GHz, so ${band} GHz can't be calibrated.`
              : 'Put the laptop marker where you actually sit and the router where it really is.'}
          </p>
        </Card>

        <Card title="Legend" icon="info">
          <div className="legend">
            {LEGEND.map((l) => {
              const [r, g, b] = heatColor(l.dbm);
              return (
                <div key={l.dbm}>
                  <i style={{ background: `rgb(${r},${g},${b})` }} />
                  <span>{l.label}</span>
                  <span className="muted">{l.dbm} dBm</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
