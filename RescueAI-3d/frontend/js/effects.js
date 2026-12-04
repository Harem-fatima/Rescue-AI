// Incident visual effects: fire, smoke, accident scene, flood, rubble, gas plume, beacons.
// Particles are screen-facing points sized in world metres (custom shader, because the map camera is a custom matrix).
import * as THREE from 'three';
import { canvasTexture } from './vehicles.js';

let _soft, _grad;
function softTexture() {
  return _soft || (_soft = canvasTexture(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
}
function vGradTexture() {
  return _grad || (_grad = canvasTexture(8, 128, (g, w, h) => { const r = g.createLinearGradient(0, h, 0, 0); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
}

let _sweep;
function sweepTexture() {   // a thin wedge that fades behind its leading edge, used as a rotating radar arm
  return _sweep || (_sweep = canvasTexture(128, 128, (g, w, h) => {
    if (g.createConicGradient) { const c = g.createConicGradient(0, w / 2, h / 2); c.addColorStop(0, 'rgba(255,255,255,0)'); c.addColorStop(0.62, 'rgba(255,255,255,0)'); c.addColorStop(0.995, 'rgba(255,255,255,.9)'); c.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = c; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const m = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); m.addColorStop(0, 'rgba(0,0,0,.35)'); m.addColorStop(0.55, 'rgba(0,0,0,1)'); m.addColorStop(0.97, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
    else { g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, w / 2, -0.6, 0); g.fill(); }
  }));
}
let _foot;
function footTexture() {    // soft-edged area glow with a slightly stronger rim
  return _foot || (_foot = canvasTexture(128, 128, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(0.7, 'rgba(255,255,255,.42)'); r.addColorStop(0.9, 'rgba(255,255,255,.2)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }));
}

const VERT = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vAlpha; varying vec3 vColor; uniform vec2 uRes;
void main(){
  vAlpha = aAlpha; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vec4 clip = projectionMatrix * mv;
  vec4 c0 = projectionMatrix * modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0);
  float ppm = length(vec2(c0.x * uRes.x, c0.y * uRes.y)) * 0.5 / max(clip.w, 0.0001);
  gl_PointSize = clamp(aSize * ppm, 0.0, 600.0);
  gl_Position = clip;
}`;
const FRAG = `
uniform sampler2D uMap; varying float vAlpha; varying vec3 vColor;
void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vColor, vAlpha * t.a); }`;

export const resolution = new THREE.Vector2(1280, 720); // updated by the scene each frame

class Particles {
  constructor(n, additive) {
    this.n = n;
    this.pos = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.col = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: softTexture() }, uRes: { value: resolution } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false;
    this.life = new Float32Array(n); this.age = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.life[i] = 1; this.age[i] = Math.random(); }
  }
  touch() { const a = this.points.geometry.attributes; a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aColor.needsUpdate = true; }
}
const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const FIRE_COLS = [hex(0xfff0b0), hex(0xffb347), hex(0xe0501f), hex(0x6b1a10)];
function fireColor(t) { const k = t * 3, i = Math.min(2, Math.floor(k)); return lerp3(FIRE_COLS[i], FIRE_COLS[i + 1], k - i); }

class FlameSmoke {
  constructor(kind, sev, radius) {
    this.kind = kind; this.radius = radius; this.sev = sev;
    const nF = kind === 'fire' ? 20 + sev * 10 : 0;
    const nS = kind === 'fire' ? 26 + sev * 8 : kind === 'gas' ? 56 : kind === 'dust' ? 44 : 14 + sev * 3;
    this.fire = nF ? new Particles(nF, true) : null;
    this.smoke = new Particles(nS, false);
    this.root = new THREE.Group();
    if (this.fire) this.root.add(this.fire.points);
    this.root.add(this.smoke.points);
    this.wind = [3.2, 1.4];
    this.rise = kind === 'fire' ? 4.2 : kind === 'gas' ? 1.6 : 2.2;
    this.maxS = kind === 'gas' ? 34 : kind === 'dust' ? 20 : 12 + sev * 4;
    this.maxH = kind === 'fire' ? 38 + sev * 9 : 16;
    this.fade = 1;
    const t0 = this.kind === 'gas' ? hex(0xb6c25a) : hex(0x55524e);
    if (this.fire) for (let i = 0; i < this.fire.n; i++) { this.respawnFlame(this.fire, i); this.fire.age[i] = Math.random() * this.fire.life[i]; }
    for (let i = 0; i < this.smoke.n; i++) { this.respawnSmoke(this.smoke, i, t0); this.smoke.age[i] = Math.random() * this.smoke.life[i]; }
  }
  respawnFlame(p, i) {
    const a = Math.random() * 6.283, r = Math.random() * this.radius;
    p.pos[i * 3] = Math.cos(a) * r; p.pos[i * 3 + 1] = Math.sin(a) * r; p.pos[i * 3 + 2] = 1 + Math.random() * 2;
    p.life[i] = 0.7 + Math.random() * 0.9; p.age[i] = 0;
  }
  respawnSmoke(p, i, tint) {
    const a = Math.random() * 6.283, r = Math.random() * this.radius * 0.8;
    p.pos[i * 3] = Math.cos(a) * r; p.pos[i * 3 + 1] = Math.sin(a) * r; p.pos[i * 3 + 2] = (this.kind === 'fire' ? 8 : 2) + Math.random() * 3;
    p.life[i] = (this.kind === 'fire' ? 5 : 4) + Math.random() * 3; p.age[i] = 0;
    const c = tint; p.col[i * 3] = c[0]; p.col[i * 3 + 1] = c[1]; p.col[i * 3 + 2] = c[2];
  }
  update(dt, t, night) {
    const tint = this.kind === 'gas' ? hex(0xb6c25a) : this.kind === 'dust' ? hex(night > 0.5 ? 0x4a4640 : 0x9b8f7c) : (night > 0.5 ? hex(0x2c2a29) : hex(0x55524e));
    if (this.fire) {
      const p = this.fire;
      for (let i = 0; i < p.n; i++) {
        p.age[i] += dt; if (p.age[i] >= p.life[i]) this.respawnFlame(p, i);
        const k = p.age[i] / p.life[i];
        p.pos[i * 3 + 2] += dt * (5 + this.sev) * (0.6 + Math.random() * 0.5);
        p.pos[i * 3] += (Math.random() - 0.5) * dt * 3 + dt * this.wind[0] * 0.15 * k;
        p.pos[i * 3 + 1] += (Math.random() - 0.5) * dt * 3;
        const c = fireColor(k); p.col[i * 3] = c[0]; p.col[i * 3 + 1] = c[1]; p.col[i * 3 + 2] = c[2];
        p.size[i] = (2.2 + this.sev * 0.7) * (1.1 - k * 0.6) * (1 + 0.2 * Math.sin(t * 9 + i));
        p.alpha[i] = (k < 0.1 ? k * 9 : 1 - k) * 0.85 * this.fade;
      }
      p.touch();
    }
    const s = this.smoke;
    for (let i = 0; i < s.n; i++) {
      s.age[i] += dt; if (s.age[i] >= s.life[i]) this.respawnSmoke(s, i, tint);
      const k = s.age[i] / s.life[i];
      s.pos[i * 3 + 2] += dt * this.rise * (1 - k * 0.4);
      s.pos[i * 3] += dt * this.wind[0] * (0.25 + k); s.pos[i * 3 + 1] += dt * this.wind[1] * (0.25 + k);
      s.size[i] = 3 + k * this.maxS;
      s.alpha[i] = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * (this.kind === 'gas' ? 0.3 : 0.42) * this.fade;
    }
    s.touch();
  }
}

function disc(r, color, opacity, additive = true) {
  return new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
}
function ring(r0, r1, color) {
  return new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
}
function beam(color, h) {
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, h), new THREE.MeshBasicMaterial({ map: vGradTexture(), color, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.rotation.x = Math.PI / 2; m.rotation.y = i * Math.PI / 2; m.position.z = h / 2; g.add(m);
  }
  return g;
}
const rnd = (a, b) => a + Math.random() * (b - a);

// Builds the effect for one incident. type = backend type name.
export function createIncidentFx(typeName, severity, colorHex) {
  const group = new THREE.Group();
  const color = new THREE.Color(colorHex);
  const parts = []; // {update(dt,t,night)}
  const sev = Math.max(1, Math.min(5, severity));
  const scale = 0.75 + sev * 0.18;
  const base = ring(8 * scale, 9.2 * scale, color); base.position.z = 0.2; group.add(base);
  // Alarm: a blinking red footprint, expanding radar rings (more rings and faster blinking as severity rises) and a slow sweep.
  const areaR = 20 + sev * 7;
  const foot = new THREE.Mesh(new THREE.PlaneGeometry(areaR * 2, areaR * 2), new THREE.MeshBasicMaterial({ map: footTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
  foot.position.z = 0.17; group.add(foot);
  const sweep = new THREE.Mesh(new THREE.PlaneGeometry(areaR * 2.1, areaR * 2.1), new THREE.MeshBasicMaterial({ map: sweepTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  sweep.position.z = 0.21; group.add(sweep);
  const halos = Array.from({ length: sev >= 4 ? 3 : sev >= 2 ? 2 : 1 }, () => { const r = ring(0.9, 1, color); r.position.z = 0.22; group.add(r); return r; });
  const bm = beam(color, 80 + sev * 14); group.add(bm);
  const glow = disc(14 * scale, color, 0.0); glow.position.z = 0.18; group.add(glow);

  let fs = null, ripple = null, flash = [];
  if (typeName === 'Fire') {
    fs = new FlameSmoke('fire', sev, 4 + sev * 1.2);
    glow.material.color.set(0xff6a2a);
    // burnt-out building shell
    const sh = new THREE.Mesh(new THREE.BoxGeometry(14, 12, 6 + sev), new THREE.MeshStandardMaterial({ color: 0x2a2523, roughness: 1 }));
    sh.position.z = (6 + sev) / 2; group.add(sh);
    parts.push({ update: (dt, t, n) => { glow.material.opacity = (0.22 + 0.08 * Math.sin(t * 11)) * (0.6 + n * 0.8); } });
  } else if (typeName === 'Gas Leakage') {
    fs = new FlameSmoke('gas', sev, 5);
    glow.material.color.set(0xb6c25a);
    parts.push({ update: (dt, t) => { glow.material.opacity = 0.16 + 0.07 * Math.sin(t * 2); } });
  } else if (typeName === 'Building Collapse') {
    fs = new FlameSmoke('dust', sev, 7);
    const rub = new THREE.MeshStandardMaterial({ color: 0x77726a, roughness: 1 });
    for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(rnd(1.2, 4.5), rnd(1.2, 4.5), rnd(0.8, 3.2)), rub); b.position.set(rnd(-8, 8), rnd(-8, 8), rnd(0.4, 1.6)); b.rotation.set(rnd(-.4, .4), rnd(-.4, .4), rnd(0, 6.28)); group.add(b); }
  } else if (typeName === 'Road Accident') {
    const colors = [0x5b6f86, 0xa23a31];
    colors.forEach((c, i) => {
      const car = new THREE.Group();
      car.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.8, 1.0), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })));
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.6, 0.8), new THREE.MeshStandardMaterial({ color: 0x1b2a33 })); cab.position.set(-0.2, 0, 0.85); car.add(cab);
      car.position.set(i ? 3.4 : -2.6, i ? 1.6 : -1.2, 0.9); car.rotation.z = i ? 2.2 : 0.5; car.rotation.x = i ? 0.08 : 0; group.add(car);
    });
    for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0xe0701f })); c.rotation.x = Math.PI / 2; c.position.set(-9 + i * 2.2, -6 - Math.sin(i) * 1.2, 0.5); group.add(c); }
    for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffa21f })); l.position.set(-8 + i * 7, -6.5, 1.2); group.add(l); flash.push(l); }
    fs = new FlameSmoke('light', Math.max(1, sev - 2), 3);
    parts.push({ update: (dt, t) => { flash.forEach((l, i) => { l.material.color.setHex(Math.floor(t * 4 + i) % 2 ? 0xffa21f : 0x40250a); }); } });
  } else if (typeName === 'Flood') {
    const water = disc(36 * scale, 0x3d7ea8, 0.42, false); water.position.z = 0.35; group.add(water);
    ripple = [0, 1, 2].map(i => { const r = ring(0.9, 1.15, 0x9ccbe6); r.position.z = 0.4; group.add(r); return r; });
    parts.push({ update: (dt, t) => { ripple.forEach((r, i) => { const k = ((t * 0.35 + i / 3) % 1); r.scale.setScalar(2 + k * 34 * scale); r.material.opacity = (1 - k) * 0.7; }); water.material.opacity = 0.36 + 0.06 * Math.sin(t * 1.3); } });
  } else if (typeName === 'Medical') {
    glow.material.color.set(0xcfe6c8);
    parts.push({ update: (dt, t) => { glow.material.opacity = 0.12 + 0.1 * (0.5 + 0.5 * Math.sin(t * 3.2)); } });
  } else {
    parts.push({ update: (dt, t) => { glow.material.opacity = 0.1 + 0.08 * Math.sin(t * 3); } });
  }
  if (fs) group.add(fs.root);

  const fx = {
    group, resolved: false, done: false, fade: 1, selected: false, phase: 'pending', alarm: 1,
    update(dt, t, night) {
      // pending = full alarm, assigned = calmer while help is on the way, onscene = low steady glow
      const target = this.phase === 'pending' ? 1 : this.phase === 'assigned' ? 0.5 : 0.22;
      this.alarm += (target - this.alarm) * Math.min(1, dt * 2.5);
      const hz = (0.55 + sev * 0.22) * (this.phase === 'pending' ? 1 : 0.55);
      const blink = Math.pow(Math.max(0, Math.sin(t * hz * 6.283)), 2);              // 0..1, a soft pulse rather than a hard flash
      const day = 1 - night * 0.45;
      foot.material.opacity = (0.07 + 0.26 * blink) * this.alarm * this.fade * (0.8 + night * 0.4) * (this.selected ? 1.25 : 1);
      sweep.rotation.z = -t * (0.9 + sev * 0.12); sweep.material.opacity = 0.3 * this.alarm * this.fade * (this.phase === 'onscene' ? 0.3 : 1);
      halos.forEach((h, i) => { const k = (t * (0.38 + sev * 0.05) + i / halos.length) % 1; h.scale.setScalar((5 + k * areaR * 1.15) * 1.0); h.material.opacity = (1 - k) * 0.8 * this.alarm * this.fade; });
      bm.children.forEach(m => m.material.opacity = (0.16 + (this.selected ? 0.2 : 0) + 0.28 * night + 0.06 * Math.sin(t * 2)) * this.fade * (0.45 + 0.55 * this.alarm) * day);
      base.material.opacity = (0.35 + 0.45 * this.alarm) * this.fade;
      if (this.resolved) {
        this.fade = Math.max(0, this.fade - dt / 3);
        if (fs) fs.fade = this.fade;
        if (this.fade <= 0) this.done = true;
      }
      if (fs) fs.update(dt, t, night);
      for (const p of parts) p.update(dt, t, night);
      if (this.resolved) { glow.material.opacity *= this.fade; }
    },
    resolve() { this.resolved = true; },
    dispose() { group.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  };
  return fx;
}
