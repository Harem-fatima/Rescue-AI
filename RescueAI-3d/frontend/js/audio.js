// RescueAI sound system, synthesised live with the Web Audio API.
// There are no audio files: nothing to license, nothing that can go missing.
//
// Structure: everything goes through one master gain. Two buses sit under it:
//   music bus  : the cinematic background score (looping pad, sub drone and a soft arpeggio with echo)
//   effects bus: clicks, alerts, dispatch/resolve cues, siren, engine
// Rules that keep it professional:
//   * Emergency alerts have priority: the music ducks under them, and only one alert plays at a time.
//   * A siren only plays while a unit is driving to an incident, one voice at a time, louder when the camera is near it.
//   * The music keeps playing across every page and panel (one audio context for the whole app).
//   * Browsers keep audio locked until the first click or key press; the intro gate provides that click.

const LS = { on: 'rescueai.sound', vol: 'rescueai.volume', mus: 'rescueai.music', musVol: 'rescueai.musicVol', sfxVol: 'rescueai.sfxVol' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const read = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* storage unavailable */ } };
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI note number to frequency

class Sound {
  constructor() {
    this.enabled = read(LS.on, 'on') !== 'off'; this.musicOn = read(LS.mus, 'on') !== 'off';
    this.volume = clamp(parseFloat(read(LS.vol, 0.7)), 0, 1); this.musicVol = clamp(parseFloat(read(LS.musVol, 0.5)), 0, 1); this.sfxVol = clamp(parseFloat(read(LS.sfxVol, 0.8)), 0, 1);
    this.ctx = null; this.siren = null; this.engine = null; this.music = null; this.lastNotify = 0; this.pending = 0; this.listeners = []; this.alertUntil = 0;
  }

