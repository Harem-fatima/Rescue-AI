// Custom map style for OpenMapTiles-schema vector tiles (OpenStreetMap data served by OpenFreeMap),
// plus the time-of-day palette that drives map colours, lighting, sky and the 3D scene.
import { TILES_URL, GLYPHS, FONT } from './config.js';

// Blue "digital twin" palettes. Night is the signature look: deep navy ground, glowing cyan streets and building outlines.
const NIGHT = { land:'#040a18', water:'#03233f', park:'#061a30', res:'#050e1f', ind:'#07122a', civic:'#061a2c', roadMinor:'#0f2f52', roadMajor:'#1b5084', casing:'#02060f', bldgLow:'#0a3358', bldgHigh:'#35b0f0', label:'#8fd0ff', halo:'#020611', skyTop:'#01040d', skyHor:'#0b2c58', fog:'#061633', glow:'#33c9ff', lightColor:'#7fb8ff', lightInt:0.4, hemiSky:'#3a78c8', hemiGround:'#0a1630', hemiInt:0.95, sunColor:'#5aa6ff', sunInt:0.55, night:1 };
const KEYS = [
  [0,    NIGHT],
  [5.0,  NIGHT],
  [6.6,  { land:'#16294a', water:'#25507c', park:'#1d3a57', res:'#1a2f52', ind:'#1c3258', civic:'#1c3b58', roadMinor:'#33567f', roadMajor:'#5d8dbd', casing:'#0c1830', bldgLow:'#2c5384', bldgHigh:'#7fc0f5', label:'#e6f3ff', halo:'#0c1830', skyTop:'#2b4f8c', skyHor:'#f2b48a', fog:'#8fa8cc', glow:'#4fd1ff', lightColor:'#dbe8ff', lightInt:0.5, hemiSky:'#8fb4e6', hemiGround:'#34486c', hemiInt:0.95, sunColor:'#ffd2b0', sunInt:1.0, night:0.45 }],
  [9,    { land:'#8fa9c9', water:'#4a86bd', park:'#7fa6c0', res:'#9db4d0', ind:'#92abc9', civic:'#86a9c4', roadMinor:'#cfe0f3', roadMajor:'#eef6ff', casing:'#5f7fa5', bldgLow:'#96b6dc', bldgHigh:'#e2f1ff', label:'#16314f', halo:'#e6f1fc', skyTop:'#3f86d8', skyHor:'#cfe3f7', fog:'#b9d2ea', glow:'#4fd1ff', lightColor:'#f4f9ff', lightInt:0.55, hemiSky:'#cfe4fa', hemiGround:'#8aa0bc', hemiInt:1.0, sunColor:'#f4f9ff', sunInt:1.5, night:0 }],
  [16.5, { land:'#90a8c6', water:'#4a86bd', park:'#80a5be', res:'#9eb3cc', ind:'#93aac6', civic:'#87a8c2', roadMinor:'#cfdff0', roadMajor:'#eef5fc', casing:'#617fa3', bldgLow:'#9ab5d6', bldgHigh:'#e6f0fb', label:'#16314f', halo:'#e8f1fa', skyTop:'#4a86d0', skyHor:'#dbe6f2', fog:'#bdd0e4', glow:'#4fd1ff', lightColor:'#fff6ea', lightInt:0.55, hemiSky:'#cfe0f4', hemiGround:'#8a9db6', hemiInt:1.0, sunColor:'#fff0dc', sunInt:1.5, night:0.05 }],
  [18.3, { land:'#0f1d3a', water:'#143a66', park:'#122a4a', res:'#10203f', ind:'#13264a', civic:'#12294a', roadMinor:'#274a78', roadMajor:'#3f78b4', casing:'#070f22', bldgLow:'#1c4a82', bldgHigh:'#5fb6f2', label:'#cfe8ff', halo:'#070f22', skyTop:'#1c3566', skyHor:'#f08a66', fog:'#5a6e9c', glow:'#45ccff', lightColor:'#ffd0b4', lightInt:0.45, hemiSky:'#6f95d6', hemiGround:'#243a64', hemiInt:0.9, sunColor:'#ff9a6e', sunInt:0.9, night:0.6 }],
  [19.8, { land:'#0a1530', water:'#0e2d54', park:'#0c2140', res:'#0b1832', ind:'#0d1d3c', civic:'#0c2340', roadMinor:'#1a3c68', roadMajor:'#2d62a0', casing:'#040a1a', bldgLow:'#143c6e', bldgHigh:'#4aa8ee', label:'#b8dcff', halo:'#040a1a', skyTop:'#0d1a44', skyHor:'#6a4a9a', fog:'#2c3c70', glow:'#3fc8ff', lightColor:'#a8b8f0', lightInt:0.38, hemiSky:'#4f78c8', hemiGround:'#16264c', hemiInt:0.85, sunColor:'#9a86e0', sunInt:0.6, night:0.85 }],
  [21.5, NIGHT],
  [24,   NIGHT]
];
export const PRESET_HOURS = { day: 12.5, dusk: 19.2, night: 23.2 };

