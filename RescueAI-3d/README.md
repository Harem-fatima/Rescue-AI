# RescueAI: 3D Emergency Operations Centre

A C++ emergency-response backend (max-heap priority queue, linked-list arrival queue, Dijkstra routing, team assignment)
with a full-screen 3D command-centre interface for Faisalabad.

## Run it
1. Build and run the C++ project in `backend/` (Visual Studio: open the solution and press **F5**). It serves the frontend itself.
2. Open **http://localhost:8080** (the program may open it for you).
3. The map tiles (OpenFreeMap) and street routing (OSRM) need an internet connection.

Do not open `frontend/index.html` as a file; it must be served by the C++ program.

## What you see
The 3D city fills the screen. Everything else floats at the edges, stays compact, and expands on hover or click.

| Corner | Contents |
|---|---|
| Top bar | RescueAI, live operational status, current time, C++ backend status (with latency), search, Command button |
| Top left | Active emergencies: count, severity dots, priority list ranked by the C++ heap, `+` to register |
| Top right | Day / Evening / Night, sound toggle, settings (lighting slider, volume, simulation speed, layers) |
| Bottom left | Rescue units, active missions with live progress and ETA, Mission View / Follow buttons |
| Bottom right | Radar overview (real locations, roads, incidents, units, routes), camera modes, map controls |

**Command** opens the full command centre on demand: Overview and statistics, Incidents (max-heap, linked-list queue, filters),
Units, Routes (Dijkstra planner, BFS/DFS explorer), Timeline, and Simulation tools.

### Emergencies on the map
A pin drops at the incident, the ground blinks with a soft red footprint, radar rings expand and a faint beacon rises.
Severity 1 to 5 uses a colour ramp (amber to crimson), a number tag, more rings and faster pulsing. Hover or select a pin for ID, severity,
type, location and description. Pins that would overlap fan out with a dashed tether to the true spot. Once a unit is assigned the alarm calms; on scene it settles to a low glow.

### Dispatch and Mission View
**Dispatch** calls the C++ backend, which compares every free team with Dijkstra and sends the nearest. The 3D vehicle then drives the
road geometry for that Dijkstra path (the stops come from C++, the street shape between them from OSRM), with rounded corners, body roll, headlights and emergency lights that wash the road.
On arrival the backend is told (`arrived`), and the incident is resolved (`resolved`) automatically or with the Resolve button.

Select an incident and choose **Mission view** (or press `M`). Camera modes: **Follow**, **Street**, **Aerial**, **Top-down**, or **Free**.
On a pending incident, Mission View orbits the scene and switches to the vehicle the moment you dispatch. Esc exits. Dragging the map hands you free control.

### Sound
All audio is synthesised live (Web Audio): there are no sound files, so nothing to license and no paths to break.
A siren plays only while a unit is driving to an incident, one voice at a time, louder when the camera is near it. New emergencies get a short quiet
notification (urgent only for severity 4 and 5). Separate cues for dispatch, arrival and resolution. One global toggle plus volume. Browsers keep audio locked until your first click or key press.

## What is real and what is simulated
- **Real (C++ backend):** every report, both queues, the heap, Dijkstra paths and distances, team assignment, statuses, the event log.
- **Demo tools:** scenarios and the live feed invent incidents and send them to the real backend. They are tagged `[SIM]` inside the report description and shown with a SIM badge, even after reload. Autopilot and auto-resolve are also demo settings (Command > Simulation).
- **Visual only:** vehicles drive faster than real life (the real-world ETA is shown next to it), on-scene work time, and the **ambient traffic**, which is decorative cars that are not backend data (switch off in Settings > Layers).
- Shadows are an approximation (translucent offset footprints); MapLibre cannot cast real shadows. Building heights come from OpenStreetMap, so areas without height data look uniformly low.
- The backend knows 8 places. Emergencies sit at or near those places, offset a few metres so several at one place stay separate.
- There is no weather data source, so there are no weather controls.

## Layout
- `backend/`: C++ (unchanged)
- `frontend/js/main.js`: controller (state polling, dispatch, trips, camera, audio hooks)
- `frontend/js/hud.js`, `ui.js`: corner widgets, inspector, mission HUD, command-centre tabs
- `frontend/js/camera.js`: camera director (Mission View modes)
- `frontend/js/scene3d.js`, `vehicles.js`, `effects.js`: three.js layer (vehicles, incident effects, ambient traffic)
- `frontend/js/mapstyle.js`: map style, day / evening / night palettes, night street glow, shadows
- `frontend/js/audio.js`, `minimap.js`: sound engine, radar
- `frontend/data/`: locations and demo scenarios

## Version 2 additions (everything above still works)

**Look:** a blue "digital twin" city: deep-navy ground, glowing cyan streets and building outlines, blue glass panels. Day, Evening and Night keep the same blue identity; red and orange are reserved for emergencies. The app starts at night.

**Cinematic intro:** an energy ball races through a glowing tunnel, becomes a ring that opens like doors, RESCUE appears, then "Every Second Matters. Every Life Counts.", then a flash into the system. Click **Enter system** (this click also satisfies the browser's audio rule). **Skip intro** is always visible; tick "Skip the intro next time", or switch it off or replay it under Settings.

**Main navigation (bottom dock):**
| Section | What it does |
|---|---|
| Rescue Units | All teams with ID, base, live status (Available or Busy), assigned incidents, jobs done, crew and vehicle. **Add new team** goes to the backend. Crew and vehicle notes are saved in this browser only (the backend has no such fields). |
| Incidents | Register, filter by type, status and severity, view history, dispatch, resolve. Critical incidents trigger a soft red edge pulse, a klaxon alert and a notification. |
| Shortest Path | Pick start and destination (or click an active incident) and get the route from the C++ Dijkstra function, drawn as a glowing blue line with distance and an estimated time at an assumed speed. |
| Dispatch Centre | 1) choose an incident, 2) see every team's real Dijkstra distance to it, 3) dispatch, then watch missions and the dispatch history. |
| Analytics | Totals, resolution rate, fleet utilisation, team utilisation, response times that the backend records. |
| Scan city | A blue beam sweeps the city and lights up buildings it passes (also in Settings). |

**Sound:** one engine for the whole app. Background cinematic music keeps playing across every panel (music volume, effects volume, master volume and a music switch in Settings, plus the speaker button). Click sounds, critical alert (music ducks under it, one alert at a time), dispatch, arrival and resolved cues, siren, and an engine hum for the vehicle the camera is on. All synthesised in the browser, so there are no sound files to license or lose.

**Notifications:** the bell keeps a list of new emergencies, dispatches, arrivals and resolutions.

**Settings:** audio, scanning mode, reduce animation, intro on startup and replay, simulation speed, layers and an About note.

### What the backend does not support (so the interface does not pretend to)
- Choosing which team to dispatch: the C++ code always sends the nearest available team. The Dispatch Centre shows who that will be and why.
- Editing, removing or setting teams offline, and team members or vehicles: no such functions or fields. Crew and vehicle notes are local to the browser and labelled so.
- Comparing several routes between the same two places: the backend returns one shortest path. The Dispatch Centre compares teams instead.
- Live vehicle tracking: movement is a simulation along the backend's route.

## Fixed in this version
- The 3D layer used a MapLibre matrix that is wrong for the bundled MapLibre 5.24, so vehicles, incident effects and ambient traffic were drawn off-screen. It now uses `defaultProjectionData.mainMatrix`.
- Dispatch could start the same trip twice (a race with the polling restore); the event log showed `enroute` twice.
- Panels rebuilt their DOM on every poll, which could swallow a click; unchanged HTML is now skipped.
