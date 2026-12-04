// Cinematic opening: 1) energy ball through a tunnel, 2) it becomes a ring that opens like doors and reveals RESCUE,
// 3) "Every Second Matters. Every Life Counts.", 4) transition into the app.
// Drawn on a 2D canvas (light and cheap), text is real DOM so it stays sharp. The sound is synthesised in audio.js.
import { sound } from './audio.js';

const KEY = 'rescueai.intro';
export const introEnabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
export const setIntroEnabled = (b) => { try { localStorage.setItem(KEY, b ? 'on' : 'off'); } catch (e) { /* ignore */ } };

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const T = { whoosh: 0.2, snap: 5.9, doors: 6.8, rescue: 8.3, fade: 10.3, msg1: 11.0, msg2: 12.9, msgEnd: 14.8, flash: 14.9, out: 15.7, end: 16.5 };

// Resolves when the intro finishes or is skipped. opts.gate: show the "press to enter" screen first (needed for audio on first launch).
export function playIntro({ gate = true } = {}) {
  return new Promise((resolve) => {
    sound.wantMusic = false;   // the music joins at scene 3, not at the gate click
    const root = document.createElement('div'); root.id = 'intro';
    root.innerHTML = `<canvas></canvas>
      <div class="i-rescue" aria-hidden="true">${'RESCUE'.split('').map((l, i) => `<span style="--i:${i}">${l}</span>`).join('')}</div>
      <div class="i-msg" aria-hidden="true"><p>Every Second Matters.</p><p>Every Life Counts.</p></div>
      <button class="i-skip" type="button">Skip intro ›</button>
      <div class="i-gate"><div class="i-gate-ring"></div><div class="i-gate-name">RESCUE<b>AI</b></div><div class="i-gate-sub">Emergency Operations Centre · Faisalabad</div>
        <button class="i-enter" type="button">Enter system</button>
        <label class="i-check"><input type="checkbox" id="i-never"> Skip the intro next time</label></div>`;
    document.body.appendChild(root);
    const cv = root.querySelector('canvas'), g = cv.getContext('2d'), skipBtn = root.querySelector('.i-skip'), gateEl = root.querySelector('.i-gate');
    let W = 0, H = 0, k = 1, started = false, done = false, t = 0, last = 0, raf = 0; const fired = new Set(), trail = []; let ringPhase = 0;
    const size = () => { const dpr = Math.min(1, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); k = Math.min(W, H) * 0.3; g.fillStyle = '#020611'; g.fillRect(0, 0, W, H); };
    size(); addEventListener('resize', size);

    // star field for the tunnel: positions are polar (radius, angle) with a depth z that shrinks as we fly forward
    const stars = Array.from({ length: 240 }, () => ({ r: 0.12 + Math.random() * 1.3, a: Math.random() * 6.283, z: 0.03 + Math.random() * 0.97, h: 190 + Math.random() * 30 }));
    const cue = (name, at, fn) => { if (t >= at && !fired.has(name)) { fired.add(name); fn(); } };

    function finish(fast) {
      if (done) return; done = true; cancelAnimationFrame(raf); removeEventListener('resize', size); removeEventListener('keydown', onKey);
      if (!fired.has('music')) { fired.add('music'); sound.startMusic(); }
      root.classList.add('out'); setTimeout(() => { root.remove(); resolve(); }, fast ? 450 : 800);
    }
    const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!started) start(); else if (e.key === 'Escape') finish(true); } };
    addEventListener('keydown', onKey);
    skipBtn.addEventListener('click', () => finish(true));
    root.querySelector('.i-enter').addEventListener('click', () => start());

    function start() {
      if (started) return; started = true; if (root.querySelector('#i-never').checked) setIntroEnabled(false);
      sound.unlock(); gateEl.classList.add('gone'); root.classList.add('playing'); last = performance.now(); raf = requestAnimationFrame(frame);
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt; if (t >= T.end) return finish(false);
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.26;
      cue('whoosh', T.whoosh, () => sound.introSfx('whoosh'));
      cue('boom', T.snap, () => sound.introSfx('boom')); cue('doors', T.doors, () => sound.introSfx('doors'));
      cue('hit', T.rescue + 0.1, () => { sound.introSfx('hit'); root.classList.add('show-rescue'); }); cue('shim', T.rescue + 1.1, () => sound.introSfx('shimmer'));
      cue('hideR', T.fade, () => root.classList.add('hide-rescue'));
      cue('music', T.msg1 - 0.2, () => sound.startMusic());
      cue('m1', T.msg1, () => root.classList.add('m1')); cue('m2', T.msg2, () => root.classList.add('m2')); cue('mEnd', T.msgEnd, () => root.classList.add('m-end'));
      cue('enter', T.flash, () => sound.introSfx('enter')); cue('out', T.out, () => root.classList.add('out'));

      // the screen is faded with a translucent rectangle instead of cleared: that leaves the streaks behind (motion blur)
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = `rgba(2,6,18,${t > T.fade ? 0.3 : 0.2})`; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const s1 = t < T.snap, speed = s1 ? 0.05 + 2.6 * Math.pow(ease(t / 4.6), 1.6) * (1 - ease((t - 4.9) / 0.9) * 0.97) : 0.05;
      ringPhase += speed * dt * 0.55;
      const fade = 1 - ease((t - T.fade) / 0.9);

      // tunnel rings
      if (fade > 0.01) for (let i = 0; i < 12; i++) {
        const z = (((i / 12) - ringPhase) % 1 + 1) % 1 + 0.04, r = k * 1.1 / z; if (r > Math.max(W, H)) continue;
        g.strokeStyle = `rgba(70,190,255,${Math.min(0.55, 0.05 + (1 - z) * 0.6) * fade})`; g.lineWidth = 1 + (1 - z) * 2.4; g.shadowColor = '#2db7ff'; g.shadowBlur = i % 3 === 0 ? 10 : 0;
        g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke();
        g.setLineDash([r * 0.12, r * 0.5]); g.strokeStyle = `rgba(160,225,255,${0.35 * fade})`; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r * 1.02, ringPhase * 3, ringPhase * 3 + 6.283); g.stroke(); g.setLineDash([]);
      }
      g.shadowBlur = 0;
      // streaking particles
      if (fade > 0.01) for (const p of stars) {
        const z0 = p.z; p.z -= speed * dt; if (p.z < 0.03) { p.z = 1; p.r = 0.12 + Math.random() * 1.3; p.a = Math.random() * 6.283; }
        const x1 = cx + Math.cos(p.a) * p.r / p.z * k, y1 = cy + Math.sin(p.a) * p.r / p.z * k, zp = Math.min(1.2, z0 + speed * dt * 1.4), x0 = cx + Math.cos(p.a) * p.r / zp * k, y0 = cy + Math.sin(p.a) * p.r / zp * k;
        const al = Math.min(1, (1 - p.z) * 1.4) * fade; g.strokeStyle = `hsla(${p.h},100%,${65 + (1 - p.z) * 25}%,${al})`; g.lineWidth = 0.6 + (1 - p.z) * 2.2;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }

      // energy ball: weaves through the tunnel, then settles in the centre
      const amp = Math.min(W, H) * 0.085 * (1 - ease((t - 4.7) / 1.1)), sx = cx + Math.sin(t * 2.7) * amp * 1.5, sy = cy + Math.sin(t * 1.9 + 1) * amp;
      const baseR = Math.min(W, H) * 0.04 * (0.4 + 0.6 * ease(t / 1.3)) * (t > T.snap ? 1 - ease((t - T.snap) / 0.5) * 0.55 : 1);
      if (t < T.fade) {
        trail.push({ x: sx, y: sy }); if (trail.length > 46) trail.shift();
        for (let i = 1; i < trail.length; i++) { const f = i / trail.length; g.strokeStyle = `rgba(80,200,255,${f * 0.5 * (s1 ? 1 : 0.4)})`; g.lineWidth = f * baseR * 1.3; g.lineCap = 'round'; g.beginPath(); g.moveTo(trail[i - 1].x, trail[i - 1].y); g.lineTo(trail[i].x, trail[i].y); g.stroke(); }
        const gl = g.createRadialGradient(sx, sy, 0, sx, sy, baseR * 7); gl.addColorStop(0, 'rgba(150,230,255,.9)'); gl.addColorStop(0.18, 'rgba(60,180,255,.5)'); gl.addColorStop(1, 'rgba(20,90,255,0)'); g.fillStyle = gl; g.beginPath(); g.arc(sx, sy, baseR * 7, 0, 6.283); g.fill();
        const flare = Math.min(1, speed / 1.2) * 0.5 + 0.12, fl = g.createLinearGradient(sx - W * 0.4, 0, sx + W * 0.4, 0); fl.addColorStop(0, 'rgba(60,170,255,0)'); fl.addColorStop(0.5, `rgba(190,240,255,${flare})`); fl.addColorStop(1, 'rgba(60,170,255,0)');
        g.fillStyle = fl; g.fillRect(sx - W * 0.4, sy - 1.5, W * 0.8, 3);
        g.fillStyle = '#eaffff'; g.beginPath(); g.arc(sx, sy, baseR, 0, 6.283); g.fill();
      }

      // scene 2: the snap, the ring, the doors, the light
      if (t > T.snap - 0.1) {
        const open = ease((t - T.doors) / 1.5), appear = ease((t - T.snap) / 0.6), flood = ease((t - T.doors - 1.0) / 1.4), gap = open * R * 1.18;
        if (t < T.snap + 0.5) { const fa = 1 - ease((t - T.snap) / 0.5); g.fillStyle = `rgba(180,235,255,${0.55 * fa})`; g.fillRect(0, 0, W, H); }
        g.globalAlpha = fade * appear * (1 - ease((t - T.rescue) / 0.8) * 0.5);   // dim the light once the word appears so it stays readable
        const bg = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * (1.9 + flood * 3)); bg.addColorStop(0, `rgba(80,200,255,${0.25 + flood * 0.35})`); bg.addColorStop(1, 'rgba(20,80,255,0)'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        // light between the doors
        if (open > 0) { g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.clip(); const lg = g.createLinearGradient(0, cy - R, 0, cy + R); lg.addColorStop(0, 'rgba(120,220,255,.9)'); lg.addColorStop(0.5, 'rgba(240,252,255,1)'); lg.addColorStop(1, 'rgba(120,220,255,.9)'); g.fillStyle = lg; g.fillRect(cx - gap - 2, cy - R, gap * 2 + 4, R * 2); g.restore(); }
        // the two door halves
        for (const side of [-1, 1]) {
          g.save(); g.translate(side * gap, 0); g.beginPath(); g.arc(cx, cy, R, side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); g.closePath();
          const mg = g.createLinearGradient(cx - R, cy, cx + R, cy); mg.addColorStop(0, '#0a1a38'); mg.addColorStop(0.5, '#123a6e'); mg.addColorStop(1, '#0a1a38'); g.globalCompositeOperation = 'source-over'; g.fillStyle = mg; g.fill();
          g.strokeStyle = '#6fd6ff'; g.lineWidth = 4; g.shadowColor = '#2db7ff'; g.shadowBlur = 26; g.stroke(); g.shadowBlur = 0;
          g.strokeStyle = 'rgba(120,210,255,.45)'; g.lineWidth = 1.5; for (let q = 1; q <= 3; q++) { g.beginPath(); g.arc(cx, cy, R * (1 - q * 0.16), side < 0 ? Math.PI / 2 : -Math.PI / 2, side < 0 ? Math.PI * 1.5 : Math.PI / 2); g.stroke(); }
          g.restore(); g.globalCompositeOperation = 'lighter';
        }
        // rotating outer segments
        g.strokeStyle = 'rgba(120,225,255,.8)'; g.lineWidth = 3; g.setLineDash([R * 0.2, R * 0.12]); g.shadowColor = '#2db7ff'; g.shadowBlur = 18; g.beginPath(); g.arc(cx, cy, R * 1.12, t * 0.6, t * 0.6 + 6.283); g.stroke(); g.setLineDash([]); g.shadowBlur = 0;
        if (t > T.rescue) { const sw = ease((t - T.rescue) / 1.6); g.globalAlpha = (1 - sw) * fade; g.strokeStyle = '#bff0ff'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R * (1 + sw * 3.2), 0, 6.283); g.stroke(); }
        g.globalAlpha = 1;
      }
      // scene 4: blue-white flash into the app
      if (t > T.flash) { const f = ease((t - T.flash) / 0.8), gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.hypot(W, H) * f); gr.addColorStop(0, `rgba(220,248,255,${0.9 * Math.sin(Math.min(1, f) * 3.14)})`); gr.addColorStop(1, 'rgba(40,140,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
      g.globalCompositeOperation = 'source-over';
      raf = requestAnimationFrame(frame);
    }
    if (!gate) start();
  });
}