const hex2rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lerpHex = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v + (B[i] - v) * t)); };

export function paletteAt(hour) {
  hour = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
  const [h0, p0] = KEYS[i], [h1, p1] = KEYS[i + 1];
  const t = h1 === h0 ? 0 : (hour - h0) / (h1 - h0);
  const out = {};
  for (const k of Object.keys(p0)) out[k] = typeof p0[k] === 'string' ? lerpHex(p0[k], p1[k], t) : p0[k] + (p1[k] - p0[k]) * t;
  // sun / moon direction (vector pointing toward the light, local frame: x east, y north, z up)
  const day = hour > 5.8 && hour < 19;
  const tt = Math.min(1, Math.max(0, (hour - 6) / 13));
  const el = (8 + Math.sin(Math.PI * tt) * 57) * Math.PI / 180;
  const sun = [Math.cos(el) * Math.cos(Math.PI * tt), -Math.cos(el) * Math.sin(Math.PI * tt), Math.sin(el)];
  const moon = [-0.45, 0.5, 0.74];
  const w = day ? Math.max(0, 1 - out.night * 0.9) : 0;
  const v = [0, 1, 2].map(k => moon[k] + (sun[k] - moon[k]) * w);
  const L = Math.hypot(...v); out.lightVec = v.map(a => a / L);
  out.hour = hour;
  return out;
}

const ROADS = [
  { id: 'minor',     classes: ['minor', 'service', 'track', 'busway'],  stops: [12, 0.3, 14, 1.2, 16, 4, 19, 14], col: 'roadMinor', minzoom: 12 },
  { id: 'tertiary',  classes: ['tertiary'],                             stops: [11, 0.4, 14, 2, 16, 6, 19, 20],   col: 'roadMinor', minzoom: 10 },
  { id: 'secondary', classes: ['secondary'],                            stops: [10, 0.6, 14, 3, 16, 8, 19, 26],   col: 'roadMajor', minzoom: 9 },
  { id: 'primary',   classes: ['primary'],                              stops: [9, 0.8, 14, 4, 16, 10, 19, 30],   col: 'roadMajor', minzoom: 8 },
  { id: 'trunk',     classes: ['trunk', 'motorway'],                    stops: [8, 1, 14, 5, 16, 12, 19, 34],     col: 'roadMajor', minzoom: 6 }
];
const widthExpr = (stops, extra = 0) => ['interpolate', ['exponential', 1.4], ['zoom'], ...stops.map((v, i) => (i % 2 ? v + (extra ? extra : 0) : v))];
const nameExpr = ['coalesce', ['get', 'name:en'], ['get', 'name']];
const H = ['coalesce', ['get', 'render_height'], 6];

export const THEME_LAYERS = {}; // filled in buildStyle: layer id -> [paint prop, palette key]

// Approximate projected shadows. MapLibre has no shadow casting, so a few translucent copies of each footprint are
// stepped away from the sun. Offsets are given in metres and converted to pixels per zoom (m / metres-per-pixel).
const SHADOWS = [
  { id: 'shd-a', filter: null,                        reach: 4,  w: 0.5 }, { id: 'shd-b', filter: null,                        reach: 8,  w: 1 },
  { id: 'shd-c', filter: ['>', H, 20],                reach: 18, w: 0.5 }, { id: 'shd-d', filter: ['>', H, 20],                reach: 32, w: 1 }
];
const mpp = (z) => 66800 / Math.pow(2, z);
function shadowTranslate(dir, reach) {   // dir = unit vector (east, north) the shadow falls toward
  const px = (m, z) => [dir[0] * m / mpp(z), -dir[1] * m / mpp(z)];   // screen y points south
  return ['interpolate', ['exponential', 1.2], ['zoom'], 14.5, ['literal', px(reach, 14.5)], 17, ['literal', px(reach, 17)], 19.5, ['literal', px(reach, 19.5)]];
}
function shadowParams(pal) {
  const lv = pal.lightVec, e = Math.max(0.15, lv[2]), cot = Math.min(3, Math.sqrt(Math.max(0, 1 - e * e)) / e);
  const len = Math.hypot(lv[0], lv[1]) || 1, dir = [-lv[0] / len, -lv[1] / len];
  const strength = Math.max(0, Math.min(1, pal.sunInt / 1.5)) * (1 - pal.night * 0.85);
  return { dir, k: Math.max(0.35, cot), opacity: 0.2 * strength };
}

