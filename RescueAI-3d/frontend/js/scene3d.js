// MapLibre custom layer that renders the rescue vehicles, incident effects and DECORATIVE ambient traffic with three.js
// (ambient cars are not backend data; they only make the city feel alive and can be switched off in Settings),
// sharing the map's depth buffer so buildings correctly hide vehicles behind them.
import * as THREE from 'three';
import { Vehicle, canvasTexture } from './vehicles.js';
import { createIncidentFx, resolution } from './effects.js';
import { makePolyline, sampleAt } from './geo.js';

export class Scene3D {
  constructor(map, frame) {
    this.map = map; this.frame = frame;
    this.vehicles = new Map(); this.fx = new Map();
    this.onFrame = null; this.night = 0.2; this.t = 0; this.last = performance.now();
    this.trafficOn = true; this.cars = []; this.roadLines = [];
    this.layer = { id: 'scene3d', type: 'custom', renderingMode: '3d', onAdd: (m, gl) => this._onAdd(m, gl), render: (gl, args) => this._render(gl, args) };
    this.ready = false;
  }

  _onAdd(map, gl) {
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.hemi = new THREE.HemisphereLight(0xcfe0ea, 0x8a8478, 1.0); this.hemi.position.set(0, 0, 1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 1.5); this.sun.position.set(-0.4, -0.5, 0.8); this.scene.add(this.sun);
    const o = this.frame; const mc = maplibregl.MercatorCoordinate.fromLngLat([o.lng0, o.lat0], 0);
    this.origin = mc; this.unit = mc.meterInMercatorCoordinateUnits();
    this._buildTraffic(); this._buildScan();
    this.ready = true;
  }

