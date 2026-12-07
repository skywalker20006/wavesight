import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cssHex, useResolvedTheme } from '../theme';
import type { Room } from '../types';
import { MATERIALS, sampleHeat, heatPixels, type HeatMap } from './propagation';

const WALL_H = 1.25; // cut-away "dollhouse" height so you can see the floor
const WALL_T = 0.14;
const TERRAIN_H = 0.9;
const strength = (dbm: number | null) => (dbm == null ? 0 : Math.max(0, Math.min(1, (dbm + 95) / 65)) ** 2);

const FLOOR_VERT = /* glsl */ `
  uniform sampler2D uHeat;
  uniform vec2 uOrigin;
  uniform vec2 uSize;
  uniform float uTerrain;
  varying vec2 vUv2;
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vUv2 = vec2((wp.x - uOrigin.x) / uSize.x, (wp.z - uOrigin.y) / uSize.y);
    vec4 h = texture2D(uHeat, vUv2);
    wp.y += h.a * h.a * uTerrain;
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform sampler2D uHeat;
  uniform float uTime;
  uniform vec2 uRouter;
  uniform float uWaves;
  uniform vec2 uOrigin;
  varying vec2 vUv2;
  varying vec3 vWorld;
  void main() {
    vec4 h = texture2D(uHeat, vUv2);
    vec3 col = h.rgb * (0.7 + 0.3 * h.a);
    float d = distance(vWorld.xz, uRouter);
    float wave = pow(0.5 + 0.5 * sin(d * 5.0 - uTime * 3.0), 18.0);
    col = mix(col, vec3(1.0), wave * uWaves * h.a * 0.28);
    vec2 cell = vWorld.xz - uOrigin;
    vec2 g = abs(fract(cell + 0.5) - 0.5) / fwidth(cell);
    float line = 1.0 - min(min(g.x, g.y), 1.0);
    col = mix(col, vec3(1.0), line * 0.10);
    gl_FragColor = vec4(col, 1.0);
  }
`;

interface Props {
  room: Room;
  heat: HeatMap;
  terrain: boolean;
  waves: boolean;
  suggestion: { x: number; y: number } | null;
  onMoveRouter: (x: number, y: number) => void;
}

