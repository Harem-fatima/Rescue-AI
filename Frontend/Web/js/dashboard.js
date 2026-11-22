/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — dashboard.js
   Right-rail live rendering: priority heap, active incidents, teams,
   activity feed. Map toolbar buttons. Sync on boot & interval.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RADashboard = (() => {
  const { $ } = RAUI;

  function renderHeap(state) {
    const host = $('#rail-heap');
    if (!state.heap?.length) { host.innerHTML = '<div class="empty-hint">Heap empty — no pending emergencies.<br/>Register one to see the max-heap at work.</div>'; return; }
    host.innerHTML = state.heap.slice(0, 4).map(h => `
      <div class="heap-row ${h.root ? 'root' : ''}">
        <span class="heap-rid">${RAu.esc(h.rid)}</span>
        <span class="heap-meta">severity ${h.severity} · ${h.root ? 'ROOT — next to process' : 'queued'}</span>
        <span class="sev-pill sev-${h.severity}">${RAu.esc(RAu.sevLabel(h.severity).toUpperCase())}</span>
      </div>`).join('');
  }

  function renderIncidents(state) {
    const host = $('#rail-incidents');
    const active = state.reports.filter(r => r.status === 'Pending' || r.status === 'Assigned')
      .sort((a, b) => b.severity - a.severity || a.id - b.id);
    $('#rail-active-count').textContent = active.length;
    if (!active.length) {
      host.innerHTML = '<div class="empty-hint">No active incidents.<br/>The city is quiet — for now.</div>';
      return;
    }
    host.innerHTML = active.map(r => `
      <button class="incident-card sev-border-${r.severity} ${r.status === 'Assigned' ? 'assigned' : ''}" data-rid="${r.id}" aria-label="Open incident ${RAu.esc(r.rid)}">
        <span class="ic-main">
          <span class="ic-top"><span class="ic-rid">${RAu.esc(r.rid)}</span><span class="ic-type">${RAu.esc(r.type)}</span><span class="ic-status ${STATUS_CLASS[r.status]}">${r.status.toUpperCase()}</span></span>
          <span class="ic-loc">▸ ${RAu.esc(r.locationName)} · SEV ${r.severity} ${RAu.esc(r.severityLabel).toUpperCase()}</span>
        </span>
      </button>`).join('');
  }

  function renderTeams(state) {
    const host = $('#rail-teams');
    const avail = state.teams.filter(t => t.status === 'AVAILABLE').length;
    $('#rail-teams-summary').textContent = `${avail}/${state.teams.length} available`;
    host.innerHTML = state.teams.map(t => `
      <span class="team-chip" title="T${t.id} ${RAu.esc(t.name)} — ${RAu.esc(t.locationName)} · ${t.completedJobs} jobs completed">
        <b>T${t.id}</b> ${RAu.esc(t.name)} <span class="tstat tstat-${t.status}">${t.status}</span>
      </span>`).join('');
  }

  function renderActivity(state) {
    const host = $('#rail-activity');
    if (!state.activity?.length) { host.innerHTML = '<div class="empty-hint">No activity yet this session.</div>'; return; }
    host.innerHTML = state.activity.slice(-8).reverse().map(a => `
      <div class="activity-row"><time>${RAu.esc(a.time)}</time><span>${RAu.esc(a.text)}</span></div>`).join('');
  }

  function renderAll(state) {
    if (!state) return;
    renderHeap(state); renderIncidents(state); renderTeams(state); renderActivity(state);
    RAUI.updateTopbar(state);
    RAMap.refreshMarkers();
  }

  function wireOnce() {
    $('#rail-incidents').addEventListener('click', e => {
      const card = e.target.closest('[data-rid]');
      if (!card) return;
      RAState.ui.selectedIncidentId = parseInt(card.dataset.rid, 10);
      RAUI.go('incidents');
      window.dispatchEvent(new CustomEvent('ra:select-incident', { detail: { id: RAState.ui.selectedIncidentId } }));
    });
    $('#btn-dash-refresh').addEventListener('click', async () => { RAAudio.click(); await RAu.sync('dashboard'); RAUI.toast('info', 'SYNCED', 'State re-read from the C++ backend.'); });

    // Map toolbar
    $('#btn-reset-camera').addEventListener('click', () => { RAAudio.click(); RAMap.flyHomeDashboard(true); });
    $('#btn-fly-critical').addEventListener('click', () => { RAAudio.click(); if (!RAMap.flyToHighestSeverity()) RAUI.toast('info', 'ALL CLEAR', 'No active incidents to fly to.'); });
    $('#btn-scan-mode').addEventListener('click', () => {
      RAAudio.click();
      RAMap.toggleScan();
      RAUI.toast('info', RAMap.scanActive() ? 'CITY SCAN ENGAGED' : 'CITY SCAN OFF', RAMap.scanActive() ? 'Beam sweeping sectors; buildings illuminate as it passes.' : 'Scan beam deactivated.');
    });

    // Re-sync markers after any screen becomes visible is unnecessary; we sync on loop below.
  }

  let syncTimer = null;
  function startAutoSync() {
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(() => { if (!document.hidden) RAu.sync('auto'); }, 5000);
  }

  return { renderAll, wireOnce, startAutoSync };
})();
window.RADashboard = RADashboard;