  // Scanning mode: a tall glowing blue wall (plus a bright line on the ground) that main.js sweeps across the city.
  _buildScan() {
    const tex = canvasTexture(8, 128, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(170,245,255,.95)'); gr.addColorStop(0.3, 'rgba(60,190,255,.5)'); gr.addColorStop(1, 'rgba(30,120,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    this.scan = new THREE.Group(); this.scan.visible = false;
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    wall.rotation.x = Math.PI / 2; const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x9ff1ff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    floor.position.z = 0.4; this.scan.add(wall, floor); this.scan.userData = { wall, floor }; this.scene.add(this.scan);
  }
  // x, y: where the beam is (local metres); ang: direction of the beam line (radians); len: its length; height: wall height
  setScan(on, x = 0, y = 0, ang = 0, len = 1000, height = 160) {
    if (!this.ready) return; this.scan.visible = !!on; if (!on) return;
    this.scan.position.set(x, y, 0); this.scan.rotation.z = ang; const { wall, floor } = this.scan.userData;
    wall.scale.set(len, height, 1); wall.position.z = height / 2; floor.scale.set(len, Math.max(6, height * 0.09), 1);
  }

  setEnv(pal) {
    this.night = pal.night;
    if (!this.ready) { this._pendingPal = pal; return; }
    this.hemi.color.set(pal.hemiSky); this.hemi.groundColor.set(pal.hemiGround); this.hemi.intensity = pal.hemiInt * 1.15;
    this.sun.color.set(pal.sunColor); this.sun.intensity = pal.sunInt * 1.6;
    this.sun.position.set(pal.lightVec[0], pal.lightVec[1], pal.lightVec[2]);
  }

  // ----- vehicles -----
  addVehicle(id, kind) {
    this.removeVehicle(id);
    const v = new Vehicle(kind); this.scene.add(v.root); this.vehicles.set(id, v); return v;
  }
  removeVehicle(id) { const v = this.vehicles.get(id); if (v) { this.scene.remove(v.root); v.dispose(); this.vehicles.delete(id); } }

  // ----- incidents -----
  addIncident(id, typeName, severity, color, x, y) {
    this.removeIncident(id);
    const fx = createIncidentFx(typeName, severity, color);
    fx.group.position.set(x, y, 0); this.scene.add(fx.group); this.fx.set(id, fx); return fx;
  }
  resolveIncident(id) { const f = this.fx.get(id); if (f) f.resolve(); }
  setIncidentPhase(id, phase) { const f = this.fx.get(id); if (f && !f.resolved) f.phase = phase; }
  removeIncident(id) { const f = this.fx.get(id); if (f) { this.scene.remove(f.group); f.dispose(); this.fx.delete(id); } }
  clearIncidents() { for (const id of [...this.fx.keys()]) this.removeIncident(id); }

  // ----- ambient traffic -----
  _buildTraffic() {
    const N = 64;
    const bodyGeo = new THREE.BoxGeometry(4.2, 1.8, 1.0); bodyGeo.translate(0, 0, 0.75);
    const cabGeo = new THREE.BoxGeometry(2.2, 1.6, 0.75); cabGeo.translate(-0.2, 0, 1.45);
    this.carBody = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 }), N);
    this.carCab = new THREE.InstancedMesh(cabGeo, new THREE.MeshStandardMaterial({ color: 0x1b2a33, roughness: 0.3 }), N);
    const palette = ['#e8e4da', '#2b2f33', '#8e969c', '#a8332b', '#3c5d7a', '#cfc7b4', '#4e5d4a', '#d3a24a'];
    for (let i = 0; i < N; i++) this.carBody.setColorAt(i, new THREE.Color(palette[i % palette.length]));
    this.carBody.frustumCulled = false; this.carCab.frustumCulled = false;
    this.scene.add(this.carBody, this.carCab);
    this.cars = Array.from({ length: N }, () => ({ line: -1, s: 0, dir: 1, speed: 6 + Math.random() * 6, hide: true }));
    this.dummy = new THREE.Object3D();
  }
  // lines: array of arrays of {x,y} (local metres)
  setRoadLines(lines) {
    this.roadLines = lines.map(l => makePolyline(l)).filter(p => p.length > 70);
    for (const c of this.cars) this._respawnCar(c);
  }
  _respawnCar(c) {
    if (!this.roadLines.length) { c.hide = true; return; }
    c.line = Math.floor(Math.random() * this.roadLines.length);
    c.dir = Math.random() < 0.5 ? 1 : -1;
    const L = this.roadLines[c.line].length; c.s = c.dir > 0 ? Math.random() * L * 0.6 : L - Math.random() * L * 0.6; c.hide = false;
  }
  _updateTraffic(dt) {
    const on = this.trafficOn && this.roadLines.length;
    this.carBody.visible = this.carCab.visible = !!on;
    if (!on) return;
    const d = this.dummy;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.hide) { d.position.set(0, 0, -50); d.scale.setScalar(0.001); d.updateMatrix(); this.carBody.setMatrixAt(i, d.matrix); this.carCab.setMatrixAt(i, d.matrix); continue; }
      const poly = this.roadLines[c.line];
      c.s += c.dir * c.speed * dt;
      if (c.s < 0 || c.s > poly.length) { this._respawnCar(c); continue; }
      const p = sampleAt(poly, c.s);
      const h = p.heading + (c.dir > 0 ? 0 : Math.PI);
      const off = 2.1; // drive on the left, as in Pakistan
      d.position.set(p.x + Math.cos(h + Math.PI / 2) * off, p.y + Math.sin(h + Math.PI / 2) * off, 0);
      d.rotation.set(0, 0, h); d.scale.setScalar(1); d.updateMatrix();
      this.carBody.setMatrixAt(i, d.matrix); this.carCab.setMatrixAt(i, d.matrix);
    }
    this.carBody.instanceMatrix.needsUpdate = true; this.carCab.instanceMatrix.needsUpdate = true;
    if (this.carBody.instanceColor) this.carBody.instanceColor.needsUpdate = true;
  }

  _render(gl, args) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.t += dt;
    if (this._pendingPal) { const p = this._pendingPal; this._pendingPal = null; this.setEnv(p); }
    if (this.onFrame) { try { this.onFrame(dt, this.t); } catch (e) { console.error('frame hook failed', e); } }
    for (const v of this.vehicles.values()) v.update(dt, this.night);
    for (const [id, f] of this.fx) { f.update(dt, this.t, this.night); if (f.done) { this.scene.remove(f.group); f.dispose(); this.fx.delete(id); } }
    this._updateTraffic(dt);

    // MapLibre v5 supplies the camera matrix as defaultProjectionData.mainMatrix. The older args.modelViewProjectionMatrix
    // is still present but is NOT aligned with these coordinates in v5 (everything lands off-screen), so it is only a last-resort fallback.
    const pd = args.defaultProjectionData;
    const m = new THREE.Matrix4().fromArray((pd && pd.mainMatrix) || args.modelViewProjectionMatrix || args);
    const s = this.unit;
    const l = new THREE.Matrix4().makeTranslation(this.origin.x, this.origin.y, this.origin.z).scale(new THREE.Vector3(s, -s, s));
    this.camera.projectionMatrix = m.multiply(l);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    const cv = this.map.getCanvas(); resolution.set(cv.width, cv.height);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.map.triggerRepaint();
  }
}
