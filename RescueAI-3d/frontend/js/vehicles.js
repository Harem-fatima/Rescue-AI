// Procedural 3D rescue vehicles (original models built from primitives, no external assets).
// Local axes: x = forward, y = left, z = up. One unit = one metre.
import * as THREE from 'three';

const matCache = new Map();
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.12, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1 }));
  return matCache.get(key);
}
function box(L, W, H, m, x, y, z) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), m); mesh.position.set(x, y, z); return mesh; }

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let _blob, _cone;
export function blobTexture() {
  return _blob || (_blob = canvasTexture(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
}
function coneTexture() {
  return _cone || (_cone = canvasTexture(128, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,240,200,.9)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(0, h * 0.42); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(0, h * 0.58); g.closePath(); g.fill(); }));
}

function wheel(r, wd, x, y) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, wd, 18), mat(0x161616, { rough: 0.9 }));
  m.position.set(x, y, r);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, wd + 0.02, 12), mat(0x8c8a84, { metal: 0.6 }));
  m.add(hub); return m;
}

const GLASS = 0x1b2a33, DARK = 0x1c1e1d, WHITE = 0xf1eee6, RED = 0xb8352a, SILVER = 0xa9aca8;

function buildAmbulance(parts) {
  const g = new THREE.Group();
  g.add(box(6.0, 2.1, 0.5, mat(DARK), 0, 0, 0.75));
  g.add(box(3.9, 2.3, 2.0, mat(WHITE), -0.95, 0, 1.95));
  g.add(box(1.9, 2.2, 1.4, mat(WHITE), 1.95, 0, 1.45));
  g.add(box(0.08, 2.0, 0.7, mat(GLASS, { rough: 0.2, metal: 0.4 }), 2.9, 0, 1.95));
  for (const s of [-1, 1]) {
    g.add(box(0.85, 0.05, 0.55, mat(GLASS, { rough: 0.2 }), 1.85, s * 1.11, 1.95));
    g.add(box(0.9, 0.04, 0.26, mat(RED), -0.8, s * 1.16, 2.45));
    g.add(box(0.26, 0.04, 0.9, mat(RED), -0.8, s * 1.16, 2.45));
  }
  g.add(box(3.9, 2.32, 0.24, mat(RED), -0.95, 0, 1.45));
  g.add(box(0.5, 1.7, 0.16, mat(DARK), 0.7, 0, 3.0));
  const fa = new THREE.MeshBasicMaterial({ color: 0xff3b2f }), fb = new THREE.MeshBasicMaterial({ color: 0x2f7bff });
  g.add(box(0.44, 0.78, 0.16, fa, 0.7, -0.45, 3.14)); g.add(box(0.44, 0.78, 0.16, fb, 0.7, 0.45, 3.14));
  parts.flashA.push(fa); parts.flashB.push(fb);
  for (const s of [-1, 1]) g.add(box(0.1, 0.5, 0.22, new THREE.MeshBasicMaterial({ color: 0xfff2cf }), 2.92, s * 0.75, 0.98));
  for (const x of [1.9, -1.7]) for (const s of [-1, 1]) { const w = wheel(0.46, 0.34, x, s * 1.0); parts.wheels.push(w); g.add(w); }
  parts.len = 6.0; parts.wid = 2.3; return g;
}

function buildFireTruck(parts) {
  const g = new THREE.Group();
  g.add(box(8.8, 2.3, 0.5, mat(DARK), 0, 0, 0.85));
  g.add(box(2.6, 2.5, 2.2, mat(0xb3261e), 3.0, 0, 2.1));
  g.add(box(0.08, 2.2, 0.95, mat(GLASS, { rough: 0.2, metal: 0.4 }), 4.3, 0, 2.55));
  g.add(box(5.4, 2.5, 1.9, mat(0xb3261e), -1.1, 0, 1.95));
  g.add(box(4.6, 2.52, 0.95, mat(SILVER, { metal: 0.5, rough: 0.4 }), -1.1, 0, 1.45));
  g.add(box(5.2, 2.53, 0.14, mat(WHITE), -1.1, 0, 2.2));
  g.add(box(5.6, 1.1, 0.12, mat(0x2a2c2b), -1.0, 0, 3.0));
  for (const s of [-1, 1]) g.add(box(5.6, 0.1, 0.16, mat(SILVER, { metal: 0.6 }), -1.0, s * 0.5, 3.12));
  for (let i = 0; i < 9; i++) g.add(box(0.07, 1.0, 0.07, mat(SILVER, { metal: 0.6 }), -3.5 + i * 0.62, 0, 3.12));
  g.add(box(0.55, 1.9, 0.18, mat(DARK), 3.4, 0, 3.3));
  const fa = new THREE.MeshBasicMaterial({ color: 0xff3b2f }), fb = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
  g.add(box(0.46, 0.85, 0.16, fa, 3.4, -0.5, 3.45)); g.add(box(0.46, 0.85, 0.16, fb, 3.4, 0.5, 3.45));
  parts.flashA.push(fa); parts.flashB.push(fb);
  for (const s of [-1, 1]) g.add(box(0.1, 0.55, 0.24, new THREE.MeshBasicMaterial({ color: 0xfff2cf }), 4.32, s * 0.85, 1.2));
  for (const x of [3.0, -0.4, -2.7]) for (const s of [-1, 1]) { const w = wheel(0.55, 0.4, x, s * 1.12); parts.wheels.push(w); g.add(w); }
  parts.len = 8.8; parts.wid = 2.55; return g;
}

