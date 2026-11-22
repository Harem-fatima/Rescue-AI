/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — citymap.js
   CesiumJS digital twin of Faisalabad.

   Layers, per viewer:
     · Imagery     — OpenStreetMap (real tiles) with automatic offline
                     fallback to a holographic grid (GridImageryProvider)
     · Network     — the backend's simulated road graph, drawn as glowing
                     polylines at the REAL node coordinates
     · Buildings   — procedural masses (SIMULATED heights, clearly labelled)
     · Markers     — backend locations, live incidents, rescue teams
     · Routes      — backend dijkstra() paths, drawn glowing
     · Scan mode   — N→S beam curtain + building illumination + HUD

   Nothing here computes routes — paths come from the C++ backend.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAMap = (() => {
  const CITY_CENTER = { lat: 31.4082, lon: 73.0832 };
  const HOME = { lon: CITY_CENTER.lon, lat: CITY_CENTER.lat - 0.045, height: 8200, pitch: Cesium.Math.toRadians(-52) };
  const BUILDING_COUNT = 150;

  let imageryMode = 'osm';       // 'osm' | 'grid'
  let osmAvailable = null;       // probe result
  const viewers = {};            // name -> viewer
  const layers = {};             // name -> { roads[], nodes[], incidents:Map, teams:Map, route[], scan:{} }
  const buildings = [];          // shared list of {entity, lat, lon, baseColor} per viewer owner — stored per viewer in layers

  /* ─────────── coordinate helpers ─────────── */
  const carto = (lat, lon, h = 0) => Cesium.Cartesian3.fromDegrees(lon, lat, h);
  const locPos = (i, h = 0) => { const L = LOCATIONS[i]; return carto(L.lat, L.lon, h); };

  /* ─────────── seeded PRNG (stable buildings) ─────────── */
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ─────────── canvas sprites (glow dots, pins) ─────────── */
  function makeGlowDot(color, inner = '#FFFFFF') {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, inner); grad.addColorStop(0.25, color); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return c;
  }
  function makeIncidentPin(color) {
    const c = document.createElement('canvas'); c.width = 96; c.height = 112;
    const g = c.getContext('2d');
    g.shadowColor = color; g.shadowBlur = 18;
    g.beginPath();
    g.moveTo(48, 104); g.bezierCurveTo(14, 66, 8, 46, 8, 34);
    g.arc(48, 34, 40, Math.PI * 0.78, Math.PI * 0.22, false);
    g.bezierCurveTo(88, 46, 82, 66, 48, 104);
    g.fillStyle = color; g.globalAlpha = 0.92; g.fill();
    g.globalAlpha = 1; g.lineWidth = 5; g.strokeStyle = '#FFF6F6'; g.stroke();
    g.shadowBlur = 0; g.fillStyle = '#0B0B12';
    g.beginPath(); g.arc(48, 33, 15, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#FFF'; g.font = 'bold 21px Segoe UI'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 48, 34);
    return c;
  }
  function makeStationDiamond() {
    const c = document.createElement('canvas'); c.width = c.height = 72;
    const g = c.getContext('2d');
    g.shadowColor = '#17E0FF'; g.shadowBlur = 14;
    g.beginPath(); g.moveTo(36, 4); g.lineTo(68, 36); g.lineTo(36, 68); g.lineTo(4, 36); g.closePath();
    g.fillStyle = 'rgba(23,224,255,.9)'; g.fill();
    g.shadowBlur = 0; g.lineWidth = 3.4; g.strokeStyle = '#EFFFFF'; g.stroke();
    return c;
  }

  /* ─────────── imagery ─────────── */
  async function probeOsm() {
    if (osmAvailable !== null) return osmAvailable;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch('https://tile.openstreetmap.org/16/49952/31618.png', { signal: ctrl.signal, mode: 'cors' });
      clearTimeout(t);
      osmAvailable = res.ok;
    } catch { osmAvailable = false; }
    return osmAvailable;
  }
  function makeImagery() {
    if (imageryMode === 'grid') return makeGridImagery();
    if (osmAvailable === false) return makeGridImagery();
    return new Cesium.OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/', maximumLevel: 19 });
  }
  function makeGridImagery() {
    return new Cesium.GridImageryProvider({
      cells: 6,
      backgroundColor: Cesium.Color.fromCssColorString('#030B1C'),
      color: Cesium.Color.fromCssColorString('rgba(23,120,160,0.55)'),
      glowColor: Cesium.Color.fromCssColorString('rgba(23,224,255,0.9)'),
      tileWidth: 256, tileHeight: 256
    });
  }
  function imageryBadgeText() {
    return (imageryMode === 'grid' || osmAvailable === false) ? 'HOLOGRAPHIC GRID · OFFLINE IMAGERY' : 'OSM IMAGERY · LIVE TILE FEED';
  }
  function setImagery(mode) {
    imageryMode = mode === 'grid' ? 'grid' : 'osm';
    Object.values(viewers).forEach(v => {
      v.imageryLayers.removeAll();
      v.imageryLayers.addImageryProvider(makeImagery());
    });
    updateImageryBadges();
  }
  function updateImageryBadges() {
    const badge = document.getElementById('imagery-badge');
    if (badge) badge.textContent = imageryBadgeText();
  }

  /* ─────────── viewer factory ─────────── */
  function createViewer(name, containerId, opts = {}) {
    const el = document.getElementById(containerId);
    if (!el) return null;
    const viewer = new Cesium.Viewer(el, {
      baseLayer: false,
      infoBox: false,
      selectionIndicator: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      baseLayerPicker: false,
      navigationHelpButton: false,
      animation: false,
      timeline: false,
      fullscreenButton: false,
      shouldAnimate: true
    });
    viewer.imageryLayers.addImageryProvider(makeImagery());
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#020814');
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#030B1C');
    viewer.scene.globe.enableLighting = false;
    viewer.scene.fog.enabled = false;
    viewer.scene.skyAtmosphere.show = false;
    viewer.scene.screenSpaceCameraController.enableCollisionDetection = false;
    viewer.scene.screenSpaceCameraController.minimumZoomDistance = 180;
    viewer.scene.screenSpaceCameraController.maximumZoomDistance = 26000;
    viewer.scene.postProcessStages.fxaa.enabled = true;

    flyHome(viewer, false);

    layers[name] = { roads: [], nodes: [], incidents: new Map(), teams: new Map(), route: [], routeLabels: [], scan: null, buildings: [] };
    buildCity(viewer, layers[name]);
    return viewer;
  }

  function flyHome(viewer, animate = true) {
    const dest = carto(HOME.lat, HOME.lon, HOME.height);
    const orientation = { heading: 0, pitch: HOME.pitch, roll: 0 };
    if (animate) viewer.camera.flyTo({ destination: dest, orientation, duration: 2.2, easingFunction: Cesium.EasingFunction.QUINTIC_IN_OUT });
    else { viewer.camera.setView({ destination: dest, orientation }); }
  }

  /* ─────────── static city construction ─────────── */
  function buildCity(viewer, L) {
    // Glowing network roads — backend road data comes from state; fallback to embedded copy if absent
    const roads = RAState.state?.roads || FALLBACK_ROADS;
    const roadMat = new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.28, color: Cesium.Color.fromCssColorString('rgba(23,224,255,0.85)') });
    const coreMat = new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString('#CFF9FF'));
    const seen = new Set();
    for (const r of roads) {
      const key = r.a + '-' + r.b; if (seen.has(key)) continue; seen.add(key);
      L.roads.push(viewer.entities.add({
        polyline: { positions: [locPos(r.a, 2), locPos(r.b, 2)], width: 7, material: roadMat }
      }));
      L.roads.push(viewer.entities.add({
        polyline: { positions: [locPos(r.a, 3), locPos(r.b, 3)], width: 2, material: coreMat }
      }));
      // distance label at midpoint
      const midLat = (LOCATIONS[r.a].lat + LOCATIONS[r.b].lat) / 2, midLon = (LOCATIONS[r.a].lon + LOCATIONS[r.b].lon) / 2;
      L.roads.push(viewer.entities.add({
        position: carto(midLat, midLon, 4),
        label: { text: r.distance + ' km', font: '10px Consolas', fillColor: Cesium.Color.fromCssColorString('rgba(124,234,255,0.85)'), outlineColor: Cesium.Color.BLACK, outlineWidth: 2, style: Cesium.LabelStyle.FILL_AND_OUTLINE, disableDepthTestDistance: 2000, scaleByDistance: new Cesium.NearFarScalar(500, 1.0, 9000, 0.45) }
      }));
    }

    // Location nodes: glow dot + vertical beam + label
    const nodeDot = makeGlowDot('#17E0FF');
    LOCATIONS.forEach((loc, i) => {
      L.nodes.push(viewer.entities.add({ position: carto(loc.lat, loc.lon, 30), billboard: { image: nodeDot, width: 46, height: 46, disableDepthTestDistance: Number.POSITIVE_INFINITY } }));
      L.nodes.push(viewer.entities.add({ position: carto(loc.lat, loc.lon, 150), billboard: { image: nodeDot, width: 12, height: 120, disableDepthTestDistance: Number.POSITIVE_INFINITY, color: Cesium.Color.fromCssColorString('rgba(23,224,255,0.30)') } }));
      L.nodes.push(viewer.entities.add({
        position: carto(loc.lat, loc.lon, 8),
        label: { text: loc.name.toUpperCase(), font: '600 12px Segoe UI', fillColor: Cesium.Color.fromCssColorString('#D9FBFF'), outlineColor: Cesium.Color.fromCssColorString('#02131F'), outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, 26), disableDepthTestDistance: Number.POSITIVE_INFINITY, scaleByDistance: new Cesium.NearFarScalar(700, 1.15, 12000, 0.6) }
      }));
    });

    // Procedural building masses — SIMULATED heights
    const rand = mulberry32(20261122);
    for (let i = 0; i < BUILDING_COUNT; i++) {
      const anchor = LOCATIONS[Math.floor(rand() * LOCATIONS.length)];
      const dLat = (rand() - 0.5) * 0.030, dLon = (rand() - 0.5) * 0.030;
      const w = 8 + rand() * 15, d = 8 + rand() * 15, h = 14 + Math.pow(rand(), 1.7) * 95;
      const tint = 0.75 + rand() * 0.5;
      const base = new Cesium.Color(0.055 * tint + 0.02, 0.125 * tint + 0.03, 0.215 * tint + 0.045, 0.96);
      const ent = viewer.entities.add({
        position: carto(anchor.lat + dLat, anchor.lon + dLon, h / 2),
        box: { dimensions: new Cesium.Cartesian3(w, d, h), material: base }
      });
      L.buildings.push({ entity: ent, lat: anchor.lat + dLat, h, base });
    }
  }

  /* ─────────── live dynamic markers (incidents / teams) ─────────── */
  function refreshMarkers() {
    const s = RAState.state; if (!s) return;
    const incidentPin = {}; const stationImg = makeStationDiamond();
    for (const [id, L] of Object.entries(layers)) {
      const viewer = viewers[id]; if (!viewer) continue;

      // incidents: severity-coloured pins, status-aware
      const activeIds = new Set();
      for (const r of s.reports) {
        if (r.status !== 'Pending' && r.status !== 'Assigned') continue;
        activeIds.add(r.id);
        const L0 = LOCATIONS[r.location];
        if (!incidentPin[r.severity]) incidentPin[r.severity] = makeIncidentPin(SEVERITY[r.severity].color);
        let ent = L.incidents.get(r.id);
        const pos = carto(L0.lat + 0.0011 * ((r.id % 3) - 1), L0.lon + 0.0011 * ((r.id % 5) - 2), 26);
        if (!ent) {
          ent = viewer.entities.add({
            position: pos,
            billboard: { image: incidentPin[r.severity], width: 40, height: 46, verticalOrigin: Cesium.VerticalOrigin.BOTTOM, disableDepthTestDistance: Number.POSITIVE_INFINITY },
            label: { text: r.rid, font: '700 10px Consolas', fillColor: Cesium.Color.WHITE, outlineColor: Cesium.Color.BLACK, outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, 4), disableDepthTestDistance: Number.POSITIVE_INFINITY }
          });
          ent._raIncidentId = r.id;
          L.incidents.set(r.id, ent);
        } else {
          ent.billboard.image = incidentPin[r.severity];
        }
        ent._raSeverity = r.severity;
        ent.show = true;
      }
      for (const [idKey, ent] of L.incidents) if (!activeIds.has(idKey)) { viewer.entities.remove(ent); L.incidents.delete(idKey); }

      // teams: cyan diamonds with T# labels, jittered around their node
      const teamIds = new Set();
      for (const t of s.teams) {
        teamIds.add(t.id);
        const L0 = LOCATIONS[t.location];
        const off = (t.id * 37 % 7 - 3) * 0.0009;
        const pos = carto(L0.lat - 0.0013, L0.lon + off, 14);
        let ent = L.teams.get(t.id);
        const color = t.status === 'OFFLINE' ? Cesium.Color.fromCssColorString('#4A5A68') : t.status === 'BUSY' ? Cesium.Color.fromCssColorString('#FF8A2A') : Cesium.Color.fromCssColorString('#17E0FF');
        if (!ent) {
          ent = viewer.entities.add({
            position: pos,
            billboard: { image: stationImg, width: 30, height: 30, disableDepthTestDistance: Number.POSITIVE_INFINITY, color },
            label: { text: 'T' + t.id, font: '700 10px Consolas', fillColor: Cesium.Color.fromCssColorString('#EFFFFF'), outlineColor: Cesium.Color.BLACK, outlineWidth: 3, style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, 22), disableDepthTestDistance: Number.POSITIVE_INFINITY }
          });
          ent._raTeamId = t.id;
          L.teams.set(t.id, ent);
        } else {
          ent.position = pos;
          ent.billboard.color = color;
        }
      }
      for (const [idKey, ent] of L.teams) if (!teamIds.has(idKey)) { viewer.entities.remove(ent); L.teams.delete(idKey); }
    }
  }

  /* ─────────── route drawing ─────────── */
  function clearRoute(name) {
    const L = layers[name]; const viewer = viewers[name];
    if (!L || !viewer) return;
    [...L.route, ...L.routeLabels].forEach(e => viewer.entities.remove(e));
    L.route = []; L.routeLabels = [];
  }
  function drawRoute(name, pathIndexes) {
    const L = layers[name]; const viewer = viewers[name];
    if (!L || !viewer || !pathIndexes?.length) return;
    clearRoute(name);
    const pts = pathIndexes.map(i => locPos(i, 6));
    L.route.push(viewer.entities.add({ polyline: { positions: pts, width: 11, material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.4, color: Cesium.Color.fromCssColorString('#17E0FF') }) } }));
    L.route.push(viewer.entities.add({ polyline: { positions: pts, width: 3, material: Cesium.Color.fromCssColorString('#EFFFFF') } }));
    // endpoint markers
    L.route.push(viewer.entities.add({ position: pts[0], label: { text: 'START', font: '700 9px Consolas', fillColor: Cesium.Color.fromCssColorString('#EFFFFF'), pixelOffset: new Cesium.Cartesian2(0, -14), disableDepthTestDistance: Number.POSITIVE_INFINITY, outlineColor: Cesium.Color.BLACK, outlineWidth: 2, style: Cesium.LabelStyle.FILL_AND_OUTLINE } }));
    L.route.push(viewer.entities.add({ position: pts[pts.length - 1], label: { text: 'OBJECTIVE', font: '700 9px Consolas', fillColor: Cesium.Color.fromCssColorString('#FF8A94'), pixelOffset: new Cesium.Cartesian2(0, -14), disableDepthTestDistance: Number.POSITIVE_INFINITY, outlineColor: Cesium.Color.BLACK, outlineWidth: 2, style: Cesium.LabelStyle.FILL_AND_OUTLINE } }));
  }
  function flyToPath(name, pathIndexes) {
    const viewer = viewers[name]; if (!viewer || !pathIndexes?.length) return;
    const pts = pathIndexes.map(i => locPos(i, 0));
    viewer.camera.flyToBoundingSphere(Cesium.BoundingSphere.fromPoints(pts), { duration: 1.6 });
  }

  /* ─────────── vehicle simulation ─────────── */
  const vehicle = { entity: null, lightbar: null, viewerName: null, active: false, s: 0, total: 0, pts: [], cum: [], last: null, onProgress: null, onArrive: null, teamName: '' };
  function stopVehicle() {
    vehicle.active = false;
    if (vehicle.viewerName && viewers[vehicle.viewerName]) {
      [vehicle.entity, vehicle.lightbar].forEach(e => { if (e) { try { viewers[vehicle.viewerName].entities.remove(e); } catch {} } });
    }
    vehicle.entity = vehicle.lightbar = null;
    RAAudio.sirenStop();
  }
  function startVehicle(name, pathIndexes, opts = {}) {
    stopVehicle();
    const viewer = viewers[name]; if (!viewer || pathIndexes.length < 2) return false;
    // densify with straight interpolation between nodes for smooth motion
    const dense = [];
    for (let i = 0; i < pathIndexes.length - 1; i++) {
      const A = LOCATIONS[pathIndexes[i]], B = LOCATIONS[pathIndexes[i + 1]];
      const steps = 60;
      for (let s2 = 0; s2 < steps; s2++) { const t = s2 / steps; dense.push({ lat: A.lat + (B.lat - A.lat) * t, lon: A.lon + (B.lon - A.lon) * t }); }
    }
    dense.push(LOCATIONS[pathIndexes[pathIndexes.length - 1]]);
    const cart = dense.map(p => carto(p.lat, p.lon, 3.2));
    const cum = [0];
    for (let i = 1; i < cart.length; i++) cum.push(cum[i - 1] + Cesium.Cartesian3.distance(cart[i - 1], cart[i]));
    const total = cum[cum.length - 1];

    vehicle.pts = cart; vehicle.cum = cum; vehicle.total = total; vehicle.s = 0; vehicle.active = true;
    vehicle.viewerName = name; vehicle.onProgress = opts.onProgress || null; vehicle.onArrive = opts.onArrive || null; vehicle.teamName = opts.teamName || 'TEAM';

    vehicle.entity = viewer.entities.add({
      position: cart[0],
      orientation: Cesium.Transforms.headingPitchRollQuaternion(cart[0], new Cesium.HeadingPitchRoll(0, 0, 0)),
      box: { dimensions: new Cesium.Cartesian3(5.4, 2.3, 2.5), material: Cesium.Color.fromCssColorString('#E9EDEF'), outline: false }
    });
    vehicle.lightbar = viewer.entities.add({
      position: cart[0],
      box: { dimensions: new Cesium.Cartesian3(1.7, 2.0, 0.55), material: Cesium.Color.fromCssColorString('#FF2E4D') }
    });
    RAAudio.sirenStart();

    let lastT = null;
    const SIM_SECONDS = 17;                 // cinematic, time-compressed
    const speed = total / SIM_SECONDS;

    vehicle._remove = viewer.scene.preRender.addEventListener(() => {
      const nowMs = performance.now();
      if (vehicle.last) { /* frame delta via stored clock below */ }
      if (lastT === null) lastT = nowMs;
      const dt = Math.min(0.05, (nowMs - lastT) / 1000); lastT = nowMs;
      if (!vehicle.active) return;

      vehicle.s = Math.min(vehicle.total, vehicle.s + speed * dt);
      // locate segment
      let i = 1; while (i < vehicle.cum.length - 1 && vehicle.cum[i] < vehicle.s) i++;
      const segLen = vehicle.cum[i] - vehicle.cum[i - 1] || 1;
      const t = (vehicle.s - vehicle.cum[i - 1]) / segLen;
      const A = Cesium.Cartographic.fromCartesian(vehicle.pts[i - 1]);
      const B = Cesium.Cartographic.fromCartesian(vehicle.pts[i]);
      const lat = Cesium.Math.toDegrees(A.latitude + (B.latitude - A.latitude) * t);
      const lon = Cesium.Math.toDegrees(A.longitude + (B.longitude - A.longitude) * t);
      const heading = Math.atan2(B.longitude - A.longitude, B.latitude - A.latitude);
      const pos = carto(lat, lon, 3.2);
      vehicle.entity.position = pos;
      vehicle.entity.orientation = Cesium.Transforms.headingPitchRollQuaternion(pos, new Cesium.HeadingPitchRoll(heading, 0, 0));
      vehicle.lightbar.position = carto(lat, lon, 5.6);
      vehicle.lightbar.box.material = new Cesium.ColorMaterialProperty(Math.floor(nowMs / 320) % 2 ? Cesium.Color.fromCssColorString('#FF2E4D') : Cesium.Color.fromCssColorString('#2E7DFF'));

      const remainingM = vehicle.total - vehicle.s;
      vehicle.onProgress && vehicle.onProgress({ remainingKm: remainingM / 1000, totalKm: vehicle.total / 1000, fraction: vehicle.total ? vehicle.s / vehicle.total : 1 });

      if (vehicle.s >= vehicle.total) {
        vehicle.active = false;
        RAAudio.sirenStop();
        vehicle._remove && vehicle._remove();
        vehicle.onArrive && vehicle.onArrive();
      }
    });
    return true;
  }

  /* ─────────── CITY SCANNING MODE ─────────── */
  const scan = { active: false, lat: 0, dir: 1, minLat: 31.386, maxLat: 31.428, timer: null };
  function setScan(on) {
    scan.active = !!on;
    const hud = document.getElementById('scan-hud');
    if (hud) hud.hidden = !scan.active;
    const btn = document.getElementById('btn-scan-mode');
    if (btn) btn.setAttribute('aria-pressed', String(scan.active));

    Object.entries(viewers).forEach(([name, viewer]) => startScanFor(viewer, layers[name], scan.active));
    if (!scan.remove && scan.active) {
      scan.lat = scan.minLat; scan.dir = 1;
      let lastT = null;
      const step = () => {
        if (!scan.active) return;
        const nowMs = performance.now();
        if (lastT === null) lastT = nowMs;
        const dt = Math.min(0.05, (nowMs - lastT) / 1000); lastT = nowMs;
        scan.lat += scan.dir * 0.0042 * dt;
        if (scan.lat >= scan.maxLat) { scan.lat = scan.maxLat; scan.dir = -1; }
        else if (scan.lat <= scan.minLat) { scan.lat = scan.minLat; scan.dir = 1; }
        Object.entries(viewers).forEach(([name, viewer]) => updateScanFor(viewer, layers[name], scan.lat));
        const status = document.getElementById('scan-hud-status');
        if (status) status.textContent = `Sweep ${(((scan.maxLat - scan.lat) / (scan.maxLat - scan.minLat)) * 100).toFixed(0)}% · beam ${(scan.lat).toFixed(4)}°N`;
      };
      scan.timer = setInterval(step, 33);
    }
    if (!scan.active && scan.timer) { clearInterval(scan.timer); scan.timer = null; }
    if (!scan.active) Object.entries(viewers).forEach(([n, v]) => teardownScan(v, layers[n]));
  }
  function startScanFor(viewer, L, on) {
    if (!L) return;
    teardownScan(viewer, L);
    if (!on) return;
    const west = 73.062, east = 73.104;
    L.scan = {
      wall: viewer.entities.add({ wall: { positions: [carto(31.4, west, 300), carto(31.4, east, 300)], minimumHeights: [0, 0], maximumHeights: [300, 300], material: new Cesium.ColorMaterialProperty(Cesium.Color.fromCssColorString('rgba(23,224,255,0.34)')) } }),
      band: viewer.entities.add({ rectangle: { coordinates: Cesium.Rectangle.fromDegrees(west, 31.3985, east, 31.4015), material: Cesium.Color.fromCssColorString('rgba(23,224,255,0.10)'), height: 1 } })
    };
  }
  function teardownScan(viewer, L) {
    if (!L?.scan) return;
    try { viewer.entities.remove(L.scan.wall); viewer.entities.remove(L.scan.band); } catch {}
    L.scan = null;
    L.buildings.forEach(b => { b.entity.box.material = b.base; });
    (L.incidents || new Map()).forEach(e => { if (e.billboard) e.billboard.scale = 1; });
  }
  function updateScanFor(viewer, L, lat) {
    if (!L?.scan) return;
    const west = 73.062, east = 73.104;
    L.scan.wall.wall.positions = new Cesium.ConstantProperty([carto(lat, west, 300), carto(lat, east, 300)]);
    L.scan.band.rectangle.coordinates = new Cesium.ConstantProperty(Cesium.Rectangle.fromDegrees(west, lat - 0.0016, east, lat + 0.0016));
    for (const b of L.buildings) {
      const dist = Math.abs(b.lat - lat);
      b.entity.box.material = dist < 0.0022
        ? Cesium.Color.fromCssColorString('rgba(46,232,255,0.95)')
        : b.base;
    }
    (L.incidents || new Map()).forEach(e => { if (e.billboard) e.billboard.scale = 1.55; });
  }

  /* ─────────── init API ─────────── */
  const FALLBACK_ROADS = [{ a: 0, b: 1, distance: 4 }, { a: 0, b: 6, distance: 1 }, { a: 0, b: 7, distance: 3 }, { a: 0, b: 3, distance: 5 }, { a: 1, b: 2, distance: 2 }, { a: 1, b: 4, distance: 2 }, { a: 2, b: 3, distance: 2 }, { a: 2, b: 5, distance: 2 }, { a: 3, b: 4, distance: 2 }, { a: 4, b: 5, distance: 1 }, { a: 6, b: 4, distance: 3 }];

  async function init(name, containerId) {
    imageryMode = localStorage.getItem('ra.imagery') === 'grid' ? 'grid' : 'osm';
    await probeOsm();
    const viewer = createViewer(name, containerId);
    if (viewer) viewers[name] = viewer;
    else viewers[name] = null;
    updateImageryBadges();
    return !!viewer;
  }
  function getViewer(name) { return viewers[name]; }
  function resize(name) { const v = viewers[name]; if (v) v.resize(); }

  function flyToLocation(i, height = 2600) {
    const v = viewers.dashboard || Object.values(viewers)[0]; if (!v) return;
    const L = LOCATIONS[i];
    v.camera.flyTo({ destination: carto(L.lat, L.lon, height), orientation: { heading: 0, pitch: -0.62, roll: 0 }, duration: 1.6 });
  }
  function flyHomeDashboard(animate = true) { const v = viewers.dashboard; if (v) flyHome(v, animate); }
  function flyToHighestSeverity() {
    const s = RAState.state; if (!s) return false;
    const active = s.reports.filter(r => r.status === 'Pending' || r.status === 'Assigned');
    if (!active.length) return false;
    active.sort((a, b) => b.severity - a.severity || a.id - b.id);
    flyToLocation(active[0].location, 2400);
    return true;
  }
  function pickEntity(name, x, y) {
    const v = viewers[name]; if (!v) return null;
    const picked = v.scene.pick(new Cesium.Cartesian2(x, y));
    return picked?.id || null;
  }

  return {
    init, resize, getViewer,
    refreshMarkers, drawRoute, clearRoute, flyToPath, flyToLocation, flyToHighestSeverity,
    flyHomeDashboard, flyTo: flyHomeDashboard,
    startVehicle, stopVehicle,
    setScan, toggleScan: () => setScan(!scan.active), scanActive: () => scan.active,
    setImagery, updateImageryBadges,
    pickEntity, flyHome
  };
})();
window.RAMap = RAMap;
