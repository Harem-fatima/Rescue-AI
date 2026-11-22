/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — routeplanner.js
   Module 3 · Shortest Path.
   All routing performed by the backend's dijkstra(); BFS/DFS traversals
   by the backend's own traversal functions. Output is shown verbatim.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RARoutePlanner = (() => {
  const { $ } = RAUI;
  let lastPath = null;

  function fillSelects() {
    const opts = LOCATIONS.map((l, i) => `<option value="${i}">${i + 1}. ${RAu.esc(l.name)}</option>`).join('');
    $('#route-from').innerHTML = opts;
    $('#route-to').innerHTML = opts;
    $('#route-from').value = '0';
    $('#route-to').value = '7';
    $('#traversal-start').innerHTML = opts;
  }

  async function calculate() {
    const btn = $('#btn-calc-route');
    const src = parseInt($('#route-from').value, 10);
    const dest = parseInt($('#route-to').value, 10);
    if (src === dest) { RAUI.toast('info', 'SAME NODE', 'Origin and destination are identical — distance 0 km.'); return; }
    btn.disabled = true; const original = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> DIJKSTRA RUNNING…';
    try {
      const res = await RABridge.shortestPath(src, dest);
      if (!res.success) throw new Error(res.message || 'No route');
      lastPath = res.pathIndexes;

      $('#route-distance').textContent = res.distance + ' km';
      $('#route-path').innerHTML = res.pathIndexes.map((i, idx) =>
        `${idx ? '<span class="path-arrow">→</span>' : ''}<span class="path-node">${RAu.esc(LOCATIONS[i].name)}</span>`).join('');
      // honest ETA: backend has no speed model — fixed, disclosed assumption
      const minutes = Math.round((res.distance / 40) * 60);
      $('#route-time').textContent = `~${minutes} min @ 40 km/h assumed`;
      $('#route-result').hidden = false;

      await ensureMap();
      RAMap.drawRoute('route', res.pathIndexes);
      RAMap.flyToPath('route', res.pathIndexes);
      RAAudio.success();
    } catch (err) {
      lastPath = null;
      $('#route-result').hidden = true;
      RAUI.toast('error', 'NO ROUTE', err.message || 'The backend could not reach the destination.');
    } finally {
      btn.disabled = false; btn.innerHTML = original;
    }
  }

  async function runTraversal(which) {
    const start = parseInt($('#traversal-start').value, 10);
    const out = $('#traversal-output');
    out.textContent = which === 0 ? 'Running BFS…' : 'Running DFS…';
    try {
      const res = await RABridge.traversal(which, start);
      if (!res.success) throw new Error(res.message || 'Traversal failed');
      out.textContent = (res.raw || res.order || '').trim();
      RAAudio.click();
    } catch (err) {
      out.textContent = 'Traversal failed: ' + (err.message || err);
    }
  }

  let mapReady = false;
  async function ensureMap() {
    if (mapReady) return true;
    mapReady = await RAMap.init('route', 'cesium-route');
    if (mapReady) {
      // refreshMarkers plots teams/incidents on this viewer too
      RAMap.refreshMarkers();
    } else {
      RAUI.toast('error', 'MAP UNAVAILABLE', 'Cesium failed to initialise the route viewer.');
    }
    return mapReady;
  }

  function wire() {
    fillSelects();
    $('#btn-calc-route').addEventListener('click', () => { RAAudio.click(); calculate(); });
    $('#btn-route-swap').addEventListener('click', () => {
      const f = $('#route-from'), t = $('#route-to');
      const tmp = f.value; f.value = t.value; t.value = tmp;
      RAAudio.click();
    });
    $('#btn-route-clear').addEventListener('click', () => { RAAudio.click(); RAMap.clearRoute('route'); lastPath = null; $('#route-result').hidden = true; });
    $('#btn-route-fly').addEventListener('click', () => { if (lastPath) { RAAudio.click(); RAMap.flyToPath('route', lastPath); } });
    $('#btn-run-bfs').addEventListener('click', () => runTraversal(0));
    $('#btn-run-dfs').addEventListener('click', () => runTraversal(1));
    // Lazily create the route Cesium viewer the first time the screen is shown
    window.addEventListener('ra:screen', e => { if (e.detail.screen === 'route') ensureMap().then(() => RAMap.resize('route')); });
  }

  return { wire };
})();
window.RARoutePlanner = RARoutePlanner;
