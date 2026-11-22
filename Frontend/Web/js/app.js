/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — app.js
   Boot sequence: detect the native bridge → run intro → reveal app →
   initial backend sync → render all modules → keep state fresh.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

(function boot() {
  const startedAt = performance.now();

  function revealApp() {
    const shell = document.getElementById('app-shell');
    shell.classList.remove('hidden');
    shell.removeAttribute('aria-hidden');
    shell.style.animation = 'appReveal .9s cubic-bezier(.2,1.1,.3,1)';
    const style = document.createElement('style');
    style.textContent = '@keyframes appReveal{0%{opacity:0;transform:scale(1.045);filter:blur(10px)}60%{opacity:1}100%{opacity:1;transform:none;filter:none}}';
    document.head.appendChild(style);
    RAMap.init('dashboard', 'cesium-dashboard').then(ok => {
      if (!ok) console.warn('Dashboard Cesium viewer failed to initialise.');
      RAu.sync('initial');
      RAMap.flyHomeDashboard(false);
      // cinematic push-in after reveal
      setTimeout(() => RAMap.flyHomeDashboard(true), 120);
    });
  }

  function wireReSync() {
    RAu.onSync(state => {
      if (!state) return;
      RADashboard.renderAll(state);
      RAIncidents.render();
      RAUnits.render();
      RADispatch.render();
      RACommand.render();
      RARadar.render();
      RAAnalytics.render();
    });
  }

  async function init() {
    // Chrome wiring first (buttons, keyboard, clock, panel)
    RAUI.initChrome();
    RAUI.setMuteUi(RAAudio.getSettings().muted);
    RADashboard.wireOnce();
    RAIncidents.wire();
    RAUnits.wire();
    RARoutePlanner.wire();
    RADispatch.wire();
    RACommand.wire();
    RARadar.wire();
    RAAnalytics.wire();
    RASettings.wire();
    wireReSync();

    // Bridge probe
    const nativePresent = RABridge.isNative();
    let bridgeOk = false;
    if (nativePresent) {
      try { bridgeOk = await RABridge.probe(); } catch { bridgeOk = false; }
    }
    RAState.bridgeOk = bridgeOk;
    RAu.updateBridgeChrome();

    if (!nativePresent || !bridgeOk) {
      document.getElementById('bridge-down-overlay').hidden = nativePresent ? true : false;
      // If native is present but probe failed, keep overlay visible too
      if (nativePresent && !bridgeOk) document.getElementById('bridge-down-overlay').hidden = false;
    }

    document.getElementById('bridge-down-reload')?.addEventListener('click', async () => {
      const ok = await RABridge.probe();
      if (ok) { document.getElementById('bridge-down-overlay').hidden = true; await RAu.sync('retry'); }
      else RAUI.toast('error', 'STILL OFFLINE', 'The native bridge did not respond. Run via Visual Studio 2022 (F5).');
    });

    // Cinematic intro → reveal
    RAIntro.start(revealApp);

    // Auto re-sync loop (dashboard) — keeps map & rails honest
    RADashboard.startAutoSync();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
