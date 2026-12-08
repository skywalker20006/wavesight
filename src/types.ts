export interface WifiInfo {
  connected: boolean;
  name: string;
  description: string;
  ssid: string;
  bssid: string;
  band: string;
  channel: number | null;
  radio: string;
  auth: string;
  rxRate: number | null;
  txRate: number | null;
  signalPct: number | null;
  rssi: number | null;
}

export interface WifiNetwork {
  ssid: string;
  bssid: string;
  auth: string;
  signalPct: number;
  rssi: number;
  radio: string;
  band: string;
  channel: number | null;
  connected: boolean;
}

export interface RouterInfo {
  model: string;
  operator: string;
  mcc: string;
  mnc: string;
  networkType: string;
  connected: boolean;
  signalIcon: number;
  maxSignal: number;
  wifiUsers: number | null;
  rsrp: number | null;
  rsrq: number | null;
  rssi: number | null;
  sinr: number | null;
  pci: string;
  cellId: string;
  enb: number | null;
  sector: number | null;
  eci: number | null;
  tac: string;
  band: string;
  downRate: number;
  upRate: number;
  sessionDown: number;
  sessionUp: number;
  sessionTime: number;
  totalDown: number;
  totalUp: number;
  monthDown: number | null;
  monthUp: number | null;
  monthClear: string;
}

export interface HomeTraffic {
  source: 'hilink' | 'upnp';
  downRate: number; // bytes/s
  upRate: number;
}

export interface Device {
  ip: string;
  ips: string[];
  mac: string;
  isRouter: boolean;
  randomMac: boolean;
  online: boolean;
  firstSeen: number;
  lastSeen: number;
}

export interface LiveSample {
  t: number;
  wifi: WifiInfo | null;
  wifiError: string | null;
  gateway: string | null;
  localIp: string | null;
  gwPing: number | null;
  netPing: number | null;
  netTarget: string;
  rxBps: number;
  txBps: number;
  router: RouterInfo | null;
  /** whole-home traffic: Huawei API, or UPnP on most other routers */
  home?: HomeTraffic | null;
  routerState: 'unknown' | 'hilink' | 'unsupported';
  networks: WifiNetwork[];
  networksError: string | null;
  devices: Device[];
  today: { rx: number; tx: number };
  lastScan: number;
  discovery: DiscoveryStatus;
}

export interface SpeedServer {
  colo: string;
  city: string;
  country: string;
  isp: string;
}

export interface SpeedResult {
  ts: number;
  profile: SpeedProfile;
  ping: number | null;
  jitter: number | null;
  down: number;
  up: number;
  usedBytes: number;
  server: SpeedServer;
}

export type SpeedProfile = 'lite' | 'standard' | 'full';

export interface SpeedProgress {
  phase: 'connecting' | 'ping' | 'download' | 'upload';
  mbps: number;
  bytes: number;
  progress: number;
  server?: SpeedServer;
}

export type Material = 'drywall' | 'wood' | 'glass' | 'brick' | 'concrete' | 'metal';

export interface Wall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  material: Material;
}

export interface Room {
  name: string;
  width: number;
  height: number;
  walls: Wall[];
  router: { x: number; y: number };
  laptop: { x: number; y: number };
}

export type DiscoveryChoice = 'allow' | 'deny';

export interface DiscoverySettings {
  enabled: boolean;
  /** keyed by network, e.g. "wifi:Home WiFi" or "wired:192.168.1.1" */
  networks: Record<string, DiscoveryChoice>;
}

export interface DiscoveryStatus {
  state: 'active' | 'off' | 'ask' | 'denied' | 'public' | 'unknown';
  key: string | null;
  label: string;
}

export interface SavedRoom extends Room {
  id: string;
  updatedAt: number;
}

export interface Settings {
  openCellIdKey: string;
  homeLat: number | null;
  homeLon: number | null;
  planGB: number;
  speedProfile: SpeedProfile;
  pingTarget: string;
  /** legacy single room (pre saved-rooms); migrated into `rooms` on first load */
  room: Room | null;
  rooms: SavedRoom[];
  activeRoomId: string | null;
  deviceNames: Record<string, string>;
  tourDone: boolean;
  discovery: DiscoverySettings;
}

export interface Tower {
  eci: number;
  lat: number;
  lon: number;
  range: number | null;
  samples: number | null;
  ts: number;
}

export interface AppState {
  settings: Settings;
  speedHistory: SpeedResult[];
  usage: Record<string, { rx: number; tx: number }>;
  routerDays: Record<string, { down: number; up: number }>;
  tower: Tower | null;
}

export interface WaveSightApi {
  onLive(cb: (s: LiveSample) => void): () => void;
  onSpeedProgress(cb: (p: SpeedProgress) => void): () => void;
  runSpeedTest(profile: SpeedProfile): Promise<{ result?: SpeedResult; error?: string }>;
  cancelSpeedTest(): Promise<void>;
  speedProfiles(): Promise<Record<SpeedProfile, { label: string; bytes: number }>>;
  getState(): Promise<AppState>;
  setSettings(patch: Partial<Settings>): Promise<Settings>;
  rescan(): Promise<WifiNetwork[]>;
  lookupTower(): Promise<{ tower?: Tower; error?: string }>;
  openExternal(url: string): Promise<void>;
  setTitleBar?(colors: { color: string; symbolColor: string }): void;
}
