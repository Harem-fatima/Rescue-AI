/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — intro.js
   Cinematic opening sequence (canvas 2D, additive glow compositing).

   Scene 1  · a glowing blue energy sphere accelerates out of the dark
   Scene 2  · the sphere locks in and morphs into a circular iris door
   Scene 3  · "RESCUE AI" materialises through layered glow
   Scene 4  · "Every Second Matters. Every Life Counts."
   Scene 5  · flash → cinematic reveal of the application

   Session memory: completing the intro sets sessionStorage ra.intro.done
   so it is not replayed on navigation within this session.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAIntro = (() => {
  const T = { approach: 2.5, iris: 2.6, irisDone: 4.35, wordmark: 4.5, tagline: 6.6, reveal: 8.7 };
  let canvas, g, W = 0, H = 0, dpr = 1;
  let raf = null, t0 = 0, running = false, done = false;
  let stars = [], streaks = [], sparks = [], shockwaves = [];
  let emblemImg = null;
  let phase = -1;
  let onComplete = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp01 = v => Math.max(0, Math.min(1, v));
  const easeInCubic = x => x * x * x;
  const easeOutCubic = x => 1 - Math.pow(1 - x, 3);
  const easeInOut = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.floor(W * dpr); canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildStars();
  }

  function buildStars() {
    stars = Array.from({ length: 260 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: rand(0.3, 1.6), tw: rand(0.6, 2.4), ph: rand(0, Math.PI * 2) }));
  }

  function drawBackground(t) {
    g.fillStyle = '#01040C'; g.fillRect(0, 0, W, H);
    // nebula washes
    const neb1 = g.createRadialGradient(W * 0.22, H * 0.24, 0, W * 0.22, H * 0.24, W * 0.5);
    neb1.addColorStop(0, 'rgba(18,60,110,0.30)'); neb1.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = neb1; g.fillRect(0, 0, W, H);
    const neb2 = g.createRadialGradient(W * 0.82, H * 0.78, 0, W * 0.82, H * 0.78, W * 0.55);
    neb2.addColorStop(0, 'rgba(8,120,150,0.22)'); neb2.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = neb2; g.fillRect(0, 0, W, H);
    // stars
    for (const s of stars) {
      const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.tw + s.ph));
      g.globalAlpha = a; g.fillStyle = '#DFF6FF';
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  }

  function spawnStreak() {
    const ang = Math.random() * Math.PI * 2;
    const dist = rand(Math.min(W, H) * 0.18, Math.min(W, H) * 0.46);
    streaks.push({ ang, dist, speed: rand(340, 720), len: rand(40, 130), alpha: 1 });
  }
  function drawStreaks(dt) {
    const cx = W / 2, cy = H * 0.46;
    for (const s of streaks) {
      s.dist += s.speed * dt; s.speed *= 1.02; s.alpha *= 0.965;
      if (s.alpha < 0.02) continue;
      const x1 = cx + Math.cos(s.ang) * s.dist, y1 = cy + Math.sin(s.ang) * s.dist;
      const x2 = cx + Math.cos(s.ang) * (s.dist + s.len), y2 = cy + Math.sin(s.ang) * (s.dist + s.len);
      const grad = g.createLinearGradient(x1, y1, x2, y2);
      grad.addColorStop(0, `rgba(190,250,255,${s.alpha})`); grad.addColorStop(1, 'rgba(23,224,255,0)');
      g.strokeStyle = grad; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    streaks = streaks.filter(s => s.alpha >= 0.02);
  }

  function drawSphere(tNorm, tAbs) {
    const cx = W / 2, cy = H * 0.46;
    const e = easeInCubic(clamp01(tNorm));
    const r = 6 + e * Math.min(W, H) * 0.30;
    const wob = 1 + 0.03 * Math.sin(tAbs * 21);
    // energy trail (behind, along approach axis = radial streaks)
    g.save(); g.globalCompositeOperation = 'lighter';
    const glow = g.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 3.1);
    glow.addColorStop(0, 'rgba(160,245,255,0.9)');
    glow.addColorStop(0.22, 'rgba(60,210,255,0.5)');
    glow.addColorStop(0.6, 'rgba(20,120,220,0.14)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, r * 3.1, 0, Math.PI * 2); g.fill();
    // core
    const core = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.05, cx, cy, r);
    core.addColorStop(0, '#FFFFFF'); core.addColorStop(0.28, '#BDF4FF'); core.addColorStop(0.62, '#23C9F2'); core.addColorStop(0.92, '#0A4E78'); core.addColorStop(1, 'rgba(6,30,60,0.9)');
    g.fillStyle = core; g.beginPath(); g.arc(cx, cy, r * wob, 0, Math.PI * 2); g.fill();
    // electric arcs on the surface
    for (let i = 0; i < 5; i++) {
      const a = tAbs * (1.4 + i * 0.31) + i * 2.1;
      g.strokeStyle = `rgba(220,255,255,${0.35 + 0.3 * Math.sin(tAbs * 13 + i * 9)})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(cx, cy, r * (0.55 + 0.36 * ((i * 0.173 + tAbs * 0.13) % 1)), a, a + 1.15);
      g.stroke();
    }
    g.restore();
    if (tNorm > 0.45) while (streaks.length < 60) spawnStreak();
    return r;
  }

  function drawShockwaves(dt) {
    for (const w of shockwaves) {
      w.r += w.speed * dt; w.alpha -= dt * 0.75;
      if (w.alpha <= 0) continue;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.strokeStyle = `rgba(150,240,255,${w.alpha})`; g.lineWidth = w.width;
      g.beginPath(); g.arc(W / 2, H * 0.46, w.r, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    shockwaves = shockwaves.filter(w => w.alpha > 0);
  }

  function drawIrisDoor(p, tAbs) {
    // p: 0..1 assembly progress of the circular iris door
    const cx = W / 2, cy = H * 0.46;
    const R = Math.min(W, H) * 0.30 * 1.06;
    const assemble = easeOutCubic(clamp01(p / 0.45));          // rings arrive
    const open = easeInOut(clamp01((p - 0.45) / 0.55));        // seam opens
    const doorAlpha = clamp01(p / 0.12);

    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = doorAlpha;

    // outer locking rings — tick marks rotate into alignment
    for (let ring = 0; ring < 3; ring++) {
      const rr = R * (1.02 + ring * 0.085);
      const align = clamp01(assemble - ring * 0.18);
      const rot = (1 - easeOutCubic(align)) * (ring % 2 ? 1 : -1) * 1.5 + tAbs * 0.05 * (ring + 1);
      g.save(); g.translate(cx, cy); g.rotate(rot);
      g.strokeStyle = ring === 1 ? 'rgba(124,234,255,0.9)' : 'rgba(23,224,255,0.55)';
      g.lineWidth = ring === 1 ? 3.2 : 1.6;
      g.shadowColor = '#17E0FF'; g.shadowBlur = 16;
      g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 2); g.stroke();
      // ticks
      const ticks = 42 + ring * 18;
      for (let i = 0; i < ticks; i++) {
        const a = (i / ticks) * Math.PI * 2;
        const long = i % 6 === 0;
        g.beginPath();
        g.moveTo(Math.cos(a) * (rr - (long ? 9 : 4)), Math.sin(a) * (rr - (long ? 9 : 4)));
        g.lineTo(Math.cos(a) * (rr + (long ? 9 : 4)), Math.sin(a) * (rr + (long ? 9 : 4)));
        g.lineWidth = long ? 2 : 1; g.shadowBlur = long ? 10 : 0; g.globalAlpha = doorAlpha * (0.5 + 0.5 * align);
        g.stroke(); g.globalAlpha = doorAlpha;
      }
      g.restore();
    }

    // the door disc itself — two half-discs that split apart
    const gap = open * R * 0.94;
    const seamGlow = g.createLinearGradient(cx - gap, cy, cx + gap, cy);
    seamGlow.addColorStop(0, 'rgba(0,0,0,0)'); seamGlow.addColorStop(0.5, `rgba(235,255,255,${0.25 + open * 0.75})`); seamGlow.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = seamGlow; g.fillRect(cx - gap - 60, cy - R, gap * 2 + 120, R * 2);

    const discGrad = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    discGrad.addColorStop(0, '#0B2740'); discGrad.addColorStop(0.75, '#071B30'); discGrad.addColorStop(1, '#04101F');
    for (const side of [-1, 1]) {
      g.save();
      g.beginPath();
      g.rect(side < 0 ? cx - R * 1.15 - gap : cx + gap, cy - R * 1.15, R * 1.15, R * 2.3);
      g.clip();
      g.fillStyle = discGrad;
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(23,224,255,0.8)'; g.lineWidth = 2.4; g.shadowColor = '#17E0FF'; g.shadowBlur = 18;
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
      // circuit seams on the door halves
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.18, cy + Math.sin(a) * R * 0.18);
        g.lineTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86);
        g.lineWidth = 1.1; g.shadowBlur = 4; g.globalAlpha = doorAlpha * 0.5; g.stroke(); g.globalAlpha = doorAlpha;
      }
      g.restore();
    }

    // doorway light — blinding core revealed as seam opens
    if (open > 0.02) {
      const beam = g.createRadialGradient(cx, cy, 0, cx, cy, R * (0.55 + open * 0.75));
      beam.addColorStop(0, `rgba(255,255,255,${0.95 * open})`);
      beam.addColorStop(0.35, `rgba(160,244,255,${0.65 * open})`);
      beam.addColorStop(1, 'rgba(23,224,255,0)');
      g.fillStyle = beam; g.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
    }
    // emblem materialises in the doorway
    if (open > 0.3 && emblemImg) {
      const es = R * 1.06 * easeOutBack(clamp01((open - 0.3) / 0.7));
      g.globalAlpha = doorAlpha * clamp01((open - 0.25) / 0.5);
      g.shadowColor = '#5FF0FF'; g.shadowBlur = 44;
      g.drawImage(emblemImg, cx - es / 2, cy - es / 2, es, es);
      g.shadowBlur = 0;
    }
    g.restore();
  }

  function drawSparks(dt) {
    for (const s of sparks) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 140 * dt; s.life -= dt;
      if (s.life <= 0) continue;
      g.globalAlpha = Math.max(0, s.life / s.maxLife);
      g.fillStyle = s.color;
      g.fillRect(s.x, s.y, s.size, s.size);
    }
    g.globalAlpha = 1;
    sparks = sparks.filter(s => s.life > 0);
    if (sparks.length < 160 && Math.random() < 0.75) {
      const ang = Math.random() * Math.PI * 2;
      sparks.push({ x: W / 2, y: H * 0.46, vx: Math.cos(ang) * rand(60, 380), vy: Math.sin(ang) * rand(60, 380) - 80, life: rand(0.5, 1.4), maxLife: 1.4, size: rand(1, 3.2), color: Math.random() < 0.3 ? '#FFFFFF' : '#7CEAFF' });
    }
  }

  /* ── DOM phase helpers ─────────────────────────────────── */
  function showWordmark() { const el = document.getElementById('intro-wordmark'); el.classList.remove('intro-hidden'); }
  function hideWordmark() { const el = document.getElementById('intro-wordmark'); el.style.transition = 'opacity .8s'; el.style.opacity = '0'; }
  function showTagline() { const el = document.getElementById('intro-tagline'); el.classList.remove('intro-hidden'); }
  function flash() { const el = document.getElementById('intro-flash'); el.style.transition = 'opacity .22s ease-in'; el.style.opacity = '1'; setTimeout(() => { el.style.transition = 'opacity .9s ease-out'; el.style.opacity = '0'; }, 240); }

  function finish() {
    if (done) return; done = true; running = false;
    if (raf) cancelAnimationFrame(raf);
    try { sessionStorage.setItem('ra.intro.done', '1'); } catch {}
    const intro = document.getElementById('intro-screen');
    intro.style.transition = 'opacity .85s ease, filter .85s ease'; intro.style.opacity = '0'; intro.style.filter = 'blur(10px)';
    setTimeout(() => { intro.style.display = 'none'; }, 900);
    RAAudio.startMusic();
    onComplete && onComplete();
  }

  function loop() {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    const t = (now - t0) / 1000;
    const dt = Math.min(0.05, 1 / 60);

    drawBackground(t);

    // phase bookkeeping
    const newPhase =
      t < T.approach ? 0 :
      t < T.irisDone ? 1 :
      t < T.wordmark ? 2 :
      t < T.tagline ? 3 : 4;
    if (newPhase !== phase) {
      phase = newPhase;
      if (phase === 1) { RAAudio.whoosh(); setTimeout(() => { RAAudio.impact(); shockwaves.push({ r: 30, speed: 900, alpha: 0.9, width: 7 }, { r: 10, speed: 520, alpha: 0.75, width: 3.5 }); }, 120); }
      else if (phase === 2) { RAAudio.shimmer(); showWordmark(); }
      else if (phase === 3) { hideWordmark(); showTagline(); RAAudio.chime(); }
      else if (phase === 4) { flash(); setTimeout(finish, 820); }
    }

    if (t < T.approach) {
      drawStreaks(dt);
      drawSphere(t / T.approach, t);
    } else if (t < T.irisDone) {
      drawStreaks(dt);
      drawShockwaves(dt);
      drawSparks(dt);
      drawIrisDoor((t - T.approach) / (T.irisDone - T.approach), t);
    } else {
      // wordmark / tagline backdrop: dim the scene, keep faint particles
      g.fillStyle = `rgba(1,4,12,${phase >= 3 ? 0.55 : 0.3})`; g.fillRect(0, 0, W, H);
      drawSparks(dt);
      // faint emblem halo remains
      if (emblemImg && phase < 4) {
        const R = Math.min(W, H) * 0.30 * 1.06;
        g.save(); g.globalAlpha = 0.16; g.shadowColor = '#17E0FF'; g.shadowBlur = 60;
        g.drawImage(emblemImg, W / 2 - R, H * 0.46 - R, R * 2, R * 2); g.restore();
      }
    }

    if (t >= T.reveal + 1 && phase === 4) finish();
  }

  function start(callback) {
    onComplete = callback || null;
    if (sessionStorage.getItem('ra.intro.done') === '1' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      // honour session memory / reduced motion: straight to the app
      done = true;
      const intro = document.getElementById('intro-screen');
      intro.style.display = 'none';
      RAAudio.startMusic();
      onComplete && onComplete();
      return;
    }
    canvas = document.getElementById('intro-canvas');
    g = canvas.getContext('2d');
    emblemImg = new Image();
    emblemImg.src = 'assets/emblem-square.png';

    resize();
    window.addEventListener('resize', resize, { passive: true });
    document.getElementById('intro-skip').addEventListener('click', () => { RAAudio.click(); flash(); finish(); });
    // first gesture: resume audio so cues are audible
    const kick = () => { RAAudio.init(); window.removeEventListener('pointerdown', kick); window.removeEventListener('keydown', kick); };
    window.addEventListener('pointerdown', kick); window.addEventListener('keydown', kick);

    RAAudio.rumble();
    t0 = performance.now();
    running = true;
    loop();
  }

  return { start };
})();
window.RAIntro = RAIntro;
