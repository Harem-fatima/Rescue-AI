/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — command.js
   Module 6 · Command Centre — fullscreen live overview.
   Operators can click incident markers directly on the map.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RACommand = (() => {
  const { $ } = RAUI;
  let mapReady = false;
  let clickWired = false;

  async function ensureMap() {
    if (mapReady) return true;
    mapReady = await RAMap.init('command', 'cesium-command');
    if (mapReady) {
      RAMap.refreshMarkers();
      wireMapClicks();
    }
    return mapReady;
  }

  function wireMapClicks() {
    if (clickWired || !window.Cesium) return;
    clickWired = true;
    const viewer = RAMap.getViewer('command');
    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    handler.setInputAction(click => {
      const picked = RAMap.pickEntity('command', click.position.x, click.position.y);
      if (!picked) return;
      if (picked._raIncidentId) { openIncidentModal(picked._raIncidentId); return; }
      if (picked._raTeamId) {
        const t = RAState.state?.teams.find(x => x.id === picked._raTeamId);
        if (t) RAUI.toast('info', `TEAM T${t.id} — ${t.name}`, `${t.status} · at ${t.locationName} · ${t.completedJobs} jobs completed`);
        return;
      }
      // clicking a vertical beam/pillar maps to the nearest node label entity? ignore silently
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  function openIncidentModal(id) {
    const r = RAState.state?.reports.find(x => x.id === id); if (!r) return;
    const team = r.assignedTeam !== -1 ? RAState.state.teams.find(t => t.id === r.assignedTeam) : null;
    RAUI.openModal({
      title: `${r.rid} — ${r.type}`,
      bodyHTML: `
        <div class="id-grid" style="padding:0">
          <div class="id-field"><label>STATUS</label><div>${RAu.esc(r.status)}</div></div>
          <div class="id-field"><label>SEVERITY</label><div>${r.severity} — ${RAu.esc(r.severityLabel)}</div></div>
          <div class="id-field"><label>LOCATION</label><div>${RAu.esc(r.locationName)}</div></div>
          <div class="id-field"><label>TEAM</label><div>${team ? `T${team.id} (${RAu.esc(team.name)})` : '— unassigned'}</div></div>
        </div>`,
      footerHTML: `
        ${r.status === 'Pending' ? `<button class="btn btn-primary" id="cmd-dispatch-btn">DISPATCH →</button>` : ''}
        <button class="btn btn-ghost" data-action="close">CLOSE</button>`
    });
    const d = document.getElementById('cmd-dispatch-btn');
    if (d) d.addEventListener('click', () => { RAUI.closeModal(); RAUI.go('dispatch'); window.dispatchEvent(new CustomEvent('ra:dispatch-select', { detail: { id: r.id } })); });
  }

  function render() {
    const s = RAState.state; if (!s) return;
    const active = s.reports.filter(r => r.status === 'Pending' || r.status === 'Assigned').sort((a, b) => b.severity - a.severity || a.id - b.id);
    const criticals = active.filter(r => r.severity >= 4);

    $('#command-incident-count').textContent = active.length;
    $('#cmd-stat-active').textContent = active.length;
    $('#cmd-stat-critical').textContent = s.stats.criticalPending;
    $('#cmd-stat-avail').textContent = s.stats.teamsAvailable;
    $('#cmd-stat-busy').textContent = s.stats.teamsBusy;
    $('#cmd-stat-offline').textContent = s.stats.teamsOffline;
    $('#cmd-stat-jobs').textContent = s.stats.completedJobs;

    const strip = $('#command-alert-strip');
    if (criticals.length) {
      strip.textContent = `⚠ ${criticals.length} CRITICAL INCIDENT${criticals.length > 1 ? 'S' : ''} AWAITING DISPATCH — ${criticals[0].locationName.toUpperCase()}`;
      strip.classList.add('alert');
    } else {
      strip.textContent = active.length ? 'ALL SECTORS MONITORED — NO CRITICAL PENDING' : 'ALL SECTORS NOMINAL';
      strip.classList.remove('alert');
    }

    const listHost = $('#command-incidents');
    listHost.innerHTML = active.length ? active.map(r => `
      <button class="command-incident ${r.severity >= 4 ? 'crit' : ''}" data-id="${r.id}">
        <span class="ci-top"><span class="ci-rid">${RAu.esc(r.rid)}</span><span class="sev-pill sev-${r.severity}">SEV ${r.severity}</span></span>
        <span class="ci-type">${RAu.esc(r.type)}</span>
        <span class="ci-loc">▸ ${RAu.esc(r.locationName)} · ${r.status.toUpperCase()}</span>
      </button>`).join('') : '<div class="empty-hint">No active incidents. Faisalabad is quiet.</div>';

    const alertsHost = $('#command-alerts');
    alertsHost.innerHTML = criticals.length
      ? criticals.map(r => `<div class="command-alert"><span>⚠</span><span><strong>${RAu.esc(r.rid)}</strong> ${RAu.esc(r.type)} at ${RAu.esc(r.locationName)} — SEV ${r.severity}. Dispatch immediately.</span></div>`).join('')
      : '<div class="command-alert command-alert-ok"><span>✓</span><span>No critical pending incidents.</span></div>';

    const actHost = $('#command-activity');
    actHost.innerHTML = (s.activity || []).slice(-6).reverse().map(a => `<div class="activity-row"><time>${RAu.esc(a.time)}</time><span>${RAu.esc(a.text)}</span></div>`).join('') || '<div class="empty-hint">No activity.</div>';

    RAMap.refreshMarkers();
  }

  function wire() {
    $('#btn-exit-command').addEventListener('click', () => { RAAudio.click(); RAUI.go('dashboard'); });
    $('#command-incidents').addEventListener('click', e => {
      const btn = e.target.closest('.command-incident'); if (!btn) return;
      RAAudio.click();
      openIncidentModal(parseInt(btn.dataset.id, 10));
    });
    window.addEventListener('ra:screen', e => { if (e.detail.screen === 'command') { ensureMap().then(() => { RAMap.resize('command'); render(); }); } });
  }

  return { wire, render, ensureMap };
})();
window.RACommand = RACommand;