export function Room3D(props: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const routerLabel = useRef<HTMLDivElement>(null);
  const laptopLabel = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    floorMat: THREE.ShaderMaterial;
    roomGroup: THREE.Group;
    router: THREE.Group;
    laptop: THREE.Group;
    ghost: THREE.Mesh;
    waves: THREE.Mesh[];
    heatTex: THREE.DataTexture | null;
    frame: () => void;
    accentMats: THREE.MeshBasicMaterial[];
  } | null>(null);
  const theme = useResolvedTheme();
  const [hover, setHover] = useState<{ x: number; y: number; dbm: number } | null>(null);

  // ---- one-time scene setup
  useEffect(() => {
    const wrap = wrapRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    wrap.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 3;
    controls.maxDistance = 45;

    scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a1030, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(6, 12, 8);
    scene.add(sun);

    const floorMat = new THREE.ShaderMaterial({
      vertexShader: FLOOR_VERT,
      fragmentShader: FLOOR_FRAG,
      uniforms: {
        uHeat: { value: null },
        uOrigin: { value: new THREE.Vector2() },
        uSize: { value: new THREE.Vector2(1, 1) },
        uTerrain: { value: 0 },
        uTime: { value: 0 },
        uRouter: { value: new THREE.Vector2() },
        uWaves: { value: 1 },
      },
    });

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);

    // router model: pedestal + white tower + glowing LED + halo
    const router = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f7ff, roughness: 0.35, metalness: 0.05 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2b40, roughness: 0.7 });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.7, 24), dark);
    ped.position.y = 0.35;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.12), white);
    body.position.y = 0.88;
    const accentMats: THREE.MeshBasicMaterial[] = [];
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 12), new THREE.MeshBasicMaterial());
    accentMats.push(led.material as THREE.MeshBasicMaterial);
    led.position.set(0, 0.98, 0.065);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 24, 16),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.18, depthWrite: false })
    );
    accentMats.push(halo.material as THREE.MeshBasicMaterial);
    halo.position.y = 0.9;
    halo.name = 'halo';
    router.add(ped, body, led, halo);
    scene.add(router);

    // expanding wave domes
    const waves: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false })
      );
      accentMats.push(m.material as THREE.MeshBasicMaterial);
      waves.push(m);
      scene.add(m);
    }

    // laptop marker
    const laptop = new THREE.Group();
    const lpPed = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.7, 24), dark);
    lpPed.position.y = 0.35;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.24), white);
    base.position.y = 0.71;
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.015), new THREE.MeshStandardMaterial({ color: 0x3f6e9a, roughness: 0.4 }));
    lid.position.set(0, 0.82, -0.11);
    lid.rotation.x = -0.25;
    laptop.add(lpPed, base, lid);
    scene.add(laptop);

    // suggested router spot
    const ghost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.04, 32),
      new THREE.MeshBasicMaterial({ color: 0x1f1d1a, transparent: true, opacity: 0.55 })
    );
    ghost.visible = false;
    scene.add(ghost);

    // camera framing: back off far enough to fit the whole floor in view
    const frame = () => {
      const { room } = propsRef.current;
      const diag = Math.hypot(room.width, room.height);
      const dist = (diag / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.min(1, camera.aspect || 1) * 0.85;
      camera.position.copy(new THREE.Vector3(0.25, 0.85, 0.75).normalize().multiplyScalar(dist));
      controls.target.set(0, -0.4, 0);
      controls.update();
    };

    sceneRef.current = { scene, camera, controls, floorMat, roomGroup, router, laptop, ghost, waves, heatTex: null, frame, accentMats };

    let framed = false;
    const ro = new ResizeObserver(() => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      renderer.setSize(w, h);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      if (!framed && w > 0 && h > 0) {
        framed = true;
        frame();
      }
    });
    ro.observe(wrap);

    // hover read-out + double-click to move the router
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const toRoom = (ev: PointerEvent | MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (!ray.ray.intersectPlane(plane, hit)) return null;
      const { room } = propsRef.current;
      return { x: hit.x + room.width / 2, y: hit.z + room.height / 2, sx: ev.clientX - r.left, sy: ev.clientY - r.top };
    };
    const onMove = (ev: PointerEvent) => {
      const p = toRoom(ev);
      const v = p ? sampleHeat(propsRef.current.heat, p.x, p.y) : null;
      setHover(p && v != null ? { x: p.sx, y: p.sy, dbm: v } : null);
    };
    const onLeave = () => setHover(null);
    const onDbl = (ev: MouseEvent) => {
      const p = toRoom(ev);
      const { room } = propsRef.current;
      if (p && p.x >= 0 && p.y >= 0 && p.x <= room.width && p.y <= room.height) propsRef.current.onMoveRouter(p.x, p.y);
    };
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    renderer.domElement.addEventListener('dblclick', onDbl);

    let raf = 0;
    const clock = new THREE.Clock();
    const v3 = new THREE.Vector3();
    const place = (el: HTMLDivElement | null, obj: THREE.Object3D, yOff: number) => {
      if (!el) return;
      v3.copy(obj.position);
      v3.y += yOff;
      v3.project(camera);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      el.style.transform = `translate(${((v3.x + 1) / 2) * w}px, ${((1 - v3.y) / 2) * h}px) translate(-50%, -100%)`;
      el.style.opacity = v3.z < 1 ? '1' : '0';
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = clock.getElapsedTime();
      const p = propsRef.current;
      floorMat.uniforms.uTime.value = t;
      floorMat.uniforms.uWaves.value = p.waves ? 1 : 0;
      const tgt = p.terrain ? TERRAIN_H : 0;
      floorMat.uniforms.uTerrain.value += (tgt - floorMat.uniforms.uTerrain.value) * 0.08;
      // ride on top of the signal terrain
      const lift = floorMat.uniforms.uTerrain.value as number;
      router.position.y = lift * strength(sampleHeat(p.heat, p.room.router.x, p.room.router.y));
      laptop.position.y = lift * strength(sampleHeat(p.heat, p.room.laptop.x, p.room.laptop.y));
      halo.scale.setScalar(1 + 0.25 * Math.sin(t * 3));
      const maxR = Math.max(p.room.width, p.room.height) * 0.75;
      waves.forEach((m, i) => {
        const ph = (t / 3 + i / waves.length) % 1;
        m.visible = p.waves;
        m.position.set(router.position.x, 0.02, router.position.z);
        m.scale.setScalar(0.2 + ph * maxR);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.07 * (1 - ph) * Math.min(1, ph * 6);
      });
      ghost.rotation.y = t;
      controls.update();
      renderer.render(scene, camera);
      place(routerLabel.current, router, 1.25);
      place(laptopLabel.current, laptop, 1.05);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      sceneRef.current?.heatTex?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      sceneRef.current = null;
    };
  }, []);

  // ---- rebuild geometry when the room layout changes
  const layoutKey = JSON.stringify([props.room.width, props.room.height, props.room.walls]);
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const { room } = props;
    const ox = -room.width / 2;
    const oz = -room.height / 2;
    for (const c of [...s.roomGroup.children]) {
      s.roomGroup.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        if (m.material !== s.floorMat) (m.material as THREE.Material | undefined)?.dispose?.();
      });
    }
    // floor
    const segX = Math.min(180, Math.max(8, Math.round(room.width * 12)));
    const segY = Math.min(180, Math.max(8, Math.round(room.height * 12)));
    const floorGeo = new THREE.PlaneGeometry(room.width, room.height, segX, segY);
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, s.floorMat);
    s.roomGroup.add(floor);
    s.floorMat.uniforms.uOrigin.value.set(ox, oz);
    s.floorMat.uniforms.uSize.value.set(room.width, room.height);
    // slab under the floor
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(room.width + 0.4, 0.24, room.height + 0.4),
      new THREE.MeshStandardMaterial({ color: cssHex('surface-3'), roughness: 0.9 })
    );
    slab.position.y = -0.13;
    slab.name = 'slab';
    s.roomGroup.add(slab);
    // walls
    for (const w of room.walls) {
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      if (len < 0.05) continue;
      const info = MATERIALS[w.material];
      const glass = w.material === 'glass';
      const geo = new THREE.BoxGeometry(len, glass ? WALL_H * 0.8 : WALL_H, WALL_T);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: info.color, roughness: glass ? 0.1 : 0.7, metalness: w.material === 'metal' ? 0.8 : 0.05, transparent: true, opacity: glass ? 0.28 : 0.62, depthWrite: !glass })
      );
      mesh.position.set((w.x1 + w.x2) / 2 + ox, (glass ? WALL_H * 0.5 : WALL_H / 2), (w.y1 + w.y2) / 2 + oz);
      mesh.rotation.y = -Math.atan2(w.y2 - w.y1, w.x2 - w.x1);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: info.color, transparent: true, opacity: 0.75 }));
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      s.roomGroup.add(mesh, edges);
    }
    s.frame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  // ---- theme colours
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const accent = new THREE.Color(cssHex('accent'));
    s.accentMats.forEach((m) => m.color.copy(accent));
    const slab = s.roomGroup.getObjectByName('slab') as THREE.Mesh | undefined;
    if (slab) (slab.material as THREE.MeshStandardMaterial).color.set(cssHex('surface-3'));
  }, [theme, layoutKey]);

  // ---- heat texture + markers
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const { heat, room, suggestion } = props;
    const px = heatPixels(heat);
    const tex = new THREE.DataTexture(new Uint8Array(px.buffer), heat.cols, heat.rows, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    s.heatTex?.dispose();
    s.heatTex = tex;
    s.floorMat.uniforms.uHeat.value = tex;
    const ox = -room.width / 2;
    const oz = -room.height / 2;
    s.router.position.set(room.router.x + ox, 0, room.router.y + oz);
    s.laptop.position.set(room.laptop.x + ox, 0, room.laptop.y + oz);
    s.floorMat.uniforms.uRouter.value.set(room.router.x + ox, room.router.y + oz);
    s.ghost.visible = !!suggestion;
    if (suggestion) s.ghost.position.set(suggestion.x + ox, 0.05, suggestion.y + oz);
  }, [props.heat, props.room, props.suggestion]);

  const laptopDbm = sampleHeat(props.heat, props.room.laptop.x, props.room.laptop.y);

  return (
    <div className="room3d" ref={wrapRef}>
      <div className="label3d router-label" ref={routerLabel}>
        Router
      </div>
      <div className="label3d laptop-label" ref={laptopLabel}>
        You · {laptopDbm != null ? `${Math.round(laptopDbm)} dBm` : ''}
      </div>
      {hover && (
        <div className="hover-chip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          {Math.round(hover.dbm)} dBm
        </div>
      )}
      <div className="room3d-hint">Drag to orbit · scroll to zoom · double-click floor to move router</div>
    </div>
  );
}
