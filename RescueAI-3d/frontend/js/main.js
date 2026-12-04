// RescueAI front-end controller: boots the 3D city, talks to the C++ backend, runs vehicle movement, camera and audio.
import { api, BackendDown } from './api.js';
import { TYPES, SIM, SIM_TAG, DEFAULT_UNIT, SEV_COLORS, SEV_LABELS } from './config.js';
import { ICON } from './icons.js';
import { Frame, makePolyline, sampleAt, curvatureAhead, angleLerp, headingToCompassDeg, snapToRoad, roadRoute, roundCorners, dist } from './geo.js';
import { paletteAt, buildStyle, applyTheme, PRESET_HOURS } from './mapstyle.js';
import { Scene3D } from './scene3d.js';
import { CameraDirector, CAM_MODES } from './camera.js';
import { Radar } from './minimap.js';
import { sound } from './audio.js';
import * as UI from './ui.js';
import * as HUD from './hud.js';
import { playIntro, introEnabled, setIntroEnabled } from './intro.js';

const $ = (s) => document.querySelector(s);
const app = {
  s: null, nodes: [], scenarios: [], scnId: 'briefing', section: null, sel: null, mission: null,
  filters: { tab: 'priority', type: null, status: 'all', q: '', ev: 'all' },
  units: new Map(), trips: new Map(), incMarkers: new Map(), nodeMarkers: [], knownIds: null,
  opts: { live: false, autopilot: false, autoResolve: true }, speed: 1, hour: 22.6, cycle: false,
  preview: null, trav: null, rt: { from: 0, to: 5 }, tv: { start: 0 }, lastAssign: null, lastTrace: [],
  starting: new Set(), modal: null, scenarioRun: null, routeSource: 'OSRM road geometry', realKmh: SIM.realKmh, orbit: false, randomDesc: {}, pingMs: null, roster: loadRoster(), dsp: { incident: null, team: null }, distCache: new Map(), notes: [], unread: 0, scan: false, reduced: false
};
let map, frame, scene, locData, cam, radar;
const busy = new Set();
let liveTimer = 8, autoTimer = 2, lastLive = 0, lastRoutes = 0, lastRadar = 0, lastDecl = 0, lastSiren = 0, pollBusy = false, lastHour = -1, lastMissionSig = '';

// ---------------------------------------------------------------- local roster (crew and vehicle notes: browser only, not in the C++ backend)
function loadRoster() { try { return JSON.parse(localStorage.getItem('rescueai.roster') || '{}') || {}; } catch (e) { return {}; } }
app.rosterOf = (id) => { const r = app.roster[id] || {}; return { members: Array.isArray(r.members) ? r.members : [], vehicle: r.vehicle || '', plate: r.plate || '', contact: r.contact || '' }; };
function saveRoster(id, data) { app.roster[id] = data; try { localStorage.setItem('rescueai.roster', JSON.stringify(app.roster)); } catch (e) { /* storage unavailable */ } }

// ---------------------------------------------------------------- notifications (bell panel + toast + critical edge pulse)
function notify(kind, text, sev = 0) {
  app.notes.unshift({ t: Date.now(), kind, text, sev, read: false, id: sev }); if (app.notes.length > 40) app.notes.pop();
  if (!$('#notif-panel').hidden) { renderNotif(); app.notes[0].read = true; } else { app.unread++; renderBell(true); }
  toast(text, kind === 'crit' ? 'warn' : kind === 'warn' ? 'warn' : '');
  if (kind === 'crit' && !app.reduced) { const e = $('#alert-edge'); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); }
}
function renderBell(ring = false) {
  const b = $('#bell'); b.innerHTML = ICON.bell + (app.unread ? `<span class="badge num">${app.unread > 9 ? '9+' : app.unread}</span>` : '');
  if (ring) { b.classList.remove('ring'); void b.offsetWidth; b.classList.add('ring'); }
}
function renderNotif() {
  const el = $('#notif-panel'), ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? s + ' s' : Math.round(s / 60) + ' min'; };
  el.innerHTML = `<div class="np-h"><span>Notifications</span><button class="btn sm" data-act="clear-notes">Clear</button></div>` + (app.notes.length ? app.notes.map(n => `<div class="np ${n.kind}" ${n.reportId ? `data-act="select-incident" data-id="${n.reportId}"` : ''}><i></i><span>${UI.esc(n.text)}</span><time>${ago(n.t)}</time></div>`).join('') : '<div class="np-empty">No notifications yet. New emergencies, dispatches and resolutions appear here.</div>');
}

// ---------------------------------------------------------------- scanning mode: a blue beam sweeps the city and lights up buildings
const SCAN = { period: 13, trail: 230, lastFilter: 0, start: 0, sweeps: 0 };
function setupScan() {
  try {
    map.addLayer({ id: 'bldg-scan', type: 'fill-extrusion', source: 'om', 'source-layer': 'building', minzoom: 12.5, filter: ['==', ['get', 'render_height'], -1], paint: { 'fill-extrusion-color': '#8ff3ff', 'fill-extrusion-height': ['max', ['coalesce', ['get', 'render_height'], 6], 5], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.96 } }, 'label-road');
    app.scanReady = true;
  } catch (e) { console.warn('scan highlight layer unavailable', e); app.scanReady = false; }
}
function setScan(on) {
  if (on && app.reduced) { toast('Reduce animation is on, so scanning mode is off.', 'warn'); on = false; }
  app.scan = on; $('#scan-btn').classList.toggle('on', on); $('#scan-on').checked = on;
  if (on) { SCAN.start = performance.now(); SCAN.sweeps = 0; sound.scan(); toast('Scanning mode on: a blue beam is sweeping the city.'); }
  else { scene.setScan(false); if (app.scanReady) { try { map.setFilter('bldg-scan', ['==', ['get', 'render_height'], -1]); } catch (e) { /* ignore */ } } }
}
function updateScan(now) {
  const c = map.getCenter(), cl = frame.toLocal(c.lng, c.lat), W = map.getCanvas().clientWidth || 1200, mpp = 66800 / Math.pow(2, map.getZoom());
  const R = clamp(W / 2 * mpp * 1.15, 80, 6000), H = R * 2.6, th = -map.getBearing() * Math.PI / 180;   // travel direction = screen right
  const k = ((now - SCAN.start) / 1000 / SCAN.period), sweep = Math.floor(k), s = -R + (k - sweep) * 2 * R;
  if (sweep !== SCAN.sweeps) { SCAN.sweeps = sweep; sound.scan(); }
  const dx = Math.cos(th), dy = Math.sin(th), nx = -dy, ny = dx, bx = cl.x + dx * s, by = cl.y + dy * s;
  scene.setScan(true, bx, by, th + Math.PI / 2, H, clamp(R * 0.18, 60, 400));
  if (app.scanReady && now - SCAN.lastFilter > 250) {   // building highlight: everything the beam has just passed (distance to a line behind the beam)
    SCAN.lastFilter = now; const mid = SCAN.trail / 2 + 6, line = { type: 'LineString', coordinates: [lngLat({ x: bx - dx * mid + nx * H, y: by - dy * mid + ny * H }), lngLat({ x: bx - dx * mid - nx * H, y: by - dy * mid - ny * H })] };
    try { map.setFilter('bldg-scan', ['<=', ['distance', line], SCAN.trail / 2]); } catch (e) { app.scanReady = false; console.warn('scan filter failed', e); }
  }
}

// ---------------------------------------------------------------- helpers
function toast(msg, kind = '') {
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg; $('#toasts').appendChild(el);
  if (kind === 'warn' || kind === 'err') sound.warn();
  setTimeout(() => { el.style.transition = 'opacity .4s'; el.style.opacity = 0; setTimeout(() => el.remove(), 400); }, 4600);
  while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
}
function setStep(text, pct) { $('#loading-step').textContent = text; if (pct) $('#loading-fill').style.width = pct + '%'; }
function showBootError(html) { const e = $('#loading-error'); e.hidden = false; e.innerHTML = html + '<br><button class="btn" onclick="location.reload()">Try again</button>'; }
function setStatus(ok, text) { const s = $('#backend-status'); s.className = 'status ' + (ok ? 'ok' : 'bad'); s.querySelector('span').textContent = text; }
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const adiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const node = (i) => app.nodes[i];
const incPos = (r) => { const n = node(r.location).p, a = (r.id * 2.399) % (Math.PI * 2), d = 26 + (r.id % 3) * 9; return { x: n.x + Math.cos(a) * d, y: n.y + Math.sin(a) * d }; };
function parkPos(team) {
  const same = app.s.teams.filter(t => t.location === team.location).sort((a, b) => a.id - b.id);
  const slot = Math.max(0, same.findIndex(t => t.id === team.id)), a = 0.6 + slot * 1.25, r = 16 + slot * 3, n = node(team.location).p;
  return { x: n.x + Math.cos(a) * r, y: n.y + Math.sin(a) * r, h: a + Math.PI / 2 };
}
const unitTrip = (id) => { for (const t of app.trips.values()) if (t.teamId === id) return t; return null; };
const lngLat = (p) => frame.toLngLat(p.x, p.y);

