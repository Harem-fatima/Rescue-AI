# RESCUE AI — Faisalabad Emergency Response Command

A cinematic, futuristic desktop application for coordinating emergency response in **Faisalabad, Pakistan** — built around **your existing, untouched C++ backend**. Open the solution in Visual Studio 2022, press **F5**, and the full command centre comes alive: cinematic intro, live 3D digital twin, incident management, priority dispatch, shortest-path routing, radar, command centre mode, analytics and a persistent audio engine.

> **Non-negotiable honoured:** nothing in `Backend/` was modified, rewritten, deleted or replaced. The original `.cpp`/`.h` files are compiled verbatim into the solution (twice — see architecture). No algorithm was duplicated or re-implemented anywhere else, including JavaScript.

---

## 1 · Quick start (Visual Studio 2022)

**Prerequisites**

| Requirement | Notes |
|---|---|
| Visual Studio 2022 (17.8+) | With **“Desktop development with C++”** and **“.NET desktop development”** workloads |
| Windows 10 / 11 x64 | |
| .NET 8 SDK (VS-integrated) | Ships with VS2022 17.8+; the app targets `net8.0-windows` (x64) |
| WebView2 Runtime (Evergreen) | Pre-installed on Windows 10/11. If missing: https://developer.microsoft.com/microsoft-edge/webview2/ |
| Internet (optional) | Only for OpenStreetMap tile imagery. Without it the app falls back to a fully offline holographic grid (or force it in **Settings → Map imagery**) |

**Run it**

1. Open **`RescueAI.sln`** in Visual Studio 2022.
2. Solution contains: `RescueAI.App` (WPF + WebView2, **startup project**), `RescueAI.Bridge` (C++ DLL), `RescueAI.Console` (the original console app, unchanged).
3. Select **x64 | Debug** (or Release) — the solution is x64-only.
4. Press **F5**. The cinematic intro plays; click **SKIP INTRO** if you’ve seen it (it auto-skips for the rest of the session).

> The WPF project references the C++ bridge project, builds it first, and copies `RescueAI.Bridge.dll` next to the executable automatically. The web frontend is bundled beside the exe and served to WebView2 through a virtual host mapping (`https://rescue.ai/`), so no local web server is needed and **file:// quirks are avoided entirely**.

**First build notes**

- `Microsoft.Web.WebView2` is referenced as `Version="1.0.*"` — NuGet will restore the latest 1.0.x on first build (needs internet **once**).
- `RescueAI.Console` can be set as startup project any time to run the original text-menu program — it behaves exactly as before.

---

## 2 · Solution layout

```
RescueAI.sln
├─ Backend/                       ← YOUR CODE, BYTE-IDENTICAL (console app)
│   ├─ main.cpp  RescueAI.{h,cpp}  EmergencyQueue.{h,cpp}  Helpers.cpp
│   ├─ Emergency.h  CityGraph.h
│   └─ x64/Debug/                 ← pre-existing build artifacts (untouched)
│
├─ Bridge/
│   ├─ RescueAI.Bridge/           ← NEW: native bridge (the only new C++)
│   │   ├─ RescueAI.Bridge.cpp       wraps the backend via extern "C" → JSON
│   │   └─ RescueAI.Bridge.vcxproj   compiles backend sources + bridge
│   └─ RescueAI.Console/          ← NEW: builds the original console app
│
├─ Frontend/
│   ├─ RescueAI.App/              ← NEW: C# WPF + WebView2 host (title bar, P/Invoke)
│   └─ Web/                       ← NEW: HTML/CSS/JS frontend (CesiumJS vendored)
│       ├─ index.html  css/rescue.css
│       ├─ js/                     (intro, bridge client, citymap, modules…)
│       ├─ vendor/cesium/          (CesiumJS 1.147, local — works offline)
│       └─ assets/                 (AI-generated emblem)
│
├─ README.md / .gitignore / RescueAI.sln
```

---

## 3 · Architecture & backend integration

```
┌─────────────── Web frontend (WebView2) ───────────────┐
│  CesiumJS digital twin · modules · audio · canvas FX  │
│     ↑ JSON over window.chrome.webview.postMessage     │
├───────────────────────────────────────────────────────┤
│  RescueAI.App (C# WPF)                                │
│   · WebView2 host, custom title bar, virtual host     │
│   · BridgeDispatcher → P/Invoke (UTF-8 JSON in/out)   │
├───────────────────────────────────────────────────────┤
│  RescueAI.Bridge.dll (C++)                            │
│   · #define private public (compile-time only)         │
│   · cin/cout stream interposition to drive            │
│     interactive backend functions                       │
│   · Calls YOUR code: dijkstra(), assignTeamToReport(), │
│     processHighestPriority(), completeEmergency(), …    │
│   · Adds a session activity log + team OFFLINE flag    │
├───────────────────────────────────────────────────────┤
│  Backend/  →  reports[100] · teams[20] · max-heap ·    │
│               FIFO queue · adjacency-list graph        │
└────────────────────────────────────────────────────────┘
```

**How the bridge reaches private members without touching the backend**
`RescueAI.Bridge.cpp` includes the backend headers *after* `#define private public` and `#undef`s it immediately after. Access specifiers in C++ only constrain compilation, never layout — so class layout is identical and linking against the backend TUs is safe. Interactive functions (`addEmergency`, `addTeam`, `completeEmergency`) are driven by swapping the `cin` stream buffer with a `stringstream` and capturing `cout` the same way — the exact same code path the console app uses, just fed programmatically.

