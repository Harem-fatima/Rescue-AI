// Tactical radar. Draws only real backend data: the 8 locations, the road graph, incidents, units and active routes.
import { SEV_COLORS } from './config.js';

export class Radar {
  constructor(canvas, getModel, onPick) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.get = getModel; this.onPick = onPick; this.sweep = 0; this.px = 240;
    canvas.width = canvas.height = this.px * 2; this.scale = 1; this.view = null;
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height, m = this.layout;
      if (!m) return; const x = (u * this.px - this.px / 2) / m.s + m.cx, y = -((v * this.px - this.px / 2) / m.s) + m.cy; this.onPick({ x, y });
    });
  }
  draw(dt, t) {
    const m = this.get(); if (!m || !m.nodes.length) return;
    const g = this.g, P = this.px; g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, P, P);
    // fit all locations
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const n of m.nodes) { x0 = Math.min(x0, n.p.x); x1 = Math.max(x1, n.p.x); y0 = Math.min(y0, n.p.y); y1 = Math.max(y1, n.p.y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = (P * 0.38) / Math.max(1, Math.max(x1 - x0, y1 - y0) / 2); this.layout = { cx, cy, s };
    const X = (x) => P / 2 + (x - cx) * s, Y = (y) => P / 2 - (y - cy) * s;
    g.save(); g.beginPath(); g.arc(P / 2, P / 2, P / 2 - 2, 0, 7); g.clip();
    g.fillStyle = 'rgba(8,12,16,.92)'; g.fillRect(0, 0, P, P);
    g.strokeStyle = 'rgba(120,170,200,.12)'; g.lineWidth = 1;
    for (let r = 1; r <= 4; r++) { g.beginPath(); g.arc(P / 2, P / 2, r * P / 8.4, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(P / 2, 0); g.lineTo(P / 2, P); g.moveTo(0, P / 2); g.lineTo(P, P / 2); g.stroke();
    // sweep
    this.sweep = (this.sweep + dt * 1.1) % (Math.PI * 2);
    const gr = g.createConicGradient ? g.createConicGradient(this.sweep - 1.2, P / 2, P / 2) : null;
    if (gr) { gr.addColorStop(0, 'rgba(255,70,60,0)'); gr.addColorStop(0.19, 'rgba(255,70,60,.20)'); gr.addColorStop(0.2, 'rgba(255,70,60,0)'); g.fillStyle = gr; g.fillRect(0, 0, P, P); }
    // road graph
    g.strokeStyle = 'rgba(150,185,205,.30)'; g.lineWidth = 1;
    for (const e of m.edges) { g.beginPath(); g.moveTo(X(m.nodes[e.a].p.x), Y(m.nodes[e.a].p.y)); g.lineTo(X(m.nodes[e.b].p.x), Y(m.nodes[e.b].p.y)); g.stroke(); }
    // active routes
    g.lineWidth = 2; g.strokeStyle = 'rgba(111,200,240,.85)';
    for (const r of m.routes) { g.beginPath(); r.forEach((q, i) => i ? g.lineTo(X(q.x), Y(q.y)) : g.moveTo(X(q.x), Y(q.y))); g.stroke(); }
    // locations
    for (const n of m.nodes) { g.fillStyle = n.kind === 'hospital' ? '#9fe0c0' : 'rgba(200,215,225,.7)'; g.fillRect(X(n.p.x) - 2, Y(n.p.y) - 2, 4, 4); }
    // incidents
    for (const i of m.incidents) {
      const px = X(i.x), py = Y(i.y), col = SEV_COLORS[i.sev - 1], k = (t * (0.6 + i.sev * 0.15)) % 1;
      g.strokeStyle = col; g.globalAlpha = i.status === 'Pending' ? (1 - k) * 0.9 : 0.25; g.lineWidth = 1.4; g.beginPath(); g.arc(px, py, 3 + k * 11, 0, 7); g.stroke(); g.globalAlpha = 1;
      g.fillStyle = col; g.beginPath(); g.arc(px, py, 3.2 + (i.sev > 3 ? 1 : 0), 0, 7); g.fill();
    }
    // units
    for (const u of m.units) {
      g.save(); g.translate(X(u.x), Y(u.y)); g.rotate(-u.h); g.fillStyle = u.busy ? '#6fc8f0' : 'rgba(190,210,225,.85)';
      g.beginPath(); g.moveTo(5, 0); g.lineTo(-3.5, 3.4); g.lineTo(-2, 0); g.lineTo(-3.5, -3.4); g.closePath(); g.fill(); g.restore();
    }
    // camera view cone
    if (m.cam) {
      const px = X(m.cam.x), py = Y(m.cam.y), b = (m.cam.bearing - 90) * Math.PI / 180;
      g.fillStyle = 'rgba(255,255,255,.10)'; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px, py); g.arc(px, py, 38, b - 0.55, b + 0.55); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 2, 0, 7); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(160,200,225,.35)'; g.lineWidth = 1; g.beginPath(); g.arc(P / 2, P / 2, P / 2 - 2, 0, 7); g.stroke();
    g.fillStyle = 'rgba(210,225,235,.8)'; g.font = '600 9px ui-monospace, Consolas, monospace'; g.textAlign = 'center'; g.fillText('N', P / 2, 12);
  }
}
