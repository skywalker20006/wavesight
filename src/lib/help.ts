/**
 * Plain-language explanations behind every "?" button.
 * A body item that is an array renders as a bullet list.
 */
export interface HelpEntry {
  title: string;
  body: (string | string[])[];
}

export const HELP = {
  // ------------------------------------------------------------ overview
  overview: {
    title: 'What this page shows',
    body: [
      'Your internet travels in hops: from this laptop to your router over WiFi, then from the router out to the internet over whatever your provider uses: 4G, fibre, cable or DSL.',
      'This page watches every hop live, so you can see which one is slowing you down.',
    ],
  },
  bottleneck: {
    title: 'Bottleneck check',
    body: [
      'Every second, WaveSight sends a tiny message to your router and another to a server on the internet, and times how long each takes to come back.',
      'If the router answers quickly but the internet is slow, the problem is between your router and the internet (your 4G signal or your provider), not your WiFi. If even the router is slow, your WiFi is the weak link.',
      ['Healthy: this hop is fine', 'Unstable: occasional delays or lost messages', 'Bottleneck: this hop is what slows you down'],
    ],
  },
  wifiSignal: {
    title: 'WiFi signal (dBm)',
    body: [
      'dBm measures how strong the router’s signal is where your laptop is. The number is always negative, and closer to zero means stronger.',
      ['-30 to -50: excellent', '-50 to -60: good', '-60 to -67: fair, fine for browsing and video', '-67 to -75: weak, calls may stutter', 'Below -75: poor'],
      'Link rate is the top speed your laptop and router agreed on. Your real internet speed is usually far lower, because it’s limited by your internet plan and connection.',
    ],
  },
  latency: {
    title: 'Latency (ping)',
    body: [
      'Latency is how long a tiny message takes to reach somewhere and come back, in milliseconds (ms). Lower is better.',
      ['Router: under 10 ms on good WiFi', 'Internet: 5 to 30 ms is typical on fibre, 20 to 60 ms on 4G; above 100 ms makes games and calls feel laggy'],
      'Jitter is how much the latency jumps around. High jitter makes calls choppy even when speed is fine. Loss is the share of messages that never came back.',
    ],
  },
  throughput: {
    title: 'Throughput',
    body: [
      'How much data is moving right now. “Laptop” is this computer only. “Whole home” is every device’s traffic going through the router, shown when your router shares it (most routers do, through a standard feature called UPnP).',
      'Mbps means megabits per second. Divide by 8 to get megabytes: 8 Mbps downloads about 1 MB every second.',
    ],
  },

  // ------------------------------------------------------------ vision
  vision: {
    title: 'WiFi Vision',
    body: [
      'Your laptop can hear every WiFi network around it, but it can’t see where they are.',
      'Radar shows nearby networks by how strong they are. Room simulation estimates how your router’s signal spreads through your home, so you can find dead spots and a better router position.',
    ],
  },
  radar: {
    title: 'Reading the radar',
    body: [
      'Each dot is a WiFi network your laptop can hear. The closer to the centre, the stronger it is, which usually means it is nearer.',
      'Direction is not real. A laptop can’t tell which way a signal comes from, so each network simply gets a fixed spot on the circle.',
      ['Green: your router', 'Red: shares or overlaps your channel and competes with your WiFi', 'Small dots circling your router: devices connected to it'],
    ],
  },
  motion: {
    title: 'Motion sense',
    body: [
      'People are mostly water, and water absorbs WiFi. When someone walks between you and the router, your signal wobbles slightly. WaveSight watches for that wobble.',
      'It’s experimental and can be fooled by other things, like the router adjusting its own power.',
    ],
  },
  devices: {
    title: 'Devices',
    body: [
      'Everything connected to your router that answered WaveSight’s check.',
      'Phones usually show as “Phone / tablet” because they hide their real hardware address for privacy.',
      'Click a name to rename it. To find out which row is which device, turn that device’s WiFi off for a minute and watch which row goes grey.',
    ],
  },
  nearby: {
    title: 'Nearby networks',
    body: [
      'Every WiFi network your laptop can hear, strongest first.',
      'Networks marked “overlaps” are on the same or a neighbouring channel to yours. They have to take turns with your WiFi, which slows both down.',
    ],
  },
  room: {
    title: 'Room simulation',
    body: [
      'Draw your home’s walls and pick what each is made of. WaveSight then works out how the router’s signal spreads, using the same physics professional WiFi planners use.',
      'Each material absorbs a different amount: glass barely any, brick a lot, metal almost everything. The number next to each material is how many dB it removes. Every 3 dB lost halves the signal.',
      ['Move: drag the router and laptop markers', 'Draw wall: click and drag', 'Double-click the 3D floor to move the router'],
    ],
  },
  rooms: {
    title: 'Your rooms',
    body: [
      'You can keep as many floor plans as you like, for example your house, your bedroom, or a friend’s place.',
      'Every change saves automatically. Starting a new room from a template adds a new room and never replaces the ones you already have.',
      'Made a mistake? Use Undo in the toolbar, or press Ctrl+Z.',
    ],
  },
  coverage: {
    title: 'Coverage',
    body: [
      'The share of your floor plan where the simulated signal is at least -67 dBm, which is enough for smooth video calls.',
      '“Find best router spot” tries every position in your home and picks the one that covers the most area.',
    ],
  },
  calibration: {
    title: 'Live calibration',
    body: [
      'The simulation is an estimate. To keep it honest, WaveSight compares what the model predicts at your laptop’s spot with what your laptop actually measures, then shifts the whole map by the difference.',
      'For this to work, place the laptop and router markers where they really are in your home.',
    ],
  },

  // ------------------------------------------------------------ speed
  speed: {
    title: 'Speed test',
    body: [
      'A speed test downloads and uploads real data to a nearby server and times how long it takes.',
      'Because the data is real, it counts against your data plan. Lite uses about 13 MB, roughly the same as two minutes of HD video.',
    ],
  },
  speedMain: {
    title: 'Your results',
    body: [
      ['Download: how fast you receive data (streaming, browsing)', 'Upload: how fast you send data (video calls, posting)', 'Ping: how quickly the server responds', 'Jitter: how much the ping varies'],
      'For reference: HD video needs about 5 Mbps, 4K about 25 Mbps, and a video call about 3 Mbps each way.',
    ],
  },
  timeOfDay: {
    title: 'Speed by time of day',
    body: [
      'A cell tower is shared by everyone nearby. In the evening, when most people are home streaming, each person gets a smaller slice.',
      'Run tests at different times and this chart shows your average speed for each 3-hour window.',
    ],
  },
  history: {
    title: 'History',
    body: ['Every test you’ve run, newest first, with the server used and how much data it cost.'],
  },

  // ------------------------------------------------------------ channels
  channels: {
    title: 'Channels',
    body: [
      'WiFi on 2.4 GHz is split into 13 channels, but each network spreads across about 5 of them. Networks that overlap have to take turns talking, which slows everyone down.',
      'Channels 1, 6 and 11 are the only ones that don’t overlap each other, so they are usually the best picks.',
    ],
  },
  spectrum: {
    title: 'Spectrum graph',
    body: [
      'Each hump is one network. Its width is the slice of radio space it uses, and its height is how loud it is at your laptop.',
      'Humps that overlap yours are competing with your WiFi for airtime.',
    ],
  },
  recommendation: {
    title: 'Recommendation',
    body: [
      'WaveSight scores each channel by how many neighbours overlap it and how loud they are, then suggests the quietest of 1, 6 and 11.',
      'Changing the channel is safe. Your devices reconnect by themselves within a few seconds.',
    ],
  },
  congestion: {
    title: 'Congestion by channel',
    body: ['Taller bars mean more competition on that channel. Neighbours that are louder at your laptop count for more.'],
  },
  allNetworks: {
    title: 'All networks',
    body: [
      ['BSSID: the unique hardware address of each router', 'Standard: the WiFi generation, like 802.11n (WiFi 4) or 802.11ax (WiFi 6); newer is faster', 'Security: how the network is protected; WPA2 or WPA3 is good'],
    ],
  },

  // ------------------------------------------------------------ tower
  tower: {
    title: '4G Tower',
    body: [
      'If your home internet comes from a 4G router, it connects the same way a phone does: over 4G to a nearby cell tower, on any carrier.',
      'This page shows what the router sees on that link. On home 4G, most slowdowns come from here rather than from WiFi.',
      'It works with Huawei 4G routers (B310, B311, B315, B525, B535, E5 pocket WiFi and similar). Fibre, cable and DSL connections don’t have a tower, so this page won’t apply to them.',
    ],
  },
  rsrp: {
    title: 'RSRP: signal power',
    body: [
      'How strong the tower’s signal is at your router, in dBm. Closer to zero is stronger.',
      ['-80 or better: excellent', '-80 to -90: good', '-90 to -100: fair', '-100 to -110: weak', 'Below -110: very weak'],
      'Walls, distance and trees all reduce it. Raising the router or moving it near a window usually helps.',
    ],
  },
  sinr: {
    title: 'SINR: signal clarity',
    body: [
      'How clear the tower’s signal is compared with background noise and interference from other towers. Think of hearing one voice in a noisy room.',
      ['20 or more: excellent', '13 to 20: good', '0 to 13: fair, speeds start to drop', 'Below 0: poor'],
      'SINR affects your speed more than RSRP does.',
    ],
  },
  rsrq: {
    title: 'RSRQ: signal quality',
    body: [
      'Combines signal strength with how busy the tower is. If RSRP is good but RSRQ is poor, the tower is crowded.',
      ['-10 or better: excellent', '-10 to -15: good', '-15 to -20: fair', 'Below -20: poor'],
    ],
  },
  traffic4g: {
    title: '4G traffic now',
    body: ['How much data the whole household is moving through the router right now, and how long the router has stayed connected without dropping.'],
  },
  signalCharts: {
    title: 'Signal over time',
    body: [
      'Use these charts to find the best spot for your router. Move it, wait about 30 seconds, and note the lines. The spot with the highest lines wins.',
    ],
  },
  servingCell: {
    title: 'Serving cell',
    body: [
      'The specific tower and antenna your router is connected to.',
      ['eNB ID: identifies the tower', 'Sector: which of the tower’s antennas faces you (most towers have 3)', 'MCC-MNC: the country and carrier codes (for example 413 is Sri Lanka, 310 to 316 is the US, 404 and 405 are India)'],
    ],
  },
  towerDistance: {
    title: 'How far is the tower?',
    body: [
      'Radio signals weaken in a predictable way with distance, so WaveSight can estimate how far away the tower is from your RSRP.',
      'Buildings, trees and hills weaken the signal too, so it shows a range instead of one exact number.',
    ],
  },
  locate: {
    title: 'Locate the tower',
    body: [
      'OpenCelliD is a free public map of cell towers built by volunteers. With a free API key, WaveSight looks up your tower’s ID and shows where it is.',
      'Knowing the direction helps: put your router on the side of your home that faces the tower.',
    ],
  },
  advice: {
    title: 'What this means for you',
    body: ['Suggestions based on your live 4G readings. They update as the signal changes.'],
  },

  // ------------------------------------------------------------ usage
  usage: {
    title: 'Data usage',
    body: [
      'Whole-home numbers come from your router and include every device in your home. Most routers share them through UPnP; Huawei 4G routers through their own API.',
      'Laptop numbers are counted by WaveSight and only include this computer while the app is running.',
    ],
  },
  month: {
    title: 'This month',
    body: [
      'Total data your router has used since its monthly counter reset. Enter your plan size to see how much is left.',
      '“Projected month” estimates your total by the end of the month if you keep using data at the current daily average.',
    ],
  },
  householdDay: {
    title: 'Whole home per day',
    body: [
      'Daily totals for every device on your network, worked out from the router’s traffic counters.',
      'Huawei 4G routers keep their own totals. Other routers share a live counter through UPnP, a standard feature most home routers have, so WaveSight adds up the days itself while it’s open.',
    ],
  },
  laptopDay: {
    title: 'This laptop per day',
    body: ['Data used by this computer only, counted by WaveSight while it is open.'],
  },
  rightNow: {
    title: 'Right now',
    body: ['Live transfer rates. Kbps and Mbps are kilobits and megabits per second. Divide by 8 to get kilobytes or megabytes per second.'],
  },

  discovery: {
    title: 'Device discovery',
    body: [
      'To show which devices are on a network, WaveSight sends a tiny message to every address on it every 20 seconds and sees who answers.',
      'On your own network that’s harmless. On university, work or café networks those addresses belong to other people, and IT teams often treat this as “network scanning”, which their rules usually forbid.',
      'So WaveSight asks before checking each new network, never checks networks that use public addresses, and you can switch it off completely here.',
    ],
  },

  // ------------------------------------------------------------ settings
  settings: {
    title: 'Settings',
    body: ['Everything here is saved on this PC only. Nothing is uploaded anywhere.'],
  },
  appearance: {
    title: 'Appearance',
    body: [
      'Auto follows your Windows light or dark setting.',
      'In light mode, warm white is a calm cream background. Soft white is named after soft-white light bulbs: a golden, slightly orange glow that is easy on the eyes at night.',
    ],
  },
} satisfies Record<string, HelpEntry>;

export type HelpKey = keyof typeof HELP;