function buildRescue(parts) {
  const g = new THREE.Group();
  g.add(box(6.8, 2.2, 0.55, mat(DARK), 0, 0, 0.85));
  g.add(box(4.6, 2.45, 2.3, mat(0xd39a2a), -1.0, 0, 2.2));
  g.add(box(2.2, 2.35, 1.7, mat(0xd39a2a), 2.15, 0, 1.75));
  g.add(box(0.08, 2.15, 0.8, mat(GLASS, { rough: 0.2, metal: 0.4 }), 3.25, 0, 2.15));
  g.add(box(4.6, 2.47, 0.2, mat(WHITE), -1.0, 0, 1.6));
  g.add(box(4.2, 1.8, 0.1, mat(DARK), -1.0, 0, 3.4));
  for (const s of [-1, 1]) { g.add(box(0.12, 0.12, 0.8, mat(DARK), -2.2, s * 0.8, 3.8)); g.add(box(0.3, 0.5, 0.2, new THREE.MeshBasicMaterial({ color: 0xfff6dc }), -2.2, s * 0.8, 4.25)); }
  const arm = box(3.2, 0.26, 0.26, mat(DARK), -1.9, 0, 3.9); arm.rotation.y = -0.32; g.add(arm);
  g.add(box(0.5, 1.8, 0.18, mat(DARK), 2.1, 0, 2.75));
  const fa = new THREE.MeshBasicMaterial({ color: 0xffa21f }), fb = new THREE.MeshBasicMaterial({ color: 0xfff1d6 });
  g.add(box(0.44, 0.8, 0.15, fa, 2.1, -0.46, 2.88)); g.add(box(0.44, 0.8, 0.15, fb, 2.1, 0.46, 2.88));
  parts.flashA.push(fa); parts.flashB.push(fb);
  for (const s of [-1, 1]) g.add(box(0.1, 0.5, 0.22, new THREE.MeshBasicMaterial({ color: 0xfff2cf }), 3.27, s * 0.8, 1.05));
  for (const x of [2.1, -2.0]) for (const s of [-1, 1]) { const w = wheel(0.52, 0.4, x, s * 1.05); parts.wheels.push(w); g.add(w); }
  parts.len = 6.8; parts.wid = 2.45; return g;
}

const BUILDERS = { ambulance: buildAmbulance, firetruck: buildFireTruck, rescue: buildRescue };

let _wash;
function washTexture() {
  return _wash || (_wash = canvasTexture(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
}
// Light-bar colours per vehicle: [colour A, colour B]
const BAR = { ambulance: [0xff3b2f, 0x2f7bff], firetruck: [0xff3b2f, 0xfff1d6], rescue: [0xffa21f, 0xfff1d6] };

export class Vehicle {
  constructor(kind) {
    this.kind = kind;
    this.parts = { flashA: [], flashB: [], wheels: [], len: 6, wid: 2.4 };
    this.root = new THREE.Group();
    this.body = BUILDERS[kind](this.parts);       // tilted a little in corners and under braking (setDynamics)
    this.root.add(this.body);
    const len = this.parts.len, wid = this.parts.wid;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(len * 1.35, wid * 1.9), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.55, depthWrite: false }));
    sh.position.z = 0.06; this.root.add(sh);
    this.cone = new THREE.Mesh(new THREE.PlaneGeometry(16, 6), new THREE.MeshBasicMaterial({ map: coneTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.cone.position.set(len / 2 + 7.5, 0, 0.12); this.root.add(this.cone);
    // coloured light thrown onto the road by the emergency lights
    this.washes = [0, 1].map(i => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: washTexture(), color: BAR[kind][i], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.position.set(len * 0.18, (i ? 1 : -1) * 2.2, 0.16); this.root.add(m); return m;
    });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(len * 0.72, len * 0.72 + 0.5, 48), new THREE.MeshBasicMaterial({ color: 0xece6d8, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.position.z = 0.15; this.ring.visible = false; this.root.add(this.ring);
    this.siren = false; this.speed = 0; this.t = Math.random() * 10; this.roll = 0; this.pitch = 0;
  }
  setSelected(b) { this.ring.visible = b; }
  setPose(x, y, heading) { this.root.position.set(x, y, 0); this.root.rotation.z = heading; }
  // roll about the forward axis, pitch about the lateral axis (positive = nose down), both in radians
  setDynamics(roll, pitch) { this.body.rotation.x = roll; this.body.rotation.y = pitch; }
  update(dt, night) {
    this.t += dt;
    const on = this.siren ? (Math.floor(this.t * 6) % 2 === 0) : false;
    const [ca, cb] = BAR[this.kind], offA = this.siren ? 0x201010 : 0x3a2a2a;
    for (const m of this.parts.flashA) m.color.setHex(on ? ca : offA);
    for (const m of this.parts.flashB) m.color.setHex(!on && this.siren ? cb : 0x30343a);
    for (const w of this.parts.wheels) w.rotation.y -= this.speed * dt / 0.5;
    this.cone.material.opacity = Math.min(0.55, night * 0.65);
    const wash = 0.08 + night * 0.5;
    this.washes[0].material.opacity = this.siren && on ? wash : 0; this.washes[1].material.opacity = this.siren && !on ? wash : 0;
  }
  dispose() { this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
}
