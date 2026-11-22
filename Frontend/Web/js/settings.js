/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — settings.js
   Audio mixer wiring, imagery switch, demo scenario loader (explicit
   user action, labelled), about/native core panel, intro replay.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RASettings = (() => {
  const { $ } = RAUI;

  function sliderFill(el) {
    const min = Number(el.min || 0), max = Number(el.max || 100), v = Number(el.value);
    el.style.setProperty('--fill', (((v - min) / (max - min)) * 100) + '%');
  }

  function wireMixer() {
    const s = RAAudio.getSettings();
    const master = $('#vol-master'), music = $('#vol-music'), sfx = $('#vol-sfx');
    master.value = Math.round(s.master * 100); music.value = Math.round(s.music * 100); sfx.value = Math.round(s.sfx * 100);
    const syncVal = () => { $('#vol-master-val').textContent = master.value; $('#vol-music-val').textContent = music.value; $('#vol-sfx-val').textContent = sfx.value; };
    [master, music, sfx].forEach(el => { sliderFill(el); el.addEventListener('input', () => sliderFill(el)); });
    master.addEventListener('input', () => { RAAudio.setMaster(master.value / 100); syncVal(); });
    music.addEventListener('input', () => { RAAudio.setMusic(music.value / 100); syncVal(); });
    sfx.addEventListener('input', () => { RAAudio.setSfx(sfx.value / 100); syncVal(); });
    syncVal();

    RAUI.setMuteUi(s.muted);
    $('#btn-toggle-mute').addEventListener('click', () => { RAAudio.click(); RAUI.setMuteUi(RAAudio.toggleMute()); });
    $('#btn-test-alert').addEventListener('click', () => RAAudio.alert());
    $('#btn-test-confirm').addEventListener('click', () => RAAudio.dispatchConfirm());
    $('#btn-test-resolve').addEventListener('click', () => RAAudio.resolved());

    $('#opt-notif-sound').checked = RAAudio.getNotifSound();
    $('#opt-notif-sound').addEventListener('change', e => { RAAudio.setNotifSound(e.target.checked); RAUI.toast('info', 'NOTIFICATION SOUNDS', e.target.checked ? 'Enabled.' : 'Muted (visual toasts only).'); });
  }

  function wireExperience() {
    $('#btn-replay-intro').addEventListener('click', () => {
      RAAudio.click();
      sessionStorage.removeItem('ra.intro.done');
      location.reload();
    });

    const imagery = $('#opt-imagery');
    imagery.value = localStorage.getItem('ra.imagery') === 'grid' ? 'grid' : 'osm';
    imagery.addEventListener('change', () => {
      localStorage.setItem('ra.imagery', imagery.value);
      RAMap.setImagery(imagery.value);
      RAUI.toast('info', 'IMAGERY SWITCHED', imagery.value === 'grid' ? 'Holographic grid — fully offline.' : 'OpenStreetMap tiles (needs internet).');
    });

    $('#btn-load-demo').addEventListener('click', loadDemo);
  }

  async function loadDemo() {
    const btn = $('#btn-load-demo');
    if (RAState.ui.demoLoaded) { RAUI.toast('info', 'DEMO ALREADY LOADED', 'The demo incidents are live in this session’s backend.'); return; }
    RAUI.confirmModal({
      title: 'LOAD DEMO SCENARIO', confirmLabel: 'LOAD 3 INCIDENTS',
      message: 'This registers 3 SAMPLE incidents through the real backend (so heap, queue and dispatch treat them as genuine records). They are labelled as DEMO in this session. Never loaded automatically.',
      onConfirm: async () => {
        btn.disabled = true; btn.textContent = 'LOADING…';
        const demo = [ { type: 1, location: 3, severity: 4 }, { type: 3, location: 2, severity: 3 }, { type: 5, location: 5, severity: 5 } ];
        // type indexes (1-based): 1 Fire · 3 Road Accident · 5 Building Collapse
        // location indexes (1-based): 2 D-Ground · 3 Susan Road · 5 Jinnah Colony
        let loaded = 0;
        for (const d of demo) {
          try { const res = await RABridge.addEmergency(d.type, d.location, d.severity); if (res.success) loaded++; } catch {}
        }
        RAState.ui.demoLoaded = loaded > 0;
        $('#demo-banner').hidden = loaded === 0;
        await RAu.sync('demo-load');
        btn.disabled = false; btn.textContent = 'LOAD DEMO (3 INCIDENTS)';
        RAUI.toast(loaded ? 'success' : 'error', loaded ? 'DEMO LOADED' : 'DEMO FAILED', loaded ? `${loaded} demo incidents registered via the backend — see the dispatch screen.` : 'Backend unreachable.');
        if (loaded) {
          RAu.notify({ kind: 'demo', sev: 5, text: 'Demo scenario loaded: 3 sample incidents registered through the real backend.', silent: true });
        }
      }
    });
  }

  async function renderNativeInfo() {
    const pre = $('#about-native');
    try {
      const v = await RABridge.getVersion();
      pre.textContent = [
        'BRIDGE   ' + (v.bridge || '1.0.0'),
        'BACKEND  original Rescue-ai C++ (unchanged)',
        'GRAPH    ' + (v.locations || 8) + ' nodes · Dijkstra · BFS · DFS',
        'TYPES    ' + (v.types || 7) + ' emergency categories',
        'HOST     WPF + WebView2 (.NET 8) · x64',
        'MAP      CesiumJS 1.147 (vendored locally)'
      ].join('\n');
    } catch {
      pre.textContent = 'Bridge unavailable — running outside the native host.';
    }
  }

  function wire() {
    wireMixer();
    wireExperience();
    renderNativeInfo();
  }

  return { wire };
})();
window.RASettings = RASettings;
