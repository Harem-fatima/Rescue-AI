// Geometry helpers. All simulation geometry is kept in a local frame of metres
// (x = east, y = north, origin = city centre) which matches the 3D layer.
import { OSRM } from './config.js';

const R = 6378137;           // same radius Web-Mercator uses, so the 3D layer lines up
const D2R = Math.PI / 180;

export class Frame {
  constructor(lng0, lat0) { this.lng0 = lng0; this.lat0 = lat0; this.kx = R * D2R * Math.cos(lat0 * D2R); this.ky = R * D2R; }
  toLocal(lng, lat) { return { x: (lng - this.lng0) * this.kx, y: (lat - this.lat0) * this.ky }; }
  toLngLat(x, y) { return [this.lng0 + x / this.kx, this.lat0 + y / this.ky]; }
}

export function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

// Polyline with cumulative distances. pts: [{x,y}, ...]
export function makePolyline(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], out[out.length - 1]) > 0.5) out.push(pts[i]);
  const cum = [0];
  for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + dist(out[i - 1], out[i]));
  // turn angle at each vertex (radians), used to slow down in corners
  const turn = out.map(() => 0);
  for (let i = 1; i < out.length - 1; i++) {
    const a1 = Math.atan2(out[i].y - out[i - 1].y, out[i].x - out[i - 1].x);
    const a2 = Math.atan2(out[i + 1].y - out[i].y, out[i + 1].x - out[i].x);
    let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d;
    turn[i] = d;
  }
  return { pts: out, cum, turn, length: cum[cum.length - 1] };
}

// Position and heading (radians, math convention: 0 = east, CCW) at distance s along the polyline.
export function sampleAt(poly, s) {
  const n = poly.pts.length;
  if (n === 1) return { x: poly.pts[0].x, y: poly.pts[0].y, heading: 0, seg: 0 };
  s = Math.max(0, Math.min(poly.length, s));
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (poly.cum[mid] <= s) lo = mid; else hi = mid; }
  const a = poly.pts[lo], b = poly.pts[hi];
  const seg = poly.cum[hi] - poly.cum[lo] || 1;
  const t = (s - poly.cum[lo]) / seg;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading: Math.atan2(b.y - a.y, b.x - a.x), seg: lo };
}

// How sharply the road bends within `look` metres ahead of distance s (0 = straight, up to PI).
// Measured as the heading change over the window, so it also works on corners that were rounded into many small steps.
export function curvatureAhead(poly, s, look = 30) {
  const h0 = sampleAt(poly, s).heading; let worst = 0;
  for (let k = 1; k <= 4; k++) {
    const h = sampleAt(poly, s + look * k / 4).heading; let d = Math.abs(h - h0); if (d > Math.PI) d = 2 * Math.PI - d;
    worst = Math.max(worst, d);
  }
  return worst;
}

// Rounds sharp corners of a route with a short curve so a vehicle turns through an intersection instead of pivoting on it.
// The path never moves more than a few metres from the real road geometry.
export function roundCorners(pts, radius = 9, minTurn = 0.35) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], l1 = dist(a, b), l2 = dist(b, c);
    if (l1 < 0.5 || l2 < 0.5) { out.push(b); continue; }
    const a1 = Math.atan2(b.y - a.y, b.x - a.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < minTurn) { out.push(b); continue; }
    const cut = Math.min(radius * Math.tan(d / 2), l1 * 0.45, l2 * 0.45);
    const p1 = { x: b.x + (a.x - b.x) / l1 * cut, y: b.y + (a.y - b.y) / l1 * cut };
    const p2 = { x: b.x + (c.x - b.x) / l2 * cut, y: b.y + (c.y - b.y) / l2 * cut };
    for (let k = 0; k <= 8; k++) { const t = k / 8, u = 1 - t; out.push({ x: u * u * p1.x + 2 * u * t * b.x + t * t * p2.x, y: u * u * p1.y + 2 * u * t * b.y + t * t * p2.y }); }
  }
  out.push(pts[pts.length - 1]); return out;
}

export function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * t;
}
export const headingToCompassDeg = (h) => ((90 - h / D2R) % 360 + 360) % 360;

// ---------- road geometry from OSRM (visual path only; the route CHOICE comes from the C++ Dijkstra) ----------
const routeCache = new Map();
async function fetchJson(url, ms = 9000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error('http ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}

export async function snapToRoad(lng, lat) {
  const key = 'rescueai.snap.' + lng.toFixed(5) + ',' + lat.toFixed(5);
  try { const c = localStorage.getItem(key); if (c) return JSON.parse(c); } catch (e) { /* storage unavailable */ }
  try {
    const j = await fetchJson(`${OSRM}/nearest/v1/driving/${lng},${lat}?number=1`);
    const p = j.waypoints && j.waypoints[0];
    if (p && p.location) {
      const out = { lng: p.location[0], lat: p.location[1], snapped: true };
      try { localStorage.setItem(key, JSON.stringify(out)); } catch (e) { /* ignore */ }
      return out;
    }
  } catch (e) { /* offline: fall through */ }
  return { lng, lat, snapped: false };
}

// waypoints: [[lng,lat], ...]. Returns {coords:[[lng,lat]...], distance, source}
export async function roadRoute(waypoints) {
  const key = waypoints.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(';');
  if (routeCache.has(key)) return routeCache.get(key);
  let result;
  try {
    const j = await fetchJson(`${OSRM}/route/v1/driving/${key}?overview=full&geometries=geojson&continue_straight=false`);
    const r = j.routes && j.routes[0];
    if (!r) throw new Error('no route');
    result = { coords: r.geometry.coordinates, distance: r.distance, source: 'osrm' };
  } catch (e) {
    result = { coords: waypoints.slice(), distance: 0, source: 'straight' };
  }
  routeCache.set(key, result);
  return result;
}