app.unitStatusText = (t) => {
  const trip = unitTrip(t.id);
  if (trip) { const left = Math.max(0, trip.poly.length - trip.s); return trip.phase === 'enroute' ? `En route to E-${trip.reportId} · ${(left / 1000).toFixed(1)} km left` : `On scene at E-${trip.reportId}`; }
  return t.available ? `Available at ${t.locationName}` : `Assigned to E-${t.currentEmergency}`;
};
app.unitPhaseLabel = (r) => { if (r.status !== 'Assigned') return ''; const t = app.trips.get(r.id); return t ? (t.phase === 'enroute' ? 'En route' : 'On scene') : 'Assigned'; };

// ---------------------------------------------------------------- backend state
async function refresh(quiet = false) {
  try {
    const t0 = performance.now(); app.s = await api.state(); app.pingMs = Math.round(performance.now() - t0);
    setStatus(true, `C++ backend · ${app.pingMs} ms`);
  } catch (e) { if (e instanceof BackendDown) { setStatus(false, 'Backend offline'); if (!quiet) toast('Lost connection to the C++ backend. Is Rescue-ai.exe still running?', 'err'); renderTop(); return false; } throw e; }
  syncUnits(); syncIncidents(); renderAll(); restoreTrips();
  return true;
}
async function safe(fn) {
  try { return await fn(); }
  catch (e) { if (e instanceof BackendDown) { setStatus(false, 'Backend offline'); toast('The C++ backend is not responding. Make sure Rescue-ai.exe is running.', 'err'); } else { console.error(e); toast('Something went wrong: ' + (e.message || e), 'err'); } return null; }
}