  // Must run inside a user gesture the first time (browser autoplay policy). Safe to call repeatedly.
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      const c = this.ctx = new AC();
      this.master = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.connect(this.master);
      this.musicBus = c.createGain(); this.duckBus = c.createGain(); this.musicBus.connect(this.duckBus); this.duckBus.connect(this.master);
      this._levels();
      document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) this.ctx.suspend().catch(() => {}); else if (this.enabled) this.ctx.resume().catch(() => {}); });
      if (this.enabled && this.musicOn && this.wantMusic) this._startMusic();
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => {});
    return true;
  }
  _levels() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.sfxVol, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.musicOn ? this.musicVol * 0.9 : 0, t, 0.4);
  }
  onChange(fn) { this.listeners.push(fn); }
  _emit() { this.listeners.forEach(f => f()); }
  setEnabled(b) { this.enabled = !!b; write(LS.on, b ? 'on' : 'off'); if (b) this.unlock(); this._levels(); if (!b) { this._stopSirenNow(); this.setEngine(0); } this._emit(); }
  setVolume(v) { this.volume = clamp(v, 0, 1); write(LS.vol, this.volume); this._levels(); }
  setMusicVolume(v) { this.musicVol = clamp(v, 0, 1); write(LS.musVol, this.musicVol); this._levels(); }
  setSfxVolume(v) { this.sfxVol = clamp(v, 0, 1); write(LS.sfxVol, this.sfxVol); this._levels(); }
  setMusicOn(b) { this.musicOn = !!b; write(LS.mus, b ? 'on' : 'off'); if (b && this.ctx) this._startMusic(); this._levels(); this._emit(); }
  get ready() { return this.enabled && this.ctx && this.ctx.state === 'running'; }

  // ---- building blocks (all effects go to the effects bus) ----
  _tone(freq, at, dur, { type = 'sine', gain = 0.16, attack = 0.012, slide = 0, lp = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), at + dur);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    let node = o; if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
    node.connect(g); g.connect(this.sfx); o.start(at); o.stop(at + dur + 0.05);
  }
  _noise(at, dur, { gain = 0.08, hp = 1200, lp = 5000, sweepTo = 0 } = {}) {
    const c = this.ctx, n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(); s.buffer = buf;
    const a = c.createBiquadFilter(); a.type = 'highpass'; a.frequency.value = hp; const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.setValueAtTime(lp, at);
    if (sweepTo) b.frequency.exponentialRampToValueAtTime(sweepTo, at + dur);
    const g = c.createGain(); g.gain.value = gain; s.connect(a); a.connect(b); b.connect(g); g.connect(this.sfx); s.start(at);
  }
  _duck(seconds, to = 0.22) {   // emergency sounds have priority: pull the music down, then bring it back
    if (!this.ctx) return; const t = this.ctx.currentTime, g = this.duckBus.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.06); g.setTargetAtTime(1, t + seconds, 0.5);
  }

  // ---- interface sounds ----
  click() { if (!this.ready) return; const t = this.ctx.currentTime; this._tone(1500, t, 0.05, { gain: 0.05, type: 'triangle' }); this._tone(2300, t + 0.012, 0.04, { gain: 0.025 }); }
  tick() { if (!this.ready) return; this._tone(1900, this.ctx.currentTime, 0.03, { gain: 0.03 }); }
  hover() { if (!this.ready) return; this._tone(2600, this.ctx.currentTime, 0.025, { gain: 0.012 }); }
  open() { if (!this.ready) return; const t = this.ctx.currentTime; this._noise(t, 0.22, { gain: 0.03, hp: 600, lp: 600, sweepTo: 4000 }); this._tone(520, t, 0.18, { gain: 0.04, slide: 260 }); }

  // ---- event sounds ----
  // A new emergency was registered. Merged if several arrive within a moment (scenarios register quickly).
  newEmergency(severity) {
    if (!this.ready) return;
    this.pending = Math.max(this.pending, severity);
    const wait = Math.max(0, 450 - (performance.now() - this.lastNotify)); if (this._nt) return;
    this._nt = setTimeout(() => {
      this._nt = null; const sev = this.pending; this.pending = 0; this.lastNotify = performance.now(); if (!this.ready) return;
      const t = this.ctx.currentTime + 0.02;
      if (sev >= 4) this.alert(sev);
      else if (sev === 3) { this._tone(660, t, 0.16, { gain: 0.09 }); this._tone(990, t + 0.15, 0.26, { gain: 0.09 }); }
      else this._tone(880, t, 0.22, { gain: 0.07 });
    }, wait);
  }
  // Critical alert: a two-tone klaxon with a low thump. Only one alert at a time; the music ducks underneath.
  alert(sev = 4) {
    if (!this.ready || performance.now() < this.alertUntil) return;
    const t = this.ctx.currentTime + 0.02, cycles = sev >= 5 ? 4 : 3; this.alertUntil = performance.now() + (cycles * 0.5 + 0.6) * 1000;
    this._duck(cycles * 0.5 + 0.4);
    for (let i = 0; i < cycles; i++) { this._tone(sev >= 5 ? 960 : 840, t + i * 0.5, 0.22, { type: 'square', gain: 0.07, lp: 2600 }); this._tone(sev >= 5 ? 720 : 630, t + i * 0.5 + 0.25, 0.22, { type: 'square', gain: 0.07, lp: 2600 }); }
    this._tone(90, t, 0.6, { gain: 0.22, slide: -35 });
  }
  dispatched() { // short radio squelch + two chirps
    if (!this.ready) return; const t = this.ctx.currentTime + 0.02;
    this._noise(t, 0.07, { gain: 0.07 }); this._tone(1320, t + 0.08, 0.07, { type: 'square', gain: 0.045, lp: 3000 }); this._tone(1760, t + 0.17, 0.09, { type: 'square', gain: 0.045, lp: 3000 });
    this._tone(660, t + 0.3, 0.35, { gain: 0.05, type: 'triangle' });
  }
  arrived() { if (!this.ready) return; const t = this.ctx.currentTime + 0.02; this._tone(523, t, 0.3, { gain: 0.09, type: 'triangle' }); this._tone(784, t + 0.14, 0.42, { gain: 0.09, type: 'triangle' }); }
  resolved() { if (!this.ready) return; const t = this.ctx.currentTime + 0.02; [523, 659, 784, 1047].forEach((f, i) => this._tone(f, t + i * 0.09, 0.55, { gain: 0.07 })); }
  warn() { if (!this.ready) return; const t = this.ctx.currentTime + 0.02; this._tone(196, t, 0.2, { type: 'square', gain: 0.05, lp: 700 }); this._tone(147, t + 0.2, 0.3, { type: 'square', gain: 0.05, lp: 700 }); }
  scan() { if (!this.ready) return; const t = this.ctx.currentTime; this._noise(t, 0.9, { gain: 0.035, hp: 800, lp: 500, sweepTo: 6000 }); this._tone(300, t, 0.9, { gain: 0.04, slide: 900, type: 'sine' }); }

  // ---- intro score (scenes: energy ball, rescue reveal, message, enter) ----
  introSfx(name) {
    if (!this.ready) return; const t = this.ctx.currentTime + 0.02;
    if (name === 'whoosh') { this._noise(t, 3.6, { gain: 0.09, hp: 200, lp: 400, sweepTo: 7000 }); this._tone(80, t, 3.6, { gain: 0.1, slide: 420, type: 'sawtooth', lp: 900 }); }
    else if (name === 'boom') { this._tone(70, t, 1.6, { gain: 0.35, slide: -35 }); this._noise(t, 0.5, { gain: 0.12, hp: 100, lp: 3000, sweepTo: 200 }); }
    else if (name === 'doors') { this._noise(t, 1.8, { gain: 0.07, hp: 300, lp: 300, sweepTo: 5000 }); this._tone(110, t, 1.8, { gain: 0.12, slide: 220, type: 'sawtooth', lp: 700 }); }
    else if (name === 'hit') { this._tone(55, t, 2.6, { gain: 0.4, slide: -20 }); this._tone(880, t, 2.2, { gain: 0.07, type: 'triangle' }); this._tone(1320, t + 0.02, 2.0, { gain: 0.05, type: 'triangle' }); this._noise(t, 0.6, { gain: 0.1, hp: 1500, lp: 9000, sweepTo: 1500 }); }
    else if (name === 'shimmer') { [1046, 1318, 1568, 2093].forEach((f, i) => this._tone(f, t + i * 0.14, 1.6, { gain: 0.035 })); }
    else if (name === 'enter') { this._noise(t, 1.2, { gain: 0.08, hp: 400, lp: 800, sweepTo: 9000 }); this._tone(220, t, 1.2, { gain: 0.1, slide: 440, type: 'triangle' }); }
  }

  // ---- background music: slow minor-key pad progression, deep sub drone, soft echoing arpeggio ----
  set wantMusic(v) { this._wantMusic = v; } get wantMusic() { return this._wantMusic !== false; }
  _startMusic() {
    if (this.music || !this.ctx) return; const c = this.ctx, now = c.currentTime;
    const out = c.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(1, now, 2.5); out.connect(this.musicBus);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.5; lp.connect(out);
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lfoG = c.createGain(); lfoG.gain.value = 500; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(now);   // slow filter breathing
    const chords = [[62, 65, 69, 72], [58, 62, 65, 69], [65, 69, 72, 76], [60, 64, 67, 71]];   // Dm9, Bbmaj7, Fmaj7, Cmaj7
    const voices = [0, 1, 2, 3].map(i => { const a = c.createOscillator(), b = c.createOscillator(); a.type = 'sawtooth'; b.type = 'sawtooth'; a.detune.value = -9; b.detune.value = 9; const g = c.createGain(); g.gain.value = 0.045; a.connect(g); b.connect(g); g.connect(lp); a.start(now); b.start(now); return [a, b]; });
    const sub = c.createOscillator(); sub.type = 'sine'; const subG = c.createGain(); subG.gain.value = 0.16; sub.connect(subG); subG.connect(out); sub.start(now);
    const delay = c.createDelay(1.5); delay.delayTime.value = 0.375; const fb = c.createGain(); fb.gain.value = 0.42; const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2400;
    delay.connect(dlp); dlp.connect(fb); fb.connect(delay); dlp.connect(out);
    const m = { out, lfo, voices, sub, timer: null, step: 0, bar: 0 };
    const setChord = (k, t) => { chords[k].forEach((n, i) => voices[i].forEach(o => o.frequency.setTargetAtTime(hz(n), t, 1.2))); sub.frequency.setTargetAtTime(hz(chords[k][0] - 24), t, 0.6); };
    setChord(0, now);
    const pattern = [0, 2, 3, 2, 1, 3, 2, 3];
    m.timer = setInterval(() => {   // one arpeggio note every 0.375 s, a new chord every 8 notes x 2
      if (!this.ctx || this.ctx.state !== 'running') return; const t = c.currentTime + 0.05, chord = chords[m.bar % 4];
      if (m.step % 16 === 0 && m.step) { m.bar++; setChord(m.bar % 4, t); }
      const note = chord[pattern[m.step % 8]] + 24;
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = hz(note); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      o.connect(g); g.connect(delay); g.connect(out); o.start(t); o.stop(t + 0.8); m.step++;
    }, 375);
    this.music = m;
  }
  startMusic() { this.wantMusic = true; if (this.ctx && this.enabled && this.musicOn) this._startMusic(); }

  // ---- vehicle engine: low hum following the speed of the unit the camera is on ----
  setEngine(level, speed = 0) {
    if (!this.ctx) return;
    if (!this.ready || level <= 0.001) { if (this.engine) { this.engine.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2); if (!this.engine.idle) { this.engine.idle = performance.now(); setTimeout(() => { const e = this.engine; if (e && e.idle && performance.now() - e.idle > 1000) { try { e.o.stop(); e.o2.stop(); } catch (x) { /* stopped */ } this.engine = null; } }, 1300); } } return; }
    if (!this.engine) {
      const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'square'; lp.type = 'lowpass'; lp.frequency.value = 420; g.gain.value = 0.0001; o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.sfx); o.start(); o2.start(); this.engine = { o, o2, g, lp, idle: 0 };
    }
    const e = this.engine, t = this.ctx.currentTime; e.idle = 0; const f = 38 + clamp(speed, 0, 30) * 2.2;
    e.o.frequency.setTargetAtTime(f, t, 0.15); e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.15); e.lp.frequency.setTargetAtTime(300 + speed * 18, t, 0.2); e.g.gain.setTargetAtTime(clamp(level, 0, 1) * 0.07, t, 0.2);
  }

  // ---- siren: level 0..1 is loudness, pan -1..1 is where it is on screen. Level 0 fades it out. ----
  setSiren(level, pan = 0) {
    if (!this.ctx) return;
    if (!this.ready || level <= 0.001) { if (this.siren) this._fadeSiren(); return; }
    if (!this.siren) this._startSiren();
    const s = this.siren, now = this.ctx.currentTime; s.idleSince = 0;
    s.gain.gain.setTargetAtTime(clamp(level, 0, 1) * 0.16, now, 0.3);
    if (s.pan) s.pan.pan.setTargetAtTime(clamp(pan, -1, 1) * 0.8, now, 0.2);
  }
  _startSiren() {
    const c = this.ctx, now = c.currentTime;
    const osc = c.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 900;
    const osc2 = c.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 1800;
    const lfo = c.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 0.3;
    const depth = c.createGain(); depth.gain.value = 330; lfo.connect(depth); depth.connect(osc.frequency);
    const depth2 = c.createGain(); depth2.gain.value = 660; lfo.connect(depth2); depth2.connect(osc2.frequency);
    const mix2 = c.createGain(); mix2.gain.value = 0.18;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.7;
    const bp = c.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 1100; bp.gain.value = 4;
    const gain = c.createGain(); gain.gain.value = 0.0001; const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    osc.connect(lp); osc2.connect(mix2); mix2.connect(lp); lp.connect(bp); bp.connect(gain);
    if (pan) { gain.connect(pan); pan.connect(this.sfx); } else gain.connect(this.sfx);
    osc.start(now); osc2.start(now); lfo.start(now);
    const cycle = () => { if (!this.siren || this.siren.lfo !== lfo) return; const yelp = this.siren.mode === 'wail'; this.siren.mode = yelp ? 'yelp' : 'wail'; lfo.frequency.setTargetAtTime(yelp ? 2.2 : 0.3, c.currentTime, 0.4); this.siren.timer = setTimeout(cycle, yelp ? 3200 : 9000); };
    this.siren = { osc, osc2, lfo, gain, pan, mode: 'wail', timer: setTimeout(cycle, 9000), idleSince: 0 };
  }
  _fadeSiren() {
    const s = this.siren; if (!s) return; s.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
    if (!s.idleSince) { s.idleSince = performance.now(); setTimeout(() => { if (this.siren === s && s.idleSince && performance.now() - s.idleSince > 1200) this._stopSirenNow(); }, 1500); }
  }
  _stopSirenNow() {
    const s = this.siren; if (!s) return; this.siren = null; clearTimeout(s.timer);
    try { s.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05); setTimeout(() => { [s.osc, s.osc2, s.lfo].forEach(o => { try { o.stop(); } catch (e) { /* already stopped */ } }); }, 250); } catch (e) { /* ignore */ }
  }
  get sirenActive() { return !!this.siren; }
}

export const sound = new Sound();
// Browsers block audio until the person interacts; the first click or key press unlocks it.
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => sound.unlock(), { capture: true });
