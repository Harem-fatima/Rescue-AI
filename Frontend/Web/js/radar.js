/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — radar.js
   Module 7 · Emergency Radar — canvas polar sweep, connected to live
   backend state. Centre = Clock Tower reference node. Ring spacing 1 km,
   max range 4 km. Not radar hardware — a visualisation layer.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RARadar = (() => {
  const { $ } = RAUI;
  const canvas = () => $('#radar-canvas');
  const MAX_RANGE_KM = 4;
  const CENTER = LOCATIONS[0]; // Clock Tower
  const KM_PER_DEG_LAT = 110.57, KM_PER_DEG_LON_AT = lat => 111.32 * Math.cos(lat * Math.PI / 180);

  let blips = [];           // {x,y,kind:'incident'|'team', ref, sev}
  let sweep = 0;            // radians
  let hovered = null;
  let rafId = null;
  let lastFrame = 0;
  let size = { w: 600, h: 600, dpr: 1 };

  const SHOW = () => ({ incidents: $('#radar-toggle-incidents').checked, units: $('#radar-toggle-units').checked, sweep: $('#radar-toggle-sweep').checked });

  function project(lat, lon, cx, cy, R) {
    const dLatKm = (lat - CENTER.lat) * KM_PER_DEG_LAT;
    const dLonKm = (lon - CENTER.lon) * KM_PER_DEG_LON_AT(CENTER.lat);
    return { x: cx + (dLonKm / MAX_RANGE_KM) * R, y: cy - (dLatKm / MAX_RANGE_KM) * R, dLatKm, dLonKm };
  }
  function distKm(lat, lon) {
    const dLatKm = (lat - CENTER.lat) * KM_PER_DEG_LAT;
    const dLonKm = (lon - CENTER.lon) * KM_PER_DEG_LON_AT(CENTER.lat);
    return Math.hypot(dLatKm, dLonKm);
  }

  function resize() {
    const c = canvas(); if (!c) return;
    const rect = c.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    size = { w: rect.width, h: rect.height, dpr };
    c.width = Math.max(1, Math.floor(rect.width * dpr));
    c.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  function plot() {
    const s = RAState.state; if (!s) { blips = []; return; }
    blips = [];
    for (const r of s.reports) {
      if (r.status !== 'Pending' && r.status !== 'Assigned') continue;
      const L = LOCATIONS[r.location];
      blips.push({ kind: 'incident', ref: r, lat: L.lat, lon: L.lon, sev: r.severity, phase: (r.id * 0.7) % (Math.PI * 2) });
    }
    for (const t of s.teams) {
      const L = LOCATIONS[t.location];
      blips.push({ kind: 'team', ref: t, lat: L.lat - 0.0008, lon: L.lon + ((t.id * 37 % 5) - 2) * 0.0012, status: t.status, phase: t.id * 1.3 });
    }
  }

  function draw(ts) {
    rafId = requestAnimationFrame(draw);
    const c = canvas(); if (!c || RAState.ui.screen !== 'radar') { return; }
    const dt = Math.min(0.05, (ts - lastFrame) / 1000 || 0); lastFrame = ts;
    const g = c.getContext('2d');
    const { w, h, dpr } = size;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    const cx = w / 2, cy = h / 2;
    const R = Math.min(w, h) / 2 - 46;
    if (R < 60) return;

    // background glow
    const bg = g.createRadialGradient(cx, cy, 0, cx, cy, R + 40);
    bg.addColorStop(0, 'rgba(10,40,66,0.55)'); bg.addColorStop(0.75, 'rgba(4,12,26,0.15)'); bg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);

    // range rings
    for (let km = 1; km <= MAX_RANGE_KM; km++) {
      g.beginPath(); g.arc(cx, cy, (km / MAX_RANGE_KM) * R, 0, Math.PI * 2);
      g.strokeStyle = km === MAX_RANGE_KM ? 'rgba(23,224,255,0.55)' : 'rgba(23,224,255,0.20)';
      g.lineWidth = km === MAX_RANGE_KM ? 1.6 : 1;
      if (km !== MAX_RANGE_KM) g.setLineDash([4, 6]); else g.setLineDash([]);
      g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(124,234,255,0.55)'; g.font = '9px Consolas'; g.textAlign = 'left';
      g.fillText(km + ' KM', cx + (km / MAX_RANGE_KM) * R + 5, cy + 3);
    }
    // crosshair
    g.strokeStyle = 'rgba(23,224,255,0.16)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    // bearing ticks
    for (let deg = 0; deg < 360; deg += 30) {
      const a = (deg - 90) * Math.PI / 180;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * (R - 10), cy + Math.sin(a) * (R - 10));
      g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      g.strokeStyle = 'rgba(23,224,255,0.45)'; g.lineWidth = 2; g.stroke();
    }
    // cardinal labels
    g.fillStyle = 'rgba(124,234,255,0.8)'; g.font = '700 12px Consolas'; g.textAlign = 'center';
    g.fillText('N', cx, cy - R - 12); g.fillText('S', cx, cy + R + 18);
    g.fillText('E', cx + R + 14, cy + 4); g.fillText('W', cx - R - 14, cy + 4);

    // sweep (conic gradient wedge + leading line + trailing fade)
    const showSweep = SHOW().sweep;
    if (showSweep) sweep = (sweep + dt * 0.85) % (Math.PI * 2);
    if (showSweep) {
      try {
        const grad = g.createConicGradient(sweep - Math.PI / 2, cx, cy);
        grad.addColorStop(0, 'rgba(23,224,255,0.42)');
        grad.addColorStop(0.09, 'rgba(23,224,255,0.16)');
        grad.addColorStop(0.22, 'rgba(23,224,255,0.02)');
        grad.addColorStop(0.25, 'rgba(23,224,255,0)');
        grad.addColorStop(1, 'rgba(23,224,255,0)');
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = grad; g.fill();
      } catch {
        // older engines: rotating line only
      }
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(sweep - Math.PI / 2) * R, cy + Math.sin(sweep - Math.PI / 2) * R);
      g.strokeStyle = 'rgba(160,255,255,0.9)'; g.lineWidth = 2; g.shadowColor = '#17E0FF'; g.shadowBlur = 12; g.stroke(); g.shadowBlur = 0;
    }

    // static node dots (the 8 backend nodes)
    g.font = '8.5px Segoe UI';
    LOCATIONS.forEach((L, i) => {
      const p = project(L.lat, L.lon, cx, cy, R);
      g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2);
      g.fillStyle = 'rgba(124,234,255,0.5)'; g.fill();
    });

    // blips
    const t = ts / 1000;
    const show = SHOW();
    blips = blips.map(b => ({ ...b, ...project(b.lat, b.lon, cx, cy, R) }));
    for (const b of blips) {
      if (b.kind === 'incident' && !show.incidents) continue;
      if (b.kind === 'team' && !show.units) continue;
      const pulse = 1 + 0.28 * Math.sin(t * 2.6 + b.phase);
      if (b.kind === 'incident') {
        const color = b.sev >= 4 ? '#FF2E4D' : b.sev === 3 ? '#FF8A2A' : '#56CCF2';
        // echo ring
        const echo = (t * 0.6 + b.phase / (Math.PI * 2)) % 1;
        g.beginPath(); g.arc(b.x, b.y, 6 + echo * 26, 0, Math.PI * 2);
        g.strokeStyle = color.replace(')', `,${(1 - echo) * 0.5})`).replace('#FF2E4D', `rgba(255,46,77,${(1 - echo) * 0.5})`).replace('#FF8A2A', `rgba(255,138,42,${(1 - echo) * 0.5})`).replace('#56CCF2', `rgba(86,204,242,${(1 - echo) * 0.5})`);
        g.lineWidth = 1.6; g.stroke();
        g.beginPath(); g.arc(b.x, b.y, 5.4 * pulse, 0, Math.PI * 2);
        g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 14; g.fill(); g.shadowBlur = 0;
        g.beginPath(); g.arc(b.x, b.y, 2, 0, Math.PI * 2); g.fillStyle = '#FFF'; g.fill();
      } else {
        const offline = b.status === 'OFFLINE', busy = b.status === 'BUSY';
        const color = offline ? '#5E7484' : busy ? '#FFC24B' : '#17E0FF';
        g.save(); g.translate(b.x, b.y); g.rotate(Math.PI / 4);
        g.fillStyle = color; g.shadowColor = color; g.shadowBlur = offline ? 0 : 10;
        const s2 = 5.2 * pulse;
        g.fillRect(-s2 / 2, -s2 / 2, s2, s2); g.restore(); g.shadowBlur = 0;
      }
      if (hovered === b) {
        g.beginPath(); g.arc(b.x, b.y, 15, 0, Math.PI * 2);
        g.strokeStyle = '#EFFFFF'; g.lineWidth = 1.2; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]);
      }
    }
  }

  function nearestBlip(x, y) {
    let best = null, bestD = 16;
    for (const b of blips) {
      const d = Math.hypot((b.x ?? 0) - x, (b.y ?? 0) - y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  function handleMove(e) {
    const c = canvas(); const rect = c.getBoundingClientRect();
    const x = (e.clientX - rect.left), y = (e.clientY - rect.top);
    hovered = nearestBlip(x, y);
    c.style.cursor = hovered ? 'pointer' : 'crosshair';
  }
  function handleClick(e) {
    const c = canvas(); const rect = c.getBoundingClientRect();
    const x = (e.clientX - rect.left), y = (e.clientY - rect.top);
    const b = nearestBlip(x, y);
    const out = $('#radar-readout-body');
    if (!b) { out.innerHTML = 'No contact at that position. Blips are plotted from live backend state relative to the Clock Tower reference node.'; return; }
    RAAudio.click();
    const dKm = distKm(b.lat, b.lon).toFixed(2);
    if (b.kind === 'incident') {
      const r = b.ref;
      out.innerHTML = `<b>${RAu.esc(r.rid)} — ${RAu.esc(r.type)}</b><br/>Severity ${r.severity} (${RAu.esc(r.severityLabel)}) · Status <b>${RAu.esc(r.status)}</b><br/>Location: ${RAu.esc(r.locationName)}<br/>Range from Clock Tower: <b>${dKm} km</b><br/>Bearing: ${bearing(CENTER.lat, CENTER.lon, b.lat, b.lon)}°`;
    } else {
      const t = b.ref;
      out.innerHTML = `<b>TEAM T${t.id} — ${RAu.esc(t.name)}</b><br/>Status <b>${RAu.esc(t.status)}</b><br/>Base: ${RAu.esc(t.locationName)}<br/>Jobs completed: ${t.completedJobs}<br/>Range from Clock Tower: <b>${dKm} km</b>`;
    }
  }
  function bearing(lat1, lon1, lat2, lon2) {
    const φ1 = lat1 * Math.PI / 180, φ2 = lat2 * Math.PI / 180, Δλ = (lon2 - lon1) * Math.PI / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return ((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360 | 0;
  }

  function wire() {
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('ra:screen', e => { if (e.detail.screen === 'radar') { resize(); } });
    const c = canvas();
    c.addEventListener('mousemove', handleMove);
    c.addEventListener('click', handleClick);
    ['radar-toggle-incidents', 'radar-toggle-units', 'radar-toggle-sweep'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => RAAudio.click());
    });
    $('#btn-radar-refresh').addEventListener('click', async () => { RAAudio.click(); await RAu.sync('radar'); plot(); RAUI.toast('info', 'RADAR SYNCED', 'Blips replotted from the live backend.'); });
    plot();
    rafId = requestAnimationFrame(draw);
  }

  function render() { plot(); }

  return { wire, render };
})();
window.RARadar = RARadar;