export function buildStyle(pal) {
  const layers = [];
  const add = (l, theme) => { layers.push(l); if (theme) THEME_LAYERS[l.id] = theme; };
  add({ id: 'bg', type: 'background', paint: { 'background-color': pal.land } }, [['background-color', 'land']]);
  add({ id: 'landcover', type: 'fill', source: 'om', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]], paint: { 'fill-color': pal.park, 'fill-opacity': 0.6 } }, [['fill-color', 'park']]);
  add({ id: 'lu-res', type: 'fill', source: 'om', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood']]], paint: { 'fill-color': pal.res } }, [['fill-color', 'res']]);
  add({ id: 'lu-ind', type: 'fill', source: 'om', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['industrial', 'commercial', 'retail']]], paint: { 'fill-color': pal.ind } }, [['fill-color', 'ind']]);
  add({ id: 'lu-civic', type: 'fill', source: 'om', 'source-layer': 'landuse', filter: ['in', ['get', 'class'], ['literal', ['hospital', 'school', 'university', 'stadium', 'playground', 'pitch', 'cemetery']]], paint: { 'fill-color': pal.civic } }, [['fill-color', 'civic']]);
  add({ id: 'park', type: 'fill', source: 'om', 'source-layer': 'park', paint: { 'fill-color': pal.park, 'fill-opacity': 0.85 } }, [['fill-color', 'park']]);
  add({ id: 'water', type: 'fill', source: 'om', 'source-layer': 'water', paint: { 'fill-color': pal.water } }, [['fill-color', 'water']]);
  add({ id: 'waterway', type: 'line', source: 'om', 'source-layer': 'waterway', paint: { 'line-color': pal.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 3] } }, [['line-color', 'water']]);

  const roadFilter = (r) => ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'class'], ['literal', r.classes]], ['!=', ['get', 'brunnel'], 'tunnel']];
  // soft warm light spilling from streets after dark (opacity is driven by the night factor in applyTheme)
  for (const [id, classes, w] of [['glow-minor', ['minor', 'service', 'tertiary'], 1.0], ['glow-major', ['secondary', 'primary', 'trunk', 'motorway'], 1.8]])
    add({ id, type: 'line', source: 'om', 'source-layer': 'transportation', minzoom: 12.5, filter: ['all', ['==', ['geometry-type'], 'LineString'], ['in', ['get', 'class'], ['literal', classes]]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.glow, 'line-opacity': 0, 'line-blur': 6, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 4 * w, 16, 16 * w, 19, 42 * w] } }, [['line-color', 'glow']]);
  for (const r of ROADS) add({ id: 'road-' + r.id + '-casing', type: 'line', source: 'om', 'source-layer': 'transportation', minzoom: r.minzoom, filter: roadFilter(r), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal.casing, 'line-width': widthExpr(r.stops.map((v, i) => i % 2 ? v * 1.0 + 0.9 : v)) } }, [['line-color', 'casing']]);
  for (const r of ROADS) add({ id: 'road-' + r.id, type: 'line', source: 'om', 'source-layer': 'transportation', minzoom: r.minzoom, filter: roadFilter(r), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': pal[r.col], 'line-width': widthExpr(r.stops) } }, [['line-color', r.col]]);

  // glowing building footprints (the 'digital twin' outline); strength follows the night factor in applyTheme
  add({ id: 'bldg-edge', type: 'line', source: 'om', 'source-layer': 'building', minzoom: 13.5, paint: { 'line-color': pal.glow, 'line-opacity': 0.3, 'line-blur': 1.2, 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.5, 17, 1.6, 19, 3] } }, [['line-color', 'glow']]);
  const sp = shadowParams(pal);
  for (const s of SHADOWS) add({ id: s.id, type: 'fill', source: 'om', 'source-layer': 'building', minzoom: 14.5, ...(s.filter ? { filter: s.filter } : {}), paint: { 'fill-color': '#05070a', 'fill-opacity': sp.opacity * s.w, 'fill-translate': shadowTranslate(sp.dir, s.reach * sp.k), 'fill-translate-anchor': 'map', 'fill-antialias': false } });

  add({
    id: 'buildings', type: 'fill-extrusion', source: 'om', 'source-layer': 'building', minzoom: 12.5,
    paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], H, 0, pal.bldgLow, 60, pal.bldgHigh],
      'fill-extrusion-height': ['max', H, 5],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.97, 'fill-extrusion-vertical-gradient': true
    }
  });

  const txt = { 'text-font': FONT, 'text-field': nameExpr };
  add({ id: 'label-road', type: 'symbol', source: 'om', 'source-layer': 'transportation_name', minzoom: 14.6, filter: ['has', 'name'], layout: { ...txt, 'symbol-placement': 'line', 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13], 'text-letter-spacing': 0.06 }, paint: { 'text-color': pal.label, 'text-halo-color': pal.halo, 'text-halo-width': 1.6 } }, [['text-color', 'label'], ['text-halo-color', 'halo']]);
  add({ id: 'label-poi', type: 'symbol', source: 'om', 'source-layer': 'poi', minzoom: 14.5, filter: ['in', ['get', 'class'], ['literal', ['hospital', 'fire_station', 'police']]], layout: { ...txt, 'text-size': 11, 'text-offset': [0, 0.6], 'text-anchor': 'top', 'text-transform': 'uppercase', 'text-letter-spacing': 0.08 }, paint: { 'text-color': pal.label, 'text-halo-color': pal.halo, 'text-halo-width': 1.6 } }, [['text-color', 'label'], ['text-halo-color', 'halo']]);
  add({ id: 'label-place', type: 'symbol', source: 'om', 'source-layer': 'place', maxzoom: 17, filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb', 'neighbourhood', 'quarter', 'village']]], layout: { ...txt, 'text-size': ['match', ['get', 'class'], 'city', 22, 'town', 16, 'suburb', 13, 11], 'text-transform': 'uppercase', 'text-letter-spacing': 0.14, 'text-max-width': 8 }, paint: { 'text-color': pal.label, 'text-halo-color': pal.halo, 'text-halo-width': 1.8, 'text-opacity': 0.9 } }, [['text-color', 'label'], ['text-halo-color', 'halo']]);

  const az = Math.atan2(pal.lightVec[0], pal.lightVec[1]) * 180 / Math.PI;
  const pol = Math.acos(Math.max(-1, Math.min(1, pal.lightVec[2]))) * 180 / Math.PI;
  return {
    version: 8, name: 'RescueAI',
    glyphs: GLYPHS,
    sources: { om: { type: 'vector', url: TILES_URL, attribution: '© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles' } },
    light: { anchor: 'map', position: [1.4, az, pol], color: pal.lightColor, intensity: Math.min(0.9, 0.35 + pal.lightInt * 0.6) },
    layers
  };
}

export function applyTheme(map, pal) {
  for (const [id, props] of Object.entries(THEME_LAYERS)) {
    if (!map.getLayer(id)) continue;
    for (const [prop, key] of props) map.setPaintProperty(id, prop, pal[key]);
  }
  if (map.getLayer('buildings')) map.setPaintProperty('buildings', 'fill-extrusion-color', ['interpolate', ['linear'], H, 0, pal.bldgLow, 60, pal.bldgHigh]);
  const glow = 0.18 + 0.82 * pal.night;   // some glow even by day, full strength at night
  if (map.getLayer('glow-minor')) map.setPaintProperty('glow-minor', 'line-opacity', glow * 0.30);
  if (map.getLayer('glow-major')) map.setPaintProperty('glow-major', 'line-opacity', glow * 0.55);
  if (map.getLayer('bldg-edge')) map.setPaintProperty('bldg-edge', 'line-opacity', 0.18 + 0.7 * pal.night);
  const sp = shadowParams(pal);
  for (const s of SHADOWS) if (map.getLayer(s.id)) { map.setPaintProperty(s.id, 'fill-opacity', sp.opacity * s.w); map.setPaintProperty(s.id, 'fill-translate', shadowTranslate(sp.dir, s.reach * sp.k)); }
  const az = Math.atan2(pal.lightVec[0], pal.lightVec[1]) * 180 / Math.PI;
  const pol = Math.acos(Math.max(-1, Math.min(1, pal.lightVec[2]))) * 180 / Math.PI;
  map.setLight({ anchor: 'map', position: [1.4, az, pol], color: pal.lightColor, intensity: Math.min(0.9, 0.35 + pal.lightInt * 0.6) });
  if (map.setSky) map.setSky({ 'sky-color': pal.skyTop, 'horizon-color': pal.skyHor, 'fog-color': pal.fog, 'fog-ground-blend': 0.55, 'horizon-fog-blend': 0.7, 'sky-horizon-blend': 0.7, 'atmosphere-blend': 0 });
}
