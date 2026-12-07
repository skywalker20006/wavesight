import { useEffect, useMemo, useRef, useState } from 'react';
import type { Material, Room, Wall } from '../types';
import { MATERIALS, heatPixels, newWallId, sampleHeat, type HeatMap } from './propagation';

export type Tool = 'move' | 'wall' | 'erase';

const SNAP = 0.25;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;

interface Props {
  room: Room;
  heat: HeatMap;
  tool: Tool;
  material: Material;
  selected: string | null;
  suggestion: { x: number; y: number } | null;
  onSelect: (id: string | null) => void;
  onChange: (room: Room) => void;
  onDragging?: (dragging: boolean) => void;
}

/** Top-down floor-plan editor with the live heat map underneath. */
export function RoomEditor({ room, heat, tool, material, selected, suggestion, onSelect, onChange, onDragging }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<null | { kind: 'router' | 'laptop' } | { kind: 'wall'; x1: number; y1: number; x2: number; y2: number }>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number; sx: number; sy: number } | null>(null);

  // heat map -> data URL image (small: ~150 px wide, smoothed by the browser)
  const heatUrl = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = heat.cols;
    c.height = heat.rows;
    const ctx = c.getContext('2d')!;
    const px = heatPixels(heat, 235);
    ctx.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, heat.cols, heat.rows), 0, 0);
    return c.toDataURL();
  }, [heat]);

  const toRoom = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };
  const clampRoom = (p: { x: number; y: number }) => ({
    x: Math.max(0.1, Math.min(room.width - 0.1, p.x)),
    y: Math.max(0.1, Math.min(room.height - 0.1, p.y)),
  });

  useEffect(() => {
    onDragging?.(!!drag);
  }, [drag, onDragging]);

  const onDown = (e: React.PointerEvent) => {
    const p = toRoom(e);
    if (tool === 'wall') {
      const x = snap(p.x);
      const y = snap(p.y);
      setDrag({ kind: 'wall', x1: x, y1: y, x2: x, y2: y });
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } else if (tool === 'move') {
      onSelect(null);
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const p = toRoom(e);
    const rect = svgRef.current!.getBoundingClientRect();
    setCursor({ ...p, sx: e.clientX - rect.left, sy: e.clientY - rect.top });
    if (!drag) return;
    if (drag.kind === 'wall') {
      let x2 = snap(p.x);
      let y2 = snap(p.y);
      // hold to straight lines when close to horizontal/vertical
      if (Math.abs(x2 - drag.x1) < 0.3) x2 = drag.x1;
      if (Math.abs(y2 - drag.y1) < 0.3) y2 = drag.y1;
      setDrag({ ...drag, x2, y2 });
    } else {
      const c = clampRoom(p);
      onChange({ ...room, [drag.kind]: c });
    }
  };

  const onUp = () => {
    if (drag?.kind === 'wall') {
      const len = Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1);
      if (len >= 0.25) {
        const wall: Wall = { id: newWallId(), x1: drag.x1, y1: drag.y1, x2: drag.x2, y2: drag.y2, material };
        onChange({ ...room, walls: [...room.walls, wall] });
        onSelect(wall.id);
      }
    }
    setDrag(null);
  };

  const onWallDown = (e: React.PointerEvent, w: Wall) => {
    if (tool === 'erase') {
      e.stopPropagation();
      onChange({ ...room, walls: room.walls.filter((x) => x.id !== w.id) });
    } else if (tool === 'move') {
      e.stopPropagation();
      onSelect(w.id);
    }
  };

  const startMarker = (e: React.PointerEvent, kind: 'router' | 'laptop') => {
    if (tool !== 'move') return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind });
  };

  const pad = 0.6;
  const grid = [];
  for (let x = 0; x <= room.width + 1e-6; x += 1) grid.push(<line key={`gx${x}`} x1={x} y1={0} x2={x} y2={room.height} />);
  for (let y = 0; y <= room.height + 1e-6; y += 1) grid.push(<line key={`gy${y}`} x1={0} y1={y} x2={room.width} y2={y} />);

  const cursorDbm = cursor ? sampleHeat(heat, cursor.x, cursor.y) : null;

  return (
    <div className={`editor tool-${tool}`}>
      <svg
        ref={svgRef}
        viewBox={`${-pad} ${-pad} ${room.width + pad * 2} ${room.height + pad * 2}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={() => setCursor(null)}
      >
        <defs>
          <filter id="ed-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="0.08" />
          </filter>
        </defs>
        <rect x={-0.12} y={-0.12} width={room.width + 0.24} height={room.height + 0.24} rx={0.1} className="editor-slab" />
        <image href={heatUrl} x={0} y={0} width={room.width} height={room.height} preserveAspectRatio="none" style={{ imageRendering: 'auto' }} />
        <g className="editor-grid">{grid}</g>
        {/* dimension labels */}
        <text x={room.width / 2} y={-0.22} className="editor-dim">
          {room.width} m
        </text>
        <text x={-0.22} y={room.height / 2} className="editor-dim" transform={`rotate(-90 ${-0.22} ${room.height / 2})`}>
          {room.height} m
        </text>

        {room.walls.map((w) => (
          <g key={w.id} className={`wall ${selected === w.id ? 'selected' : ''}`} onPointerDown={(e) => onWallDown(e, w)}>
            <line x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} className="wall-hit" />
            <line
              x1={w.x1}
              y1={w.y1}
              x2={w.x2}
              y2={w.y2}
              stroke={MATERIALS[w.material].color}
              strokeWidth={w.material === 'glass' ? 0.08 : 0.14}
              strokeLinecap="round"
              strokeDasharray={w.material === 'glass' ? '0.18 0.1' : undefined}
            />
          </g>
        ))}

        {drag?.kind === 'wall' && (
          <line x1={drag.x1} y1={drag.y1} x2={drag.x2} y2={drag.y2} stroke={MATERIALS[material].color} strokeWidth={0.14} strokeLinecap="round" opacity={0.7} />
        )}

        {suggestion && (
          <g transform={`translate(${suggestion.x} ${suggestion.y})`} className="ghost">
            <circle r={0.38} />
            <circle r={0.14} className="ghost-core" />
          </g>
        )}

        {/* router */}
        <g transform={`translate(${room.router.x} ${room.router.y})`} className="marker router" onPointerDown={(e) => startMarker(e, 'router')}>
          <circle r={0.55} className="marker-pulse" />
          <circle r={0.26} className="marker-body" />
          <path d="M-0.1 0.06 L0.1 0.06 M-0.07 -0.03 Q0 -0.1 0.07 -0.03 M-0.13 -0.09 Q0 -0.21 0.13 -0.09" className="marker-icon" />
        </g>
        {/* laptop */}
        <g transform={`translate(${room.laptop.x} ${room.laptop.y})`} className="marker laptop" onPointerDown={(e) => startMarker(e, 'laptop')}>
          <circle r={0.24} className="marker-body" />
          <path d="M-0.11 -0.07 h0.22 v0.12 h-0.22z M-0.14 0.08 h0.28" className="marker-icon" />
        </g>
      </svg>
      {cursor && cursorDbm != null && (
        <div className="hover-chip" style={{ left: cursor.sx + 14, top: cursor.sy + 14 }}>
          {Math.round(cursorDbm)} dBm · {cursor.x.toFixed(1)}, {cursor.y.toFixed(1)} m
        </div>
      )}
    </div>
  );
}
