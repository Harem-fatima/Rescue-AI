/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — audio.js
   Cinematic Web Audio engine. No audio files required: every cue is
   synthesised. Master / music / effects buses with persistent levels
   (localStorage), mute, and music ducking under emergency alerts.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAAudio = (() => {
  const KEY = 'ra.audio.settings.v1';
  const defaults = { master: 0.8, music: 0.55, sfx: 0.85, muted: false, notifSound: true };

  let settings = load();
  let ctx = null;
  let masterGain, musicGain, sfxGain, musicDuck;
  let musicNodes = [];
  let musicStarted = false;
  let sirenNodes = null;

  function load() {
    try { return Object.assign({}, defaults, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch { return { ...defaults }; }
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} }

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain(); masterGain.gain.value = settings.muted ? 0 : settings.master; masterGain.connect(ctx.destination);
    musicDuck = ctx.createGain(); musicDuck.gain.value = 1; musicDuck.connect(masterGain);
    musicGain = ctx.createGain(); musicGain.gain.value = settings.music; musicGain.connect(musicDuck);
    sfxGain = ctx.createGain(); sfxGain.gain.value = settings.sfx; sfxGain.connect(masterGain);
    return ctx;
  }
  const now = () => ctx.currentTime;
  const clamp = v => Math.max(0, Math.min(1, v));

  /* ── Music: dark cinematic drone (pad + pulse + shimmer) ── */
  function startMusic() {
    if (!ensureCtx() || musicStarted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    musicStarted = true;
    const t = now();

    const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 420; padFilter.Q.value = 8;
    padFilter.connect(musicGain);

    [55, 55 * 1.5, 110 * 1.335].forEach((freq, i) => {
      const o = ctx.createOscillator(); o.type = i === 2 ? 'sine' : 'sawtooth'; o.frequency.value = freq; o.detune.value = i * 7 - 7;
      const g = ctx.createGain(); g.gain.value = 0;
      o.connect(g); g.connect(padFilter);
      g.gain.setTargetAtTime(i === 0 ? 0.16 : 0.07, t, 2.2);
      o.start(t); musicNodes.push(o, g);
    });

    // slow filter sweep for motion
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 260;
    lfo.connect(lfoGain); lfoGain.connect(padFilter.frequency); lfo.start(t); musicNodes.push(lfo, lfoGain);

    // heartbeat pulse (kick pattern, low energy)
    const pulseGain = ctx.createGain(); pulseGain.gain.value = 0.5; pulseGain.connect(musicGain);
    const pulse = () => {
      if (!musicStarted) return;
      const pt = now();
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(52, pt); o.frequency.exponentialRampToValueAtTime(30, pt + 0.34);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, pt); g.gain.exponentialRampToValueAtTime(0.34, pt + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, pt + 0.42);
      o.connect(g); g.connect(pulseGain); o.start(pt); o.stop(pt + 0.5);
      musicNodes.push(o, g);
    };
    pulse(); const pulseTimer = setInterval(pulse, 1500);
    musicNodes.push({ stop() { clearInterval(pulseTimer); } });

    // airy shimmer
    const shimmer = ctx.createOscillator(); shimmer.type = 'sine'; shimmer.frequency.value = 1320;
    const shimmerGain = ctx.createGain(); shimmerGain.gain.value = 0.012;
    const shimmerLfo = ctx.createOscillator(); shimmerLfo.frequency.value = 0.11;
    const shimmerLfoGain = ctx.createGain(); shimmerLfoGain.gain.value = 0.008;
    shimmerLfo.connect(shimmerLfoGain); shimmerLfoGain.connect(shimmerGain.gain);
    shimmer.connect(shimmerGain); shimmerGain.connect(musicGain);
    shimmer.start(t); shimmerLfo.start(t); musicNodes.push(shimmer, shimmerGain, shimmerLfo, shimmerLfoGain);
  }
  function stopMusic() {
    musicNodes.forEach(n => { try { n.stop ? n.stop() : n.disconnect && n.disconnect(); } catch {} });
    musicNodes = []; musicStarted = false;
  }
  function duckMusic(amount = 0.22, holdMs = 2600) {
    if (!ensureCtx()) return;
    const t = now();
    musicDuck.gain.cancelScheduledValues(t);
    musicDuck.gain.setTargetAtTime(amount, t, 0.12);
    setTimeout(() => { if (ctx) musicDuck.gain.setTargetAtTime(1, now(), 0.6); }, holdMs);
  }

  /* ── SFX primitives ── */
  function tone({ freq = 440, end = null, type = 'sine', dur = 0.2, gain = 0.2, attack = 0.005, when = 0 }) {
    if (!ensureCtx()) return;
    const t = now() + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (end) o.frequency.exponentialRampToValueAtTime(Math.max(1, end), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
  }
  function noiseBurst({ dur = 0.4, from = 200, to = 4000, gain = 0.3, when = 0, type = 'bandpass', q = 1.4 }) {
    if (!ensureCtx()) return;
    const t = now() + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t); filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter); filter.connect(g); g.connect(sfxGain); src.start(t);
  }

  /* ── Named cues ── */
  const api = {
    init() { ensureCtx(); },
    // UI
    click() { tone({ freq: 2400, type: 'square', dur: 0.03, gain: 0.05 }); },
    hover() { tone({ freq: 3200, type: 'sine', dur: 0.02, gain: 0.02 }); },
    success() { tone({ freq: 660, dur: 0.14, type: 'sine', gain: 0.16 }); tone({ freq: 990, dur: 0.22, type: 'sine', gain: 0.16, when: 0.09 }); },
    error() { tone({ freq: 190, dur: 0.25, type: 'square', gain: 0.09 }); tone({ freq: 150, dur: 0.3, type: 'square', gain: 0.09, when: 0.14 }); },
    // Notifications — alerts take priority over music
    chime() { tone({ freq: 1320, dur: 0.35, type: 'sine', gain: 0.14 }); tone({ freq: 1760, dur: 0.5, type: 'sine', gain: 0.1, when: 0.12 }); },
    alert() { // urgent multi-tone for severity ≥ 4
      duckMusic(0.18, 3000);
      for (let i = 0; i < 3; i++) {
        tone({ freq: 880, type: 'sawtooth', dur: 0.16, gain: 0.16, when: i * 0.36 });
        tone({ freq: 1174, type: 'sawtooth', dur: 0.16, gain: 0.16, when: i * 0.36 + 0.17 });
      }
    },
    dispatchConfirm() { duckMusic(0.35, 1600); tone({ freq: 740, dur: 0.16, gain: 0.2 }); tone({ freq: 1108, dur: 0.16, gain: 0.2, when: 0.1 }); tone({ freq: 1480, dur: 0.42, gain: 0.22, when: 0.2 }); },
    resolved() { duckMusic(0.4, 1500); [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.4, gain: 0.15, when: i * 0.11 })); },
    // Cinematic intro cues
    rumble() { noiseBurst({ dur: 2.6, from: 30, to: 220, gain: 0.5, type: 'lowpass' }); tone({ freq: 36, end: 58, type: 'sine', dur: 2.4, gain: 0.34 }); },
    whoosh() { noiseBurst({ dur: 1.5, from: 120, to: 5200, gain: 0.42, type: 'bandpass', q: 2.4 }); tone({ freq: 90, end: 340, type: 'sawtooth', dur: 1.4, gain: 0.1 }); },
    impact() { tone({ freq: 120, end: 30, type: 'sine', dur: 1.5, gain: 0.55 }); noiseBurst({ dur: 0.9, from: 2500, to: 60, gain: 0.5, type: 'lowpass' }); },
    shimmer() { [1568, 2093, 2637, 3136].forEach((f, i) => tone({ freq: f, dur: 1.5, gain: 0.07, when: i * 0.18 })); },
    // Vehicle siren (loop while en route)
    sirenStart() {
      if (!ensureCtx() || sirenNodes) return;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 700;
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.62;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 180;
      lfo.connect(lfoGain); lfoGain.connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now()); g.gain.setTargetAtTime(0.05, now(), 0.6);
      o.connect(g); g.connect(sfxGain); o.start(); lfo.start();
      sirenNodes = { o, lfo, g };
    },
    sirenStop() {
      if (!sirenNodes) return;
      try { sirenNodes.g.gain.setTargetAtTime(0.0001, now(), 0.35); const s = sirenNodes; setTimeout(() => { try { s.o.stop(); s.lfo.stop(); } catch {} }, 1600); } catch {}
      sirenNodes = null;
    },
    // Music control
    startMusic, stopMusic,
    isMusicRunning: () => musicStarted,
    // Levels
    getSettings: () => ({ ...settings }),
    setMaster(v) { settings.master = clamp(v); if (masterGain) masterGain.gain.value = settings.muted ? 0 : settings.master; persist(); },
    setMusic(v) { settings.music = clamp(v); if (musicGain) musicGain.gain.value = settings.music; persist(); },
    setSfx(v) { settings.sfx = clamp(v); if (sfxGain) sfxGain.gain.value = settings.sfx; persist(); },
    toggleMute() { settings.muted = !settings.muted; if (masterGain) masterGain.gain.value = settings.muted ? 0 : settings.master; persist(); return settings.muted; },
    setNotifSound(on) { settings.notifSound = !!on; persist(); },
    getNotifSound() { return settings.notifSound !== false; }
  };
  return api;
})();
window.RAAudio = RAAudio;
