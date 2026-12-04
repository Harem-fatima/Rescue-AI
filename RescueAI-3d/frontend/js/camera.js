// Camera director. Drives the MapLibre camera so it follows a subject (a rescue vehicle or an incident) in cinematic modes.
// Each mode is described by a pitch, a camera height above the ground and how far behind the subject the camera sits.
// From those the zoom and the map centre are solved, so "street level" really is a few metres off the road.
import { angleLerp, headingToCompassDeg } from './geo.js';

const D2R = Math.PI / 180;
export const CAM_MODES = {
  chase:  { label: 'Follow',    icon: 'chase',  pitch: 68, height: 34,  behind: 44 },
  street: { label: 'Street',    icon: 'street', pitch: 84, height: 5.5, behind: 15 },
  aerial: { label: 'Aerial',    icon: 'aerial', pitch: 52, height: 170, behind: 0, centered: true },
  top:    { label: 'Top-down',  icon: 'top',    pitch: 0,  height: 480, behind: 0, northUp: true }
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angDeg = (a, b, t) => a + ((((b - a + 180) % 360) + 360) % 360 - 180) * t;

export class CameraDirector {
  constructor(map, frame) { this.map = map; this.frame = frame; this.mode = 'free'; this.subject = null; this.cur = null; this.t = 0; this.spin = 0; }
  get tracking() { return this.mode !== 'free' && !!this.subject; }

  // subject: { getPose: () => ({ x, y, h, v, onScene }) } with x,y in local metres, h = heading radians (math convention)
  set(mode, subject) {
    const was = this.tracking;
    this.mode = mode; if (subject !== undefined) this.subject = subject;
    if (!this.tracking) { this.release(); return; }
    const m = this.map, c = m.getCenter(), l = this.frame.toLocal(c.lng, c.lat);
    this.cur = { x: l.x, y: l.y, zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() };
    this.t = 0; this.spin = 0;
    if (!was) m.scrollZoom.disable();   // wheel zoom would fight the tracking
  }
  release() { this.mode = 'free'; this.cur = null; try { this.map.scrollZoom.enable(); } catch (e) { /* map gone */ } }
  clear() { this.subject = null; this.release(); }

  update(rdt) {
    if (!this.tracking) return;
    const pose = this.subject.getPose(); if (!pose) return;
    const spec = CAM_MODES[this.mode]; if (!spec) return;
    const m = this.map, H = m.getCanvas().clientHeight || 700, lat = this.frame.lat0;
    this.t += rdt;
    const camDist = spec.height / Math.max(0.05, Math.cos(spec.pitch * D2R));
    const zoom = Math.log2(1.5 * H * 78271.517 * Math.cos(lat * D2R) / camDist);
    const horiz = camDist * Math.sin(spec.pitch * D2R);
    // Parked on scene: slowly orbit the incident itself so the operator sees the whole area.
    let bearing, ahead = spec.centered ? 0 : Math.max(0, horiz - spec.behind), fx = pose.x, fy = pose.y;
    if (spec.northUp) { bearing = 0; ahead = 0; }
    else if (pose.onScene) {
      this.spin += rdt * 9; if (this.spinBase === undefined) this.spinBase = headingToCompassDeg(pose.h);
      bearing = this.spinBase + this.spin; ahead = 0;
      if (pose.fx !== undefined) { fx = pose.fx; fy = pose.fy; }
    } else { this.spinBase = undefined; this.spin = 0; bearing = headingToCompassDeg(pose.h); }
    const tx = fx + Math.cos(pose.h) * ahead, ty = fy + Math.sin(pose.h) * ahead;
    // Ease in gently when the mode starts, then track tightly.
    const rate = 1.5 + 4.5 * smooth(0.4, 3.0, this.t), k = 1 - Math.exp(-rate * rdt), cur = this.cur;
    cur.x += (tx - cur.x) * k; cur.y += (ty - cur.y) * k; cur.zoom += (zoom - cur.zoom) * k;
    cur.pitch += (Math.min(85, spec.pitch) - cur.pitch) * k; cur.bearing = angDeg(cur.bearing, bearing, k);
    m.jumpTo({ center: this.frame.toLngLat(cur.x, cur.y), zoom: cur.zoom, pitch: cur.pitch, bearing: cur.bearing });
  }
}
void angleLerp;