**Bridge-owned additions (new code, never edits algorithms)**
- Session activity log (drives Recent Activity / Dispatch History / timelines)
- Team **OFFLINE** flag (sets `team.available = false`, which is all the backend needs to skip auto-assignment)
- Edit / remove of **teams** (array surgery; refused while the team is on an assignment)
- Edit / cancel of **Pending** incidents only (removes the queue entry, re-enqueues on edit, calls the backend’s own `rebuildHeap()`)

**Not implemented because the backend has no such concept** — shown honestly in the UI instead of faked:
- Response time statistics (reports carry no timestamps)
- Team members & vehicles (not in `struct RescueTeam`) — offered as clearly-labelled *local notes* stored in the WebView2 profile
- Route comparison beyond Dijkstra
- `processHighestPriority` manual team override (the backend always assigns the nearest team — the UI shows you the exact per-team Dijkstra distances **before** you confirm dispatch)

---

## 4 · Feature map

| # | Requirement | Where |
|---|---|---|
| 1 | Cinematic intro (sphere → iris door → RESCUE → tagline) + skip + session memory | `js/intro.js`, `#intro-*` in `index.html` |
| 2 | 3D Faisalabad digital twin — real coordinates, roads, glowing network, procedural 3D masses | `js/citymap.js`, CesiumJS |
| 3 | CITY SCANNING MODE — sweeping beam curtain, building illumination, HUD | `RAMap.setScan`, `#btn-scan-mode` |
| 4 | Module 1 · Rescue Units (add/edit/remove/offline/details, utilization) | `js/units.js` |
| 5 | Module 2 · Incident Management (register/edit/assign/cancel/complete, history) | `js/incidents.js` |
| 6 | Module 3 · Shortest Path (Dijkstra via bridge, glowing route, BFS/DFS output verbatim) | `js/routeplanner.js` |
| 7 | Module 4 · Dispatch Centre (5-step flow, previewed backend comparison, animated vehicle) | `js/dispatch.js` |
| 8 | Command Centre — fullscreen live overview, map-click incident dossiers | `js/command.js` |
| 9 | Emergency Radar — canvas polar sweep, severity blips, range/bearing readout | `js/radar.js` |
| 10 | Notifications — fire only on real backend events, alert sound, severity ≥ 4 priority, dispatch shortcut | `js/ui.js`, `js/state.js` |
| 11 | Analytics — computed live from backend state; response time shown as *not tracked* | `js/analytics.js` |
| 12 | Sound — synthesised Web Audio (music, clicks, dispatch confirm, siren, alerts), mixer + mute, persisted | `js/audio.js` |
| 13 | Search, filters, confirm dialogs, empty states, loading spinners, keyboard shortcuts (`/`, `Esc`, `Ctrl+1..9`, `Ctrl+M`, `Ctrl+S`) | everywhere |

---

## 5 · Data provenance & honesty (please read)

| Data | Status |
|---|---|
| Emergencies, teams, heap, queue, assignments | **Real** — your in-memory C++ backend, re-created per app session |
| City graph (8 nodes, 11 two-way roads, distances) | **Simulated** — taken verbatim from `buildCityNetwork()`, drawn at approximate real coordinates |
| Node coordinates | Approximate real-world Faisalabad positions, hand-placed; city is labelled as having a simulated network |
| Map imagery | **Real** OpenStreetMap tiles (© OpenStreetMap contributors) when online; automatic/offline holographic grid otherwise |
| 3D building masses | **Simulated** — procedural heights around the nodes; not survey/GIS models |
| Vehicle movement, scan beam, radar sweep | **Simulated** along backend-computed routes |
| Audio | Synthesised in-app (no audio files ship except imagery assets) |
| Demo scenario (Settings → LOAD DEMO) | Registers 3 sample incidents through the **real** backend, marked as DEMO; never loaded automatically |
| Toasts/notifications | Fire only from real backend events — never on a timer |

In-memory only: closing the app resets reports to the four default teams (Alpha/Bravo/Charlie/Delta) — that is the backend’s original design.

---

## 6 · Keyboard shortcuts

`Ctrl+1…9` switch modules · `/` focus search · `Esc` close dialog / exit Command Centre · `Ctrl+M` mute · `Ctrl+S` re-sync from backend.

---

## 7 · Troubleshooting

- **Title bar LED shows BACKEND OFFLINE / the app shows “Backend bridge not detected”** — you’re not running via the desktop host, or `RescueAI.Bridge.dll` wasn’t copied. Rebuild Solution (F5); the DLL copies automatically next to `RescueAI.exe`.
- **Map is a dark grid with no roads** — OpenStreetMap unreachable; the offline grid kicked in (see Settings → Map imagery).
- **“Solution platforms” mismatch** — build `x64`, not Win32.
- **NuGet can’t restore WebView2** — restore once with internet, or pin an existing `1.0.x` in `RescueAI.App.csproj`.
- **Intro doesn’t play again** — it’s per-session by design; replay via **Settings → REPLAY INTRO**.
- **VS2022 is older than 17.8** — set the app’s target framework to `net6.0-windows` (works identically) or update VS.

---

## 8 · Licenses & credits

- **CesiumJS 1.147** — Apache-2.0 (`Frontend/Web/vendor/cesium/LICENSE.md`)
- **OpenStreetMap** — © OpenStreetMap contributors, ODbL (tiles), CC-BY-SA (style) — attribution kept visible in the map corner
- Emblem artwork — AI-generated for this project
- C++ backend — original work of the project author; compiled unmodified
