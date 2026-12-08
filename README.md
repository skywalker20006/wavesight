<div align="center">

<img src="build/icon.png" width="96" alt="WaveSight icon" />

# WaveSight

**See what your WiFi sees.** A Windows app that shows what's really happening between your laptop, your router and the internet, and tells you in plain words what's slowing you down.

[**Download for Windows**](../../releases/latest) · [Features](#features) · [Privacy](#privacy-and-safety) · [Build from source](#build-from-source)

<img src="docs/screenshots/overview-dark.png" alt="WaveSight overview: bottleneck check, WiFi signal gauge, latency and throughput charts" width="900" />

</div>

## Features

### Bottleneck check
WaveSight times every hop of your connection once a second (laptop to router, router to internet) and tells you whether the problem is your WiFi, your internet connection, or both. Works with fibre, cable, DSL and 4G home internet.

### WiFi Vision
A live radar of every WiFi network your laptop can hear, placed by signal strength, with networks that clash with your channel highlighted. Devices connected to your router circle around it, and a motion sense feature watches for the signal wobble people cause when they walk past.

<img src="docs/screenshots/radar.png" alt="WiFi radar with nearby networks and connected devices" width="900" />

### Room simulation in 2D and 3D
Draw your home's walls, pick what they're made of, and see how your router's signal fills each room. The model is tuned with your laptop's real signal reading. Drag the router around, or let **Find best router spot** try every position for you. Keep as many floor plans as you like, with undo and redo.

<img src="docs/screenshots/room.png" alt="Room simulation with a 2D floor plan heat map and a 3D view" width="900" />

### Speed test
Real download, upload, ping and jitter against the nearest Cloudflare server. Choose Lite (about 13 MB), Standard or Full, and see your average speed by time of day to spot busy hours.

<img src="docs/screenshots/speed.png" alt="Speed test gauge, time of day chart and history" width="900" />

### Channels and interference
A spectrum graph of every nearby network, a congestion score for each channel, and a recommendation for the quietest channel with steps to change it on your router.

<img src="docs/screenshots/channels.png" alt="Channel spectrum, recommendation and congestion chart" width="900" />

### 4G tower stats
If your home internet comes from a Huawei 4G router (B310, B311, B315, B525, B535, E5 and similar, on any carrier), WaveSight reads RSRP, SINR and RSRQ live, identifies the tower and sector you're connected to, estimates its distance, and can look up its location on OpenCelliD. No router password needed.

<img src="docs/screenshots/tower.png" alt="4G tower page with signal readings, charts and serving cell details" width="900" />

### Data usage
Whole-home usage for every device on your network, with a monthly plan tracker and projection, plus this laptop's own daily usage. Works with most home routers through UPnP, and with Huawei 4G routers directly.

<img src="docs/screenshots/usage.png" alt="Data usage with monthly plan ring and daily charts" width="900" />

### Made for everyone
- A guided tour on first launch, which you can replay from Settings
- A **?** button on every page and card that explains the jargon in plain language
- Light and dark themes, with a choice of warm white or soft (golden) white in light mode

<img src="docs/screenshots/overview-light.png" alt="WaveSight overview in light mode" width="900" />

> Screenshots use made-up demo data. Network names, addresses and tower IDs shown are fictional.

## Download and install

1. Download **WaveSight-Setup-x.y.z.exe** from the [latest release](../../releases/latest).
2. Run it. Windows SmartScreen may say it "protected your PC" because the app isn't code-signed yet. Click **More info**, then **Run anyway**.
3. Pick where to install and you're done. No admin rights needed.

**Requirements**
- Windows 10 or 11, 64-bit, with WiFi
- **Location services** turned on (Windows requires this for any app to read WiFi details). WaveSight shows a shortcut if it's off.

## Privacy and safety

- **No accounts, no cloud, no analytics.** Everything is stored on your PC in `%APPDATA%\wavesight`.
- **Read-only router access.** WaveSight never changes router settings and never asks for your router password.
- **What leaves your PC:** speed test traffic and a once-a-second ping to Cloudflare (`1.1.1.1`, changeable in Settings), and, only if you add an OpenCelliD key and press the button, your tower's cell ID.
- **Device discovery asks first.** Listing devices means checking every address on a network, which is fine at home but often against the rules on university, work or public networks. WaveSight asks once per network, never checks networks that use public addresses, and can be switched off entirely in **Settings → Device discovery**.
- **Light on data.** Background monitoring uses well under 1 MB a day. Speed tests show their data cost before you start.

## Build from source

You need [Node.js](https://nodejs.org/) 20 or newer.

```powershell
npm install
npm run dev        # run with hot reload
npm start          # build and run
npm run dist       # build the Windows installer into release/
npm run preview:web   # UI only, in a browser, with demo data
```

### How it works

| Part | Where | What it does |
|---|---|---|
| WiFi readings | `electron/lib/wlan.ps1`, `wifi.cjs` | Reads the Windows Native WiFi API (`wlanapi.dll`) through a small long-running helper, so it works in any Windows language. Falls back to `netsh` if needed. |
| Network checks | `electron/lib/net.cjs` | Gateway, ping, traffic counters and device discovery |
| 4G router | `electron/lib/router.cjs` | Read-only client for Huawei HiLink routers |
| Whole-home usage | `electron/lib/upnp.cjs` | Reads the standard UPnP traffic counters from most other routers |
| Speed test | `electron/lib/speedtest.cjs` | Cloudflare speed endpoints with data and time limits |
| Interface | `src/` | React + three.js. Pages in `src/pages`, radar and room simulation in `src/vision` |

## Licence

[MIT](LICENSE). WaveSight is provided as is, without warranty. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the open-source software and data it uses.

WaveSight is not affiliated with Huawei, Cloudflare, OpenCelliD or any mobile carrier.