// ---------------------------------------------------------------- units (vehicles)
function makeUnitMarker(u) {
  const el = document.createElement('div'); el.className = 'mk-veh';
  el.innerHTML = `<div class="tg"><i></i><span></span></div><div class="stem"></div>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); select({ kind: 'unit', id: u.teamId }); });
  u.el = el; u.marker = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -6] }).setLngLat(frame.toLngLat(u.x, u.y)).addTo(map);
}
function syncUnits() {
  for (const t of app.s.teams) {
    let u = app.units.get(t.id);
    if (!u) {
      const p = parkPos(t);
      u = { teamId: t.id, kind: DEFAULT_UNIT[(t.id - 1) % DEFAULT_UNIT.length], x: p.x, y: p.y, h: p.h, v: 0, vPrev: 0, roll: 0, pitch: 0, state: 'idle', trip: null, target: p };
      u.veh = scene.addVehicle(t.id, u.kind); u.veh.setPose(u.x, u.y, u.h); makeUnitMarker(u); app.units.set(t.id, u);
    }
    if (u.state === 'idle') u.target = parkPos(t);
    u.el.querySelector('span').textContent = t.name;
  }
  if (app.s.teams.length < app.units.size) {   // after a reset
    for (const [id, u] of [...app.units]) if (!app.s.teams.find(t => t.id === id)) { scene.removeVehicle(id); u.marker.remove(); app.units.delete(id); }
  }
}
function setUnitKind(u, kind) { if (u.kind === kind) return; u.kind = kind; u.veh = scene.addVehicle(u.teamId, kind); u.veh.setPose(u.x, u.y, u.h); }

// ---------------------------------------------------------------- incidents (pins, ground effects)
function makeIncMarker(r) {
  const t = TYPES[r.typeIndex], c = SEV_COLORS[r.severity - 1], el = document.createElement('div');
  el.className = 'mk-inc s' + r.severity; el.style.setProperty('--c', c); el.style.setProperty('--ca', c + '99'); el.style.setProperty('--spd', (2.6 - r.severity * 0.34).toFixed(2) + 's');
  el.innerHTML = `<i class="ring"></i><i class="ring r2"></i><i class="ring r3"></i><i class="tether"></i>
    <div class="pin"><div class="core">${ICON[t.icon]}</div></div><div class="sevtag">${r.severity}</div>
    <div class="card"><div class="c1"><b>${UI.esc(r.label)}</b><span class="pill s${r.severity}">${UI.esc(SEV_LABELS[r.severity - 1])}</span>${UI.simBadge(r)}</div><div class="c2">${UI.esc(t.name)} · ${UI.esc(r.locationName)}</div><div class="c3">${UI.esc(UI.cleanDesc(r) || 'No description')}</div></div>`;
  el.addEventListener('click', (e) => { e.stopPropagation(); select({ kind: 'incident', id: r.id }); });
  const p = incPos(r), m = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(frame.toLngLat(p.x, p.y)).addTo(map);
  return m;
}
function syncIncidents() {
  const seen = new Set(), first = app.knownIds === null; if (first) app.knownIds = new Set();
  for (const r of app.s.reports) {
    const t = TYPES[r.typeIndex]; seen.add(r.id);
    const recentlyDone = r.status === 'Completed' && (Date.now() / 1000 - r.completedAt) < 10;
    if (r.status === 'Completed' && !recentlyDone) { removeInc(r.id); continue; }
    let m = app.incMarkers.get(r.id);
    if (!m) {
      m = makeIncMarker(r); app.incMarkers.set(r.id, m); const p = incPos(r);
      if (r.status !== 'Completed') scene.addIncident(r.id, r.type, r.severity, SEV_COLORS[r.severity - 1], p.x, p.y);
      if (!first && !app.knownIds.has(r.id) && r.status === 'Pending') { sound.newEmergency(r.severity); notify(r.severity >= 4 ? 'crit' : 'warn', `${r.severity >= 4 ? 'CRITICAL: ' : ''}New emergency ${r.label}: ${t.name}, ${SEV_LABELS[r.severity - 1]}, ${r.locationName}`, r.severity); app.notes[0].reportId = r.id; }
    }
    app.knownIds.add(r.id);
    const el = m.getElement(), trip = app.trips.get(r.id);
    el.classList.toggle('done', r.status === 'Completed'); el.classList.toggle('assigned', r.status === 'Assigned');
    el.classList.toggle('sel', !!(app.sel && app.sel.kind === 'incident' && app.sel.id === r.id));
    el.style.display = (app.filters.type == null || app.filters.type === r.typeIndex) ? '' : 'none';
    scene.setIncidentPhase(r.id, r.status === 'Pending' ? 'pending' : (trip && trip.phase === 'onscene') ? 'onscene' : 'assigned');
    if (r.status === 'Completed') scene.resolveIncident(r.id);
  }
  for (const id of [...app.incMarkers.keys()]) if (!seen.has(id)) removeInc(id);
  setTimeout(() => { if (app.s && app.s.reports.some(r => r.status === 'Completed' && app.incMarkers.has(r.id))) syncIncidents(); }, 10500);
}
function removeInc(id) { const m = app.incMarkers.get(id); if (m) { m.remove(); app.incMarkers.delete(id); } if (scene.fx.has(id)) scene.resolveIncident(id); }

// Pins that would overlap on screen fan out slightly and keep a dashed tether to their true location.
function declutter() {
  const items = [];
  for (const [id, m] of app.incMarkers) { const el = m.getElement(); if (el.style.display === 'none' || el.classList.contains('done')) continue; const r = app.s.reports.find(x => x.id === id); if (!r) continue; const p = map.project(m.getLngLat()); items.push({ m, el, sev: r.severity, id, x: p.x, y: p.y }); }
  items.sort((a, b) => b.sev - a.sev || a.id - b.id);
  const placed = [], cands = [[0, 0]]; for (const rad of [46, 92]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 - Math.PI / 2; cands.push([Math.cos(a) * rad, Math.sin(a) * rad * 0.8]); }
  for (const it of items) {
    let pick = cands[0];
    for (const c of cands) { const px = it.x + c[0], py = it.y + c[1]; if (!placed.some(q => Math.abs(q.x - px) < 40 && Math.abs(q.y - py) < 48)) { pick = c; break; } }
    placed.push({ x: it.x + pick[0], y: it.y + pick[1] });
    const o = it.m._off || [0, 0]; if (Math.abs(o[0] - pick[0]) > 0.5 || Math.abs(o[1] - pick[1]) > 0.5) { it.m._off = pick; it.m.setOffset(pick); }
    const tt = it.el.querySelector('.tether'), len = Math.hypot(pick[0], pick[1]);
    tt.style.width = len + 'px'; tt.style.transform = len ? `rotate(${Math.atan2(-pick[1], -pick[0])}rad)` : 'none';
  }
}

// ---------------------------------------------------------------- dispatch / trips
async function dispatch(id) {
  if (busy.has('d' + id)) return; busy.add('d' + id);
  try {
    const res = await safe(() => api.dispatch(id)); if (!res) return;
    app.lastTrace = res.trace || [];
    if (!res.ok) { toast(res.message || 'Dispatch failed', 'warn'); await refresh(); return; }
    app.lastAssign = res.assignment; sound.dispatched(); app.starting.add(res.assignment.reportId);
    try { await refresh(); await startTrip(res.assignment); } finally { app.starting.delete(res.assignment.reportId); }
    if (!app.mission) select({ kind: 'incident', id }, !cam.tracking); renderAll();
    notify('info', `Team ${res.assignment.teamName} dispatched to E-${id} (${res.assignment.distanceKm} km by Dijkstra)`); app.notes[0].reportId = id;
  } finally { busy.delete('d' + id); }
}
async function dispatchNext() {
  if (busy.has('next')) return; busy.add('next');
  try {
    const res = await safe(() => api.dispatchNext()); if (!res) return;
    app.lastTrace = res.trace || [];
    if (!res.ok) { toast(res.message || 'Nothing to dispatch', 'warn'); await refresh(); return; }
    app.lastAssign = res.assignment; sound.dispatched(); app.starting.add(res.assignment.reportId);
    try { await refresh(); await startTrip(res.assignment); } finally { app.starting.delete(res.assignment.reportId); }
    renderAll();
    toast(`Top priority E-${res.assignment.reportId}: Team ${res.assignment.teamName} dispatched`);
  } finally { busy.delete('next'); }
}
async function startTrip(a) {
  const u = app.units.get(a.teamId), rep = app.s.reports.find(r => r.id === a.reportId), team = app.s.teams.find(t => t.id === a.teamId);
  if (!u || !rep) return;
  const wps = a.path.map(i => [node(i).road.lng, node(i).road.lat]);
  const start = { x: u.x, y: u.y }; let pts;
  if (a.path.length >= 2) {
    const rr = await roadRoute(wps);   // the route CHOICE is the C++ Dijkstra path; OSRM only supplies the street shape between those stops
    app.routeSource = rr.source === 'osrm' ? 'OSRM road geometry' : 'straight segments: OSRM unreachable';
    if (rr.source !== 'osrm') toast('Road geometry service unreachable. Vehicles will follow straight segments between locations.', 'warn');
    pts = [start, ...rr.coords.map(c => frame.toLocal(c[0], c[1]))];
  } else pts = [start, node(a.path[0]).p];
  let poly = makePolyline(roundCorners(pts));
  if (poly.pts.length < 2) poly = makePolyline([start, { x: start.x + 3, y: start.y }]);
  setUnitKind(u, TYPES[rep.typeIndex].vehicle);
  const trip = { reportId: a.reportId, teamId: a.teamId, poly, s: 0, phase: 'enroute', path: a.path, graphKm: a.distanceKm, sceneLeft: SIM.onSceneSeconds };
  u.state = 'enroute'; u.trip = trip; u.v = 0; app.trips.set(a.reportId, trip);
  scene.setIncidentPhase(a.reportId, 'assigned');
  const names = a.path.map(i => node(i).name).join(' → ');
  api.event('enroute', a.reportId, a.teamId, `${team.name} is moving to E-${a.reportId} via ${names}`).then(() => refresh(true)).catch(() => {});
}
let restoring = false;
async function restoreTrips() {   // after a page reload, Assigned reports have no animation yet
  if (restoring) return; restoring = true;
  try {
    for (const r of app.s.reports) {
      if (r.status !== 'Assigned' || app.trips.has(r.id) || app.starting.has(r.id) || r.assignedTeam < 1) continue;
      const t = app.s.teams.find(x => x.id === r.assignedTeam); if (!t) continue;
      const rt = await api.route(t.location, r.location);
      if (rt.ok && rt.reachable) await startTrip({ reportId: r.id, teamId: t.id, path: rt.path, distanceKm: rt.distanceKm });
    }
  } catch (e) { /* ignore */ } finally { restoring = false; }
}
async function resolve(id) {
  const res = await safe(() => api.complete(id)); if (!res) return;
  if (!res.ok) { toast(res.message, 'warn'); return; }
  const trip = app.trips.get(id);
  if (trip) { const u = app.units.get(trip.teamId); if (u) { u.state = 'idle'; u.trip = null; } app.trips.delete(id); }
  scene.resolveIncident(id); sound.resolved(); await refresh(); notify('ok', `E-${id} resolved`); app.notes[0].reportId = id;
}

// per-frame unit update (dt = simulated seconds, rdt = real seconds)
function stepUnit(u, dt, rdt) {
  const trip = u.trip, h0 = u.h, v0 = u.v;
  if (u.state === 'enroute' && trip) {
    const steps = Math.max(1, Math.ceil(dt / 0.1)), h = dt / steps;
    for (let k = 0; k < steps && dt > 0; k++) {
      const rem = trip.poly.length - trip.s, curv = curvatureAhead(trip.poly, trip.s);
      let target = SIM.cruiseSpeed * (1 - 0.82 * Math.min(1, curv / 0.9));
      target = Math.min(target, Math.sqrt(2 * SIM.accel * 0.6 * Math.max(0, rem)) + 1.5);
      const dv = target - u.v; u.v += Math.sign(dv) * Math.min(Math.abs(dv), SIM.accel * h * (dv < 0 ? 1.6 : 1));
      trip.s = Math.min(trip.poly.length, trip.s + u.v * h);
    }
    const p = sampleAt(trip.poly, trip.s); u.x = p.x; u.y = p.y; u.h = angleLerp(u.h, p.heading, 1 - Math.exp(-rdt * 9));
    if (trip.s >= trip.poly.length - 0.6) {
      u.state = 'onscene'; trip.phase = 'onscene'; u.v = 0;
      const r = app.s.reports.find(x => x.id === trip.reportId); if (r) { const ip = incPos(r); u.h = Math.atan2(ip.y - u.y, ip.x - u.x); scene.setIncidentPhase(r.id, 'onscene'); }
      const team = app.s.teams.find(t => t.id === u.teamId);
      api.event('arrived', trip.reportId, u.teamId, `${team ? team.name : 'Team'} arrived at E-${trip.reportId}`).then(() => refresh(true)).catch(() => {});
      sound.arrived(); notify('info', `${team ? team.name : 'Team'} arrived at E-${trip.reportId}`); app.notes[0].reportId = trip.reportId; lastMissionSig = ''; renderMission();
    }
  } else if (u.state === 'onscene' && trip) {
    trip.sceneLeft -= dt;
    if (app.opts.autoResolve && trip.sceneLeft <= 0 && !busy.has('r' + trip.reportId)) { busy.add('r' + trip.reportId); resolve(trip.reportId).finally(() => busy.delete('r' + trip.reportId)); }
  } else if (u.target) {   // idle: glide to its parking spot
    const dx = u.target.x - u.x, dy = u.target.y - u.y, d = Math.hypot(dx, dy);
    if (d > 0.4) { const sp = Math.min(d, 7 * rdt); u.x += dx / d * sp; u.y += dy / d * sp; u.v = 7; u.h = angleLerp(u.h, Math.atan2(dy, dx), 1 - Math.exp(-rdt * 8)); }
    else { u.v = 0; u.h = angleLerp(u.h, u.target.h, 1 - Math.exp(-rdt * 4)); }
  }
  // body roll in corners, pitch under braking and acceleration
  const r = Math.max(rdt, 0.001), yaw = adiff(h0, u.h) / r, acc = (u.v - v0) / Math.max(dt, 0.001);
  const k = 1 - Math.exp(-rdt * 6);
  u.roll += (clamp(yaw * u.v * 0.0035, -0.07, 0.07) - u.roll) * k; u.pitch += (clamp(-acc * 0.0035, -0.04, 0.05) - u.pitch) * k;
  u.veh.setPose(u.x, u.y, u.h); u.veh.setDynamics(u.roll, u.pitch); u.veh.speed = u.v; u.veh.siren = u.state !== 'idle';
  u.marker.setLngLat(frame.toLngLat(u.x, u.y));
  u.el.classList.toggle('busy', u.state === 'enroute'); u.el.classList.toggle('scene', u.state === 'onscene');
  const selected = !!(app.sel && app.sel.kind === 'unit' && app.sel.id === u.teamId);
  u.el.classList.toggle('sel', selected);
  u.veh.setSelected(selected && !cam.tracking);   // the ring would clutter the cinematic cameras
}

// ---------------------------------------------------------------- scenarios & automation (demo tools: incidents are tagged SIM)
async function fireIncident(ev, sim = false) {
  const res = await safe(() => api.addEmergency(sim ? { ...ev, description: SIM_TAG + (ev.description || '') } : ev));
  if (!res) return null;
  if (!res.ok) { toast(res.error, 'warn'); return null; }
  await refresh(); return res.id;
}
function randomIncident() {
  const wt = [3, 4, 4, 1, 1, 1.5, 1], sw = [1, 3, 4, 3, 1];
  const pick = (w) => { let r = Math.random() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return i; } return w.length - 1; };
  const type = pick(wt), d = app.randomDesc[TYPES[type].name] || [''];
  return { type, location: Math.floor(Math.random() * app.s.network.nodes.length), severity: pick(sw) + 1, description: d[Math.floor(Math.random() * d.length)] };
}
function runScenario() {
  const sc = app.scenarios.find(s => s.id === app.scnId); if (!sc) return;
  app.scenarioRun = { sc, t: 0, i: 0 }; toast(`Demo scenario started: ${sc.name} (incidents are tagged SIM)`); renderDrawer();
}
async function resetAll() {
  if (!confirm('Reset the simulation? All reports are cleared in the C++ backend and the default four teams are restored.')) return;
  const res = await safe(() => api.reset()); if (!res) return;
  exitMission(true); cam.clear();
  for (const t of app.trips.values()) t.poly = null;
  app.trips.clear(); app.scenarioRun = null; app.lastAssign = null; app.lastTrace = []; app.preview = null; app.trav = null; app.sel = null; app.knownIds = new Set();
  for (const id of [...app.incMarkers.keys()]) { app.incMarkers.get(id).remove(); app.incMarkers.delete(id); }
  scene.clearIncidents();
  for (const [id, u] of app.units) { scene.removeVehicle(id); u.marker.remove(); } app.units.clear();
  await refresh(); renderAll(); toast('Simulation reset');
}

// ---------------------------------------------------------------- camera
function focusPoint(p, o = {}) { cam.clear(); renderCams(); map.flyTo({ center: lngLat(p), zoom: o.zoom ?? 17, pitch: o.pitch ?? 62, bearing: o.bearing ?? map.getBearing(), duration: o.duration ?? 1800, essential: true }); }
function selPoint() { if (!app.sel) return null; if (app.sel.kind === 'incident') { const r = app.s.reports.find(x => x.id === app.sel.id); return r ? incPos(r) : null; } const u = app.units.get(app.sel.id); return u ? { x: u.x, y: u.y } : null; }
const unitSubject = (teamId) => ({ teamId, getPose: () => {
  const u = app.units.get(teamId); if (!u) return null; let fx, fy;
  if (u.state === 'onscene' && u.trip) { const r = app.s.reports.find(x => x.id === u.trip.reportId); if (r) { const ip = incPos(r); fx = ip.x; fy = ip.y; } }
  return { x: u.x, y: u.y, h: u.h, v: u.v, onScene: u.state === 'onscene', fx, fy };
} });
const incSubject = (id) => ({ reportId: id, getPose: () => { const r = app.s.reports.find(x => x.id === id); if (!r) return null; const p = incPos(r); return { x: p.x, y: p.y, h: -0.6, v: 0, onScene: true }; } });
function missionSubject() { const m = app.mission; if (!m) return null; const trip = app.trips.get(m.reportId); return trip ? unitSubject(trip.teamId) : incSubject(m.reportId); }
function currentSubject() {
  if (app.mission) return missionSubject();
  const s = app.sel; if (!s) return null;
  if (s.kind === 'unit') return unitSubject(s.id);
  const trip = app.trips.get(s.id); return trip ? unitSubject(trip.teamId) : incSubject(s.id);
}
function setCamMode(mode) {
  app.orbit = false; $('#orbit-btn').classList.remove('on');
  if (mode === 'free') { cam.release(); if (app.mission) app.mission.mode = 'free'; renderCams(); return; }
  const sub = currentSubject();
  if (!sub) {
    if (mode === 'top') map.easeTo({ pitch: 0, bearing: 0, duration: 1200 });
    else toast('Select an incident or a unit first, then choose a camera.', 'warn');
    renderCams(); return;
  }
  if (app.mission) app.mission.mode = mode;
  cam.set(mode, sub); renderCams();
}
function startFollow(teamId) { app.orbit = false; cam.set('chase', unitSubject(teamId)); renderCams(); }
function renderCams() {
  const cur = cam && cam.tracking ? cam.mode : 'free';
  const h = HUD.camModesHtml(app, cur); setHtml($('#cam-modes'), h); setHtml($('#m-cams'), h);
}

// Mission View: immersive camera on a rescue operation, with a minimal heads-up display
function enterMission(reportId) {
  const r = app.s.reports.find(x => x.id === reportId); if (!r) return;
  closeDrawer(); app.mission = { reportId, mode: 'chase' }; app.sel = { kind: 'incident', id: reportId };
  document.body.classList.add('mission'); $('#mission').hidden = false; lastMissionSig = '';
  renderInspector(); renderMission();
  const trip = app.trips.get(reportId); cam.set(trip ? 'chase' : 'aerial', missionSubject()); app.mission.mode = trip ? 'chase' : 'aerial'; renderCams();
}
function exitMission(silent = false) {
  if (!app.mission) return; const rid = app.mission.reportId; app.mission = null; lastMissionSig = '';
  document.body.classList.remove('mission'); $('#mission').hidden = true; cam.release(); renderCams();
  if (!silent) { map.easeTo({ pitch: 60, zoom: Math.min(map.getZoom(), 17), duration: 1600 }); void rid; }
  renderAll();
}
function renderMission() {
  if (!app.mission || !app.s) return;
  const mi = HUD.missionInfo(app); if (!mi) return;
  if (mi.gone) { exitMission(); return; }
  if (mi.sig !== lastMissionSig) {
    const prev = lastMissionSig; lastMissionSig = mi.sig;
    $('#m-title').textContent = `${mi.r.label} · ${mi.t.name} · ${mi.r.locationName}`;
    const st = $('#m-state'); st.textContent = mi.label; st.className = 'm-state ' + mi.state;
    setHtml($('#m-tele'), HUD.missionTele(app, mi));
    $('#m-exit').innerHTML = ICON.exit + ' Exit';
    // dispatched while watching: hand the camera to the vehicle
    if (prev && mi.trip && app.mission.mode !== 'free' && !(cam.subject && cam.subject.teamId === mi.trip.teamId)) { const m = app.mission.mode === 'aerial' && !cam.subject?.teamId ? 'chase' : app.mission.mode; app.mission.mode = m; cam.set(m, missionSubject()); renderCams(); }
  }
}

function select(sel, fly = true) {
  app.sel = sel; renderInspector(); renderEmerg(); renderUnits(); syncIncidentSel();
  if (sel && fly && !app.mission) { const p = selPoint(); if (p) focusPoint(p, { zoom: Math.max(map.getZoom(), 16.2), pitch: 62, duration: 1500 }); }
  for (const [id, f] of scene.fx) f.selected = !!(sel && sel.kind === 'incident' && sel.id === id);
}
function syncIncidentSel() { for (const [id, m] of app.incMarkers) m.getElement().classList.toggle('sel', !!(app.sel && app.sel.kind === 'incident' && app.sel.id === id)); }

// ---------------------------------------------------------------- map overlays
function lineCoords(poly, from, to) {
  const out = []; const a = sampleAt(poly, from); out.push(lngLat(a));
  for (let i = 0; i < poly.pts.length; i++) if (poly.cum[i] > from && poly.cum[i] < to) out.push(lngLat(poly.pts[i]));
  out.push(lngLat(sampleAt(poly, to))); return out;
}
function updateRoutes() {
  const src = map.getSource('routes'); if (!src) return;
  const f = [];
  for (const t of app.trips.values()) {
    if (!t.poly) continue;
    if (t.s > 1) f.push({ type: 'Feature', properties: { kind: 'done' }, geometry: { type: 'LineString', coordinates: lineCoords(t.poly, 0, t.s) } });
    if (t.poly.length - t.s > 1) f.push({ type: 'Feature', properties: { kind: 'todo' }, geometry: { type: 'LineString', coordinates: lineCoords(t.poly, t.s, t.poly.length) } });
  }
  if (app.preview && app.preview.coords) f.push({ type: 'Feature', properties: { kind: 'preview' }, geometry: { type: 'LineString', coordinates: app.preview.coords } });
  src.setData({ type: 'FeatureCollection', features: f });
}
function setupOverlays() {
  const before = 'buildings', L = { 'line-cap': 'round', 'line-join': 'round' };
  map.addSource('routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'routes-glow', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'todo'], layout: L, paint: { 'line-color': '#6fc8f0', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 6, 17, 22], 'line-opacity': 0.25, 'line-blur': 5 } }, before);
  map.addLayer({ id: 'routes-todo', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'todo'], layout: L, paint: { 'line-color': '#8fe6ff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 17, 7] } }, before);
  map.addLayer({ id: 'routes-done', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'done'], layout: L, paint: { 'line-color': '#ffffff', 'line-opacity': 0.25, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 17, 4] } }, before);
  map.addLayer({ id: 'routes-preview-glow', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'preview'], layout: L, paint: { 'line-color': '#2db7ff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 9, 17, 30], 'line-opacity': 0.35, 'line-blur': 7 } }, before);
  map.addLayer({ id: 'routes-preview', type: 'line', source: 'routes', filter: ['==', ['get', 'kind'], 'preview'], layout: L, paint: { 'line-color': '#9ff1ff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 17, 8] } }, before);
  const edges = app.s.network.edges.map(e => ({ type: 'Feature', properties: { km: e.km + ' km' }, geometry: { type: 'LineString', coordinates: [[node(e.a).road.lng, node(e.a).road.lat], [node(e.b).road.lng, node(e.b).road.lat]] } }));
  const mids = app.s.network.edges.map(e => ({ type: 'Feature', properties: { km: e.km + ' km' }, geometry: { type: 'Point', coordinates: [(node(e.a).road.lng + node(e.b).road.lng) / 2, (node(e.a).road.lat + node(e.b).road.lat) / 2] } }));
  map.addSource('graph', { type: 'geojson', data: { type: 'FeatureCollection', features: edges } });
  map.addSource('graph-mid', { type: 'geojson', data: { type: 'FeatureCollection', features: mids } });
  map.addLayer({ id: 'graph-lines', type: 'line', source: 'graph', layout: { visibility: 'none' }, paint: { 'line-color': '#9fb4c4', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': 0.9 } }, before);
  map.addLayer({ id: 'graph-km', type: 'symbol', source: 'graph-mid', layout: { visibility: 'none', 'text-field': ['get', 'km'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#e9eef3', 'text-halo-color': '#07090c', 'text-halo-width': 2 } });
  map.addLayer(scene.layer);   // 3D layer last so it shares depth with the buildings
}
function buildNodeMarkers() {
  for (const m of app.nodeMarkers) m.remove(); app.nodeMarkers = [];
  app.nodes.forEach((n, i) => {
    const el = document.createElement('div'); el.className = 'mk-node' + (n.kind === 'hospital' ? ' hosp' : ''); el.dataset.i = i; el.textContent = n.name;
    app.nodeMarkers.push(new maplibregl.Marker({ element: el, anchor: 'top' }).setLngLat([n.road.lng, n.road.lat]).addTo(map));
  });
}
let trafficTimer = 0;
function refreshTraffic() {
  clearTimeout(trafficTimer);
  trafficTimer = setTimeout(() => {
    if (!map || map.getZoom() < 13.6 || !scene.ready) return;
    let feats = []; try { feats = map.querySourceFeatures('om', { sourceLayer: 'transportation', filter: ['in', ['get', 'class'], ['literal', ['primary', 'secondary', 'tertiary', 'trunk', 'minor']]] }); } catch (e) { return; }
    const c = map.getCenter(), cl = frame.toLocal(c.lng, c.lat), seen = new Set(), lines = [];
    for (const f of feats) {
      const g = f.geometry; const parts = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
      for (const part of parts) {
        if (part.length < 2) continue; const key = part[0].join(',') + '|' + part.length; if (seen.has(key)) continue; seen.add(key);
        const pts = part.map(q => frame.toLocal(q[0], q[1])); if (Math.hypot(pts[0].x - cl.x, pts[0].y - cl.y) > 3200) continue; lines.push(pts);
        if (lines.length > 500) break;
      }
      if (lines.length > 500) break;
    }
    scene.setRoadLines(lines);
  }, 900);
}

// ---------------------------------------------------------------- time of day
function setHour(h, force = false) {
  app.hour = ((h % 24) + 24) % 24; if (!force && Math.abs(app.hour - lastHour) < 0.02) return; lastHour = app.hour;
  const pal = paletteAt(app.hour); if (map.isStyleLoaded() || force) { try { applyTheme(map, pal); } catch (e) { /* style still loading */ } }
  scene.setEnv(pal);
  const hh = Math.floor(app.hour), mm = Math.floor((app.hour - hh) * 60); $('#hour-read').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); $('#tod').value = app.hour;
  const k = pal.night < 0.3 ? 'day' : pal.night < 0.75 ? 'dusk' : 'night';
  $('#tod-seg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.tod === k));
}

// ---------------------------------------------------------------- per-frame hook (called by the 3D layer)
function onFrame(rdt) {
  if (!app.s) return;
  const sdt = rdt * app.speed;
  if (app.cycle) setHour(app.hour + sdt * 24 / 150);
  if (app.scenarioRun) {
    const R = app.scenarioRun; R.t += sdt;
    while (R.i < R.sc.events.length && R.sc.events[R.i].at <= R.t) { const e = R.sc.events[R.i++]; fireIncident({ type: e.type, location: e.location, severity: e.severity, description: e.description }, true); }
    if (R.i >= R.sc.events.length) { app.scenarioRun = null; renderDrawer(); }
  }
  if (app.opts.live && sdt > 0) { liveTimer -= sdt; if (liveTimer <= 0) { liveTimer = rnd(14, 30); const st = app.s.stats; if (st.pending < 7 && st.total < st.maxReports - 3) fireIncident(randomIncident(), true); } }
  if (app.opts.autopilot && sdt > 0) { autoTimer -= sdt; if (autoTimer <= 0) { autoTimer = 2.5; const st = app.s.stats; if (st.pending > 0 && st.teamsAvailable > 0) dispatchNext(); } }
  for (const u of app.units.values()) stepUnit(u, sdt, rdt);
  cam.update(rdt);
  if (!cam.tracking && app.orbit) map.setBearing(map.getBearing() + rdt * 4);
  const now = performance.now();
  if (now - lastRoutes > 130) { lastRoutes = now; updateRoutes(); }
  if (now - lastLive > 250) { lastLive = now; liveTick(); }
  if (now - lastRadar > 90) { lastRadar = now; radar.draw(0.09, now / 1000); }
  if (now - lastDecl > 220) { lastDecl = now; declutter(); }
  if (now - lastSiren > 250) { lastSiren = now; driveSiren(); }
  if (app.scan) updateScan(now);
}
// One siren voice at a time, loudest when the camera is close to a driving unit; silent when nothing is driving.
function driveSiren() {
  if (!sound.ctx) return;
  const fu = cam.tracking && cam.subject && cam.subject.teamId != null ? app.units.get(cam.subject.teamId) : null;
  if (fu && fu.state === 'enroute') sound.setEngine(0.9, fu.v); else sound.setEngine(0);   // engine hum only for the vehicle the camera is on
  const driving = [...app.units.values()].filter(u => u.state === 'enroute'); if (!driving.length) { sound.setSiren(0); return; }
  const c = map.getCenter(), cl = frame.toLocal(c.lng, c.lat); let best = null, bd = 1e9;
  for (const u of driving) { const d = Math.hypot(u.x - cl.x, u.y - cl.y); if (d < bd) { bd = d; best = u; } }
  let level = clamp(1.15 - bd / 1800, 0.14, 1); if (cam.tracking && cam.subject && cam.subject.teamId != null) level = Math.max(level, 0.85);
  const w = map.getCanvas().clientWidth || 1, p = map.project(frame.toLngLat(best.x, best.y));
  sound.setSiren(level, clamp((p.x - w / 2) / (w / 2), -1, 1));
}
function liveTick() {
  for (const t of app.trips.values()) {
    if (!t.poly) continue;
    const pct = Math.min(100, t.poly.length > 0 ? t.s / t.poly.length * 100 : 100), left = Math.max(0, t.poly.length - t.s), u = app.units.get(t.teamId), id = t.reportId;
    const simEta = left / SIM.cruiseSpeed / Math.max(app.speed, 0.01), realMin = Math.max(1, Math.round(left / (SIM.realKmh / 3.6) / 60));
    const en = t.phase === 'enroute', scn = app.opts.autoResolve ? `resolving in ${UI.dur(Math.max(0, t.sceneLeft))}` : 'awaiting resolve';
    const set = (k, v) => document.querySelectorAll(`[data-live="${k}-${id}"]`).forEach(e => { if (e.textContent !== v) e.textContent = v; });
    document.querySelectorAll(`[data-live="prog-${id}"]`).forEach(e => e.style.width = pct + '%');
    set('eta', en ? `ETA ${UI.dur(simEta)} sim · real-world ≈ ${realMin} min · ${(left / 1000).toFixed(2)} km left` : `On scene · ${scn}`);
    set('etas', en ? `ETA ${UI.dur(simEta)} · ${(left / 1000).toFixed(1)} km` : `On scene · ${scn}`);
    set('etam', en ? `${UI.dur(simEta)} · ≈${realMin} min real` : scn);
    set('left', left > 1000 ? (left / 1000).toFixed(2) + ' km' : Math.round(left) + ' m');
    set('spd', Math.round((u ? u.v : 0) * 3.6) + ' km/h');
    set('phase', en ? 'En route' : 'On scene');
  }
}

// ---------------------------------------------------------------- rendering
const TABS = [['teams', 'Units'], ['emergencies', 'Incidents'], ['routes', 'Path'], ['dispatch', 'Dispatch'], ['overview', 'Analytics'], ['timeline', 'Live Ops'], ['sim', 'Simulation']];
// Replace an element's HTML only when it actually changed, so polling never swaps nodes under the pointer.
function setHtml(el, html) { if (el.__h === html) return false; el.__h = html; el.innerHTML = html; return true; }
function keepScroll(el, fn) { const top = el.scrollTop; fn(); el.scrollTop = top; }
function renderTop() {
  const st = HUD.topStatus(app), o = $('#ops'); o.className = 'ops ' + (app.pingMs == null && !app.s ? 'calm' : st.cls);
  $('#ops-text').textContent = $('#backend-status').classList.contains('bad') ? 'Backend offline' : st.text;
}
function renderEmerg() { const el = $('#w-emerg'), r = el.querySelector('.rows'), top = r ? r.scrollTop : 0; if (setHtml(el, HUD.emergWidget(app))) { const n = el.querySelector('.rows'); if (n) n.scrollTop = top; } }
function renderUnits() { const el = $('#w-units'), r = el.querySelector('.rows'), top = r ? r.scrollTop : 0; if (setHtml(el, HUD.unitsWidget(app))) { const n = el.querySelector('.rows'); if (n) n.scrollTop = top; } }
function renderInspector() { const el = $('#inspector'), h = HUD.inspectorCard(app); el.hidden = !h; setHtml(el, h); }
function renderDrawer() {
  const d = $('#drawer'); d.classList.toggle('open', !!app.section); document.querySelectorAll('#dock [data-dock]').forEach(b => b.classList.toggle('on', b.dataset.dock === app.section)); if (!app.section || !app.s) return;
  const act = app.s.stats.pending + app.s.stats.active;
  if (!d.querySelector('#dr-body')) d.innerHTML = `<div class="dr-head"><div class="dr-tabs" id="dr-tabs"></div><button class="icon-btn" data-act="close-drawer" aria-label="Close">${ICON.close}</button></div><div id="dr-body"></div>`;
  $('#dr-tabs').innerHTML = TABS.map(([k, l]) => `<button class="${app.section === k ? 'on' : ''}" data-act="open-drawer" data-k="${k}">${l}${k === 'emergencies' && act ? `<i class="badge num">${act}</i>` : ''}</button>`).join('');
  const b = $('#dr-body'), ae = document.activeElement, keep = ae && ae.id && b.contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null, top = b.scrollTop;
  if (!setHtml(b, UI[app.section](app))) return;
  b.scrollTop = top;
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch (e) { /* select has no range */ } } }
}
function openDrawer(k) { if (!app.section) sound.open(); app.section = k; renderDrawer(); if (k === 'dispatch') loadDspDistances(); }
function closeDrawer() { app.section = null; $('#drawer').classList.remove('open'); document.querySelectorAll('#dock [data-dock]').forEach(b => b.classList.remove('on')); }
function renderModal() { $('#modal-root').innerHTML = app.modal ? (app.modal.kind === 'register' ? UI.registerModal(app) : app.modal.kind === 'roster' ? UI.rosterModal(app) : UI.teamModal(app)) : ''; }
// Dispatch centre: ask the C++ shortest-path function for each team's distance to the selected incident (cached per pair)
async function loadDspDistances() {
  if (!app.s || app.section !== 'dispatch') return;
  const pend = app.s.reports.filter(r => r.status === 'Pending'); const inc = pend.find(r => r.id === app.dsp.incident) || pend[0]; if (!inc) return;
  let any = false;
  await Promise.all(app.s.teams.map(async (t) => {
    const key = t.location + '-' + inc.location; if (app.distCache.has(key) || app.dspBusy?.has(key)) return;
    (app.dspBusy = app.dspBusy || new Set()).add(key);
    try { const r = await api.route(t.location, inc.location); app.distCache.set(key, { reachable: !!(r.ok && r.reachable), distanceKm: r.distanceKm, path: r.path }); any = true; } catch (e) { /* retry next time */ } finally { app.dspBusy.delete(key); }
  }));
  if (any) renderDrawer();
}
function renderAll() { if (!app.s) return; renderTop(); renderEmerg(); renderUnits(); renderInspector(); renderDrawer(); renderMission(); if (app.section === 'dispatch') loadDspDistances(); }
function renderStatic() {
  $('#search-btn').innerHTML = ICON.search; $('#cmd-btn').innerHTML = ICON.menu + '<span>Analytics</span>';
  const seg = $('#tod-seg').querySelectorAll('button'); seg[0].innerHTML = ICON.sun; seg[1].innerHTML = ICON.sunset; seg[2].innerHTML = ICON.moon;
  $('#bell').innerHTML = ICON.bell; renderBell(); $('#btn-settings').innerHTML = ICON.settings;
  const dk = { teams: ['teams', 'Rescue Units'], emergencies: ['emergencies', 'Incidents'], routes: ['routes', 'Shortest Path'], dispatch: ['siren', 'Dispatch Centre'], overview: ['overview', 'Analytics'] };
  document.querySelectorAll('#dock [data-dock]').forEach(b => { const d = dk[b.dataset.dock]; b.innerHTML = ICON[d[0]] + '<span>' + d[1] + '</span>'; }); $('#scan-btn').innerHTML = ICON.scan + '<span>Scan city</span>'; $('#open-sim').innerHTML = ICON.siren + ' Simulation tools'; syncSoundUi();
  const mc = document.querySelectorAll('#map-ctl [data-map]'); const icons = { in: 'plus', out: 'minus', north: 'compass', orbit: 'eye', city: 'target' }; mc.forEach(b => b.innerHTML = ICON[icons[b.dataset.map]]);
  renderCams();
}
function syncSoundUi() { $('#btn-sound').innerHTML = sound.enabled ? ICON.volume : ICON.mute; $('#btn-sound').classList.toggle('on', !sound.enabled); $('#snd-on').checked = sound.enabled; $('#mus-on').checked = sound.musicOn; $('#vol').value = sound.volume; $('#mus-vol').value = sound.musicVol; $('#sfx-vol').value = sound.sfxVol; $('#intro-on').checked = introEnabled(); }

// ---------------------------------------------------------------- user actions
const ACTIONS = {
  'open-drawer': (d) => openDrawer(d.k), 'close-drawer': () => closeDrawer(),
  'toggle-widget': (d, e) => { if (e.target.closest('button.icon-btn')) return; $('#w-' + d.w).classList.toggle('open'); },
  'select-incident': (d) => select({ kind: 'incident', id: +d.id }),
  'select-unit': (d) => select({ kind: 'unit', id: +d.id }),
  'focus-incident': (d) => { const r = app.s.reports.find(x => x.id === +d.id); if (r) focusPoint(incPos(r), { zoom: 17.4, pitch: 66 }); },
  'focus-unit': (d) => { const u = app.units.get(+d.id); if (u) focusPoint(u, { zoom: 17.6, pitch: 66 }); },
  follow: (d) => startFollow(+d.id),
  mission: (d) => enterMission(+d.id), 'exit-mission': () => exitMission(),
  dispatch: (d) => dispatch(+d.id), 'dispatch-next': () => dispatchNext(), resolve: (d) => resolve(+d.id),
  'close-inspector': () => { app.sel = null; renderInspector(); renderEmerg(); renderUnits(); syncIncidentSel(); for (const f of scene.fx.values()) f.selected = false; },
  'filter-type': (d) => { app.filters.type = d.i === '' ? null : +d.i; syncIncidents(); renderDrawer(); },
  tab: (d) => { app.filters.tab = d.tab; renderDrawer(); }, 'ev-filter': (d) => { app.filters.ev = d.k; renderDrawer(); },
  'filter-sev': (d) => { app.filters.sev = d.i === '' ? null : +d.i; renderDrawer(); },
  'route-to-incident': (d) => { const r = app.s.reports.find(x => x.id === +d.id); if (!r) return; app.rt = { from: app.rt.from === r.location ? (r.location + 1) % app.nodes.length : app.rt.from, to: r.location }; renderDrawer(); return ACTIONS['find-route'](); },
  'edit-roster': (d) => { app.modal = { kind: 'roster', teamId: +d.id }; renderModal(); },
  'save-roster': (d) => { saveRoster(+d.id, { members: $('#ro-members').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8), vehicle: $('#ro-vehicle').value.trim(), plate: $('#ro-plate').value.trim() }); app.modal = null; renderModal(); renderAll(); toast('Team details saved in this browser'); },
  'dsp-incident': (d) => { app.dsp.incident = +d.id; app.dsp.team = null; app.preview = null; updateRoutes(); renderDrawer(); loadDspDistances(); const r = app.s.reports.find(x => x.id === +d.id); if (r) select({ kind: 'incident', id: r.id }); },
  'dsp-team': async (d) => {
    const t = app.s.teams.find(x => x.id === +d.id), inc = app.s.reports.find(r => r.id === app.dsp.incident); if (!t || !inc) return; app.dsp.team = t.id; renderDrawer();
    const info = app.distCache.get(t.location + '-' + inc.location); const u = app.units.get(t.id); if (u) focusPoint(u, { zoom: 15.6, pitch: 58, duration: 1300 });
    if (info && info.reachable && info.path) { const rr = await roadRoute(info.path.map(i => [node(i).road.lng, node(i).road.lat])); app.preview = { reachable: true, coords: rr.coords }; updateRoutes(); }
  },
  'toggle-scan': () => setScan(!app.scan),
  'replay-intro': async () => { $('#settings').hidden = true; await playIntro({ gate: false }); },
  'clear-notes': () => { app.notes = []; app.unread = 0; renderNotif(); renderBell(); },
  'open-register': () => { app.modal = { kind: 'register', type: 0, location: 0, severity: 3, description: '' }; renderModal(); },
  'open-team': () => { app.modal = { kind: 'team' }; renderModal(); },
  'close-modal': () => { app.modal = null; renderModal(); },
  'close-modal-bg': (d, e) => { if (e.target.classList.contains('scrim')) ACTIONS['close-modal'](); },
  'set-type': (d) => { app.modal.description = $('#rg-desc').value; app.modal.location = +$('#rg-loc').value; app.modal.type = +d.i; renderModal(); },
  'set-sev': (d) => { app.modal.description = $('#rg-desc').value; app.modal.location = +$('#rg-loc').value; app.modal.severity = +d.i; renderModal(); },
  'submit-register': async () => {
    const m = app.modal, ev = { type: m.type, location: +$('#rg-loc').value, severity: m.severity, description: $('#rg-desc').value.trim() };
    const id = await fireIncident(ev); if (id) { app.modal = null; renderModal(); toast(`E-${id} registered and ranked by the C++ heap`); select({ kind: 'incident', id }); }
  },
  'submit-team': async () => {
    const res = await safe(() => api.addTeam($('#tm-name').value.trim(), +$('#tm-loc').value)); if (!res) return;
    if (!res.ok) { toast(res.error, 'warn'); return; } app.modal = null; renderModal(); await refresh(); toast('Team added');
  },
  'run-scenario': () => { if (!app.scenarioRun) runScenario(); },
  reset: () => resetAll(),
  'find-route': async () => {
    const from = +$('#rt-from').value, to = +$('#rt-to').value; app.rt = { from, to };
    const res = await safe(() => api.route(from, to)); if (!res) return;
    if (!res.reachable) { app.preview = { reachable: false }; renderDrawer(); return; }
    app.preview = { reachable: true, path: res.path, distanceKm: res.distanceKm, roadKm: null, coords: null }; renderDrawer();
    const rr = await roadRoute(res.path.map(i => [node(i).road.lng, node(i).road.lat]));
    app.routeSource = rr.source === 'osrm' ? 'OSRM road geometry' : 'straight segments: OSRM unreachable';
    const pts = rr.coords.map(c => frame.toLocal(c[0], c[1])); let len = 0; for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
    app.preview.coords = rr.coords; app.preview.roadKm = len / 1000; renderDrawer(); updateRoutes();
    const mid = pts[Math.floor(pts.length / 2)]; closeDrawer(); focusPoint(mid, { zoom: 13.8, pitch: 50, duration: 1600 });
  },
  traverse: async (d) => {
    const start = +$('#tv-start').value; app.tv.start = start;
    const res = await safe(() => api.traverse(d.algo, start)); if (!res) return; app.trav = res; renderDrawer();
    app.nodeMarkers.forEach(m => { const o = m.getElement().querySelector('.ord'); if (o) o.remove(); });
    cam.clear(); map.flyTo({ center: lngLat({ x: 0, y: 0 }), zoom: 12.9, pitch: 48, duration: 1500 });
    res.order.forEach((ni, k) => setTimeout(() => { const el = app.nodeMarkers[ni].getElement(); const b = document.createElement('span'); b.className = 'ord num'; b.textContent = k + 1; el.prepend(b); }, 900 + k * 650));
    setTimeout(() => app.nodeMarkers.forEach(m => { const o = m.getElement().querySelector('.ord'); if (o) o.remove(); }), 900 + res.order.length * 650 + 6000);
  }
};

function wireEvents() {
  document.addEventListener('click', (e) => {
    const cb = e.target.closest('[data-cam]'); if (cb) { setCamMode(cb.dataset.cam); return; }
    const el = e.target.closest('[data-act]'); if (!el) { if (!e.target.closest('#settings,#btn-settings')) $('#settings').hidden = true; return; }
    const f = ACTIONS[el.dataset.act]; if (f) { e.stopPropagation(); Promise.resolve(f(el.dataset, e)).catch(err => console.error(err)); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.opt) { app.opts[t.dataset.opt] = t.checked; if (t.dataset.opt === 'live') liveTimer = 3; }
    else if (t.id === 'scn') { app.scnId = t.value; renderDrawer(); } else if (t.id === 'em-status') { app.filters.status = t.value; renderDrawer(); }
    else if (t.id === 'rt-from' || t.id === 'rt-to') app.rt = { from: +$('#rt-from').value, to: +$('#rt-to').value };
    else if (t.id === 'tv-start') app.tv.start = +t.value;
    else if (t.id === 'lyr-traffic') { scene.trafficOn = t.checked; if (t.checked) refreshTraffic(); }
    else if (t.id === 'lyr-graph') { for (const l of ['graph-lines', 'graph-km']) map.setLayoutProperty(l, 'visibility', t.checked ? 'visible' : 'none'); }
    else if (t.id === 'lyr-labels') { for (const l of ['label-road', 'label-poi', 'label-place']) map.setLayoutProperty(l, 'visibility', t.checked ? 'visible' : 'none'); app.nodeMarkers.forEach(m => m.getElement().style.display = t.checked ? '' : 'none'); }
    else if (t.id === 'snd-on') sound.setEnabled(t.checked);
    else if (t.id === 'tod-cycle') app.cycle = t.checked;
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'em-q') { app.filters.q = e.target.value; renderDrawer(); }
    else if (e.target.id === 'tod') { app.cycle = false; $('#tod-cycle').checked = false; setHour(+e.target.value, true); }
    else if (e.target.id === 'vol') sound.setVolume(+e.target.value);
  });
  sound.onChange(syncSoundUi);
  document.addEventListener('click', (e) => { if (e.target.closest('button,[data-act],[data-cam],[data-tod],.chip,.er,.item,.dsp-inc,.sr')) sound.click(); }, true);   // subtle interface click
  $('#bell').addEventListener('click', (e) => { e.stopPropagation(); const p = $('#notif-panel'); p.hidden = !p.hidden; if (!p.hidden) { app.unread = 0; app.notes.forEach(n => n.read = true); renderBell(); renderNotif(); sound.open(); } });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#notif-panel,#bell')) $('#notif-panel').hidden = true; });
  $('#mus-on').addEventListener('change', (e) => sound.setMusicOn(e.target.checked));
  $('#mus-vol').addEventListener('input', (e) => sound.setMusicVolume(+e.target.value)); $('#sfx-vol').addEventListener('input', (e) => sound.setSfxVolume(+e.target.value));
  $('#scan-on').addEventListener('change', (e) => setScan(e.target.checked));
  $('#intro-on').addEventListener('change', (e) => setIntroEnabled(e.target.checked));
  $('#reduce').addEventListener('change', (e) => { app.reduced = e.target.checked; document.body.classList.toggle('reduced', app.reduced); if (app.reduced) { setScan(false); $('#lyr-traffic').checked = false; scene.trafficOn = false; } });
  $('#btn-sound').addEventListener('click', () => { sound.setEnabled(!sound.enabled); if (sound.enabled) sound.tick(); });
  $('#btn-settings').addEventListener('click', (e) => { e.stopPropagation(); const s = $('#settings'); s.hidden = !s.hidden; });
  $('#tod-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; app.cycle = false; $('#tod-cycle').checked = false; setHour(PRESET_HOURS[b.dataset.tod], true); });
  $('#speed-seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; app.speed = +b.dataset.speed; $('#speed-seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#map-ctl').addEventListener('click', (e) => {
    const b = e.target.closest('[data-map]'); if (!b) return; const k = b.dataset.map;
    if (k === 'in') map.zoomIn(); else if (k === 'out') map.zoomOut(); else if (k === 'north') map.easeTo({ bearing: 0, duration: 700 });
    else if (k === 'orbit') { if (cam.tracking) cam.release(); app.orbit = !app.orbit; b.classList.toggle('on', app.orbit); renderCams(); }
    else if (k === 'city') { cam.clear(); app.orbit = false; renderCams(); map.flyTo({ center: lngLat({ x: 0, y: 0 }), zoom: 12.5, pitch: 55, bearing: -15, duration: 2200, essential: true }); }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.key === 'Escape') { if (app.modal) ACTIONS['close-modal'](); else if (!$('#settings').hidden) $('#settings').hidden = true; else if (app.mission) exitMission(); else if (app.section) closeDrawer(); else if (cam.tracking) { cam.release(); renderCams(); } else if (app.sel) ACTIONS['close-inspector'](); }
    else if (!typing && (e.key === 'm' || e.key === 'M') && app.sel && app.sel.kind === 'incident' && !app.mission) enterMission(app.sel.id);
  });
  const si = $('#search'), sr = $('#search-results');
  $('#search-btn').addEventListener('click', () => si.focus());
  const runSearch = () => {
    const q = si.value.trim().toLowerCase(); if (!q || !app.s) { sr.hidden = true; return; }
    const res = [];
    for (const r of app.s.reports) if ((r.label + ' ' + r.id + ' ' + r.type + ' ' + r.locationName).toLowerCase().includes(q)) res.push({ k: 'inc', id: r.id, t: `${r.label} · ${r.type}`, s: r.locationName, ico: TYPES[r.typeIndex].icon });
    for (const t of app.s.teams) if (t.name.toLowerCase().includes(q)) res.push({ k: 'unit', id: t.id, t: `Team ${t.name}`, s: t.locationName, ico: 'teams' });
    app.nodes.forEach((n, i) => { if (n.name.toLowerCase().includes(q)) res.push({ k: 'loc', id: i, t: n.name, s: 'Location', ico: 'target' }); });
    sr.hidden = !res.length; app.searchRes = res.slice(0, 8);
    sr.innerHTML = app.searchRes.map((r, i) => `<div class="sr" data-i="${i}"><span class="ico">${ICON[r.ico]}</span><span>${UI.esc(r.t)}</span><small>${UI.esc(r.s)}</small></div>`).join('');
  };
  const pickSearch = (i) => { const r = app.searchRes && app.searchRes[i]; if (!r) return; sr.hidden = true; si.blur(); if (r.k === 'inc') select({ kind: 'incident', id: r.id }); else if (r.k === 'unit') select({ kind: 'unit', id: r.id }); else focusPoint(node(r.id).p, { zoom: 16.4, pitch: 60 }); };
  si.addEventListener('input', runSearch); si.addEventListener('focus', runSearch);
  si.addEventListener('keydown', (e) => { if (e.key === 'Enter') pickSearch(0); });
  sr.addEventListener('mousedown', (e) => { const row = e.target.closest('.sr'); if (row) pickSearch(+row.dataset.i); });
  si.addEventListener('blur', () => setTimeout(() => { sr.hidden = true; }, 150));
}
function tickClock() { const d = new Date(); $('#clock-time').textContent = d.toLocaleTimeString([], { hour12: false }); $('#clock-date').textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); }

// ---------------------------------------------------------------- boot
async function loadJson(path) { const r = await fetch(path, { cache: 'no-store' }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }

async function boot() {
  const introDone = introEnabled() ? playIntro({ gate: true }) : Promise.resolve();   // runs on top of the loading screen while the map builds
  wireEvents(); renderStatic(); tickClock(); setInterval(tickClock, 1000);
  if (location.protocol === 'file:') { showBootError('This page was opened as a file. RescueAI must be opened through the C++ program.<br>Start <code>Rescue-ai.exe</code> (Visual Studio: <code>F5</code>) and use <code>http://localhost:8080</code>.'); return; }
  setStep('Contacting the C++ backend…', 8);
  try { await api.health(); app.s = await api.state(); }
  catch (e) { showBootError('The C++ backend is not running.<br>In Visual Studio press <code>F5</code> (or run <code>Rescue-ai.exe</code>), then reload this page.<br>It should print “RescueAI backend is running”.'); setStatus(false, 'Backend offline'); return; }
  setStatus(true, 'C++ backend connected');
  setStep('Loading Faisalabad data…', 18);
  locData = await loadJson('data/locations.json'); const sc = await loadJson('data/scenarios.json'); app.scenarios = sc.scenarios; app.randomDesc = sc.randomDescriptions;
  const net = app.s.network.nodes;
  if (locData.locations.length !== net.length) { showBootError(`data/locations.json has ${locData.locations.length} places but the C++ backend has ${net.length}. They must match (same order as locationNames[] in Helpers.cpp).`); return; }
  frame = new Frame(locData.center[0], locData.center[1]);
  setStep('Snapping locations to the road network…', 30);
  const snaps = await Promise.all(locData.locations.map(l => snapToRoad(l.lng, l.lat)));
  app.nodes = locData.locations.map((l, i) => ({ ...l, name: net[i].name, road: snaps[i], p: frame.toLocal(snaps[i].lng, snaps[i].lat) }));
  if (snaps.some(s => !s.snapped)) toast('Road snapping service unreachable; using the raw coordinates.', 'warn');
  setStep('Building the 3D city (needs internet for map tiles)…', 45);
  const pal = paletteAt(app.hour);
  map = new maplibregl.Map({ container: 'map', style: buildStyle(pal), center: locData.center, zoom: 10.6, pitch: 0, bearing: 0, maxPitch: 85, minZoom: 9, antialias: true, attributionControl: { compact: true }, fadeDuration: 150, canvasContextAttributes: { antialias: true } });
  window.__map = map;   // debug handle (console / tests)
  scene = new Scene3D(map, frame); scene.onFrame = onFrame; cam = new CameraDirector(map, frame); window.__rescue = { app, scene, cam };
  radar = new Radar($('#radar'), () => ({
    nodes: app.nodes, edges: app.s ? app.s.network.edges : [], cam: map ? (() => { const c = map.getCenter(); const l = frame.toLocal(c.lng, c.lat); return { x: l.x, y: l.y, bearing: map.getBearing() }; })() : null,
    routes: [...app.trips.values()].filter(t => t.poly).map(t => t.poly.pts.filter((_, i) => i % 4 === 0)),
    incidents: app.s ? app.s.reports.filter(r => r.status !== 'Completed').map(r => ({ ...incPos(r), sev: r.severity, status: r.status })) : [],
    units: [...app.units.values()].map(u => ({ x: u.x, y: u.y, h: u.h, busy: u.state !== 'idle' }))
  }), (p) => focusPoint(p, { zoom: 15.4, pitch: 58, duration: 1400 }));
  let loaded = false;
  await new Promise((resolve) => { map.on('load', () => { loaded = true; resolve(); }); setTimeout(resolve, 25000); });
  if (!loaded) toast('The map is taking long to load. Check your internet connection.', 'warn');
  setStep('Placing vehicles and effects…', 75);
  setupOverlays(); setupScan(); setHour(app.hour, true);
  buildNodeMarkers(); syncUnits(); syncIncidents(); renderAll(); await restoreTrips();
  map.on('moveend', refreshTraffic); setInterval(() => { if (scene.trafficOn && !document.hidden) refreshTraffic(); }, 7000);
  const manual = (e) => { if (!e.originalEvent) return; if (cam.tracking) { cam.release(); if (app.mission) app.mission.mode = 'free'; renderCams(); } if (app.orbit) { app.orbit = false; $('#orbit-btn').classList.remove('on'); } };
  map.on('dragstart', manual); map.on('rotatestart', manual); map.on('pitchstart', manual);
  map.on('click', (e) => { if (e.originalEvent.shiftKey) { const t = `${e.lngLat.lng.toFixed(5)}, ${e.lngLat.lat.toFixed(5)}`; navigator.clipboard && navigator.clipboard.writeText(t).catch(() => {}); toast(`Coordinates copied: ${t} (lng, lat)`); } });
  map.on('error', (e) => { if (e && e.error && /Failed to fetch|NetworkError|tile/i.test(String(e.error.message || e.error))) { if (!app._tileWarn) { app._tileWarn = true; toast('Map data could not be loaded. Check your internet connection.', 'err'); } } });
  setStep('Ready', 100);
  api.health().then(h => { $('#about-text').innerHTML = `RescueAI frontend 2.0 · backend: ${UI.esc(h.backend || 'C++')} (API v${UI.esc(h.api)})<br>Map: OpenStreetMap contributors, OpenFreeMap tiles · routing geometry: OSRM · music and sounds are synthesised in your browser.`; }).catch(() => {});
  await introDone;
  setTimeout(() => {
    $('#app').classList.remove('booting');
    map.flyTo({ center: locData.center, zoom: 14.7, pitch: 60, bearing: -28, duration: 7000, essential: true });
  }, 600);
  setInterval(async () => { if (document.hidden || pollBusy || app.modal) return; pollBusy = true; try { await refresh(true); } finally { pollBusy = false; } }, SIM.pollMs);
}
boot().catch(e => { console.error(e); setStep('Startup failed', 0); showBootError('Startup failed: ' + UI.esc(e.message || e)); });
