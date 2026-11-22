/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — dispatch.js
   Module 4 · Dispatch Centre.

   The backend — never this file — chooses the team: assignTeamToReport()
   runs Dijkstra from every available team and picks the shortest reachable
   route. This screen pre-computes those same distances (via the bridge)
   so the operator sees the exact comparison BEFORE confirming, then runs
   the real assignment on confirm, draws the backend path, and animates a
   *simulated* vehicle along it.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RADispatch = (() => {
  const { $, $$ } = RAUI;
  let mapReady = false;
  let previewToken = 0;
  let activeDispatch = null;   // { reportId, teamId, path, arrived }
  let selectedId = null;

  async function ensureMap() {
    if (mapReady) return true;
    mapReady = await RAMap.init('dispatch', 'cesium-dispatch');
    if (mapReady) RAMap.refreshMarkers();
    return mapReady;
  }

  const SEV_ORDER = (a, b) => b.severity - a.severity || a.id - b.id;

  function pendingIncidents() {
    return (RAState.state?.reports || []).filter(r => r.status === 'Pending').sort(SEV_ORDER);
  }

  function fillEmergencySelect(preselectId) {
    const sel = $('#dispatch-select');
    const pending = pendingIncidents();
    const current = preselectId ?? selectedId ?? (pending[0]?.id ?? null);
    if (!pending.length) {
      sel.innerHTML = '<option value="">— no pending emergencies —</option>';
      selectedId = null;
      renderPreview(null);
      return;
    }
    sel.innerHTML = pending.map(r => `<option value="${r.id}" ${r.id === current ? 'selected' : ''}>${RAu.esc(r.rid)} · ${RAu.esc(r.type)} · ${RAu.esc(r.locationName)} · SEV ${r.severity}</option>`).join('');
    selectedId = parseInt(sel.value, 10);
  }

  async function renderPreview(reportId) {
    const host = $('#dispatch-team-preview');
    const confirmBtn = $('#btn-confirm-dispatch');
    const token = ++previewToken;
    if (!reportId) {
      host.innerHTML = '<div class="empty-hint">Select a pending emergency to preview how the backend ranks available teams.</div>';
      confirmBtn.disabled = true;
      setStep(1);
      return;
    }
    const state = RAState.state;
    const report = state.reports.find(r => r.id === reportId);
    const available = state.teams.filter(t => t.status === 'AVAILABLE');
    host.innerHTML = '<div class="empty-hint"><span class="spinner" style="border-color:rgba(23,224,255,.3);border-top-color:var(--cyan);display:inline-block;vertical-align:-2px;margin-right:8px"></span>Backend Dijkstra comparison in progress…</div>';
    confirmBtn.disabled = true;
    setStep(2);

    const results = await Promise.all(available.map(async t => {
      try {
        const res = await RABridge.shortestPath(t.location, report.location);
        return { team: t, ok: res.success, distance: res.success ? res.distance : null, path: res.success ? res.pathIndexes : null };
      } catch { return { team: t, ok: false, distance: null, path: null }; }
    }));
    if (token !== previewToken) return; // selection changed mid-flight

    results.sort((a, b) => (a.ok ? a.distance : Infinity) - (b.ok ? b.distance : Infinity));
    if (!results.length) {
      host.innerHTML = '<div class="empty-hint">No available teams — every unit is busy or offline. Complete an assignment or set a team available.</div>';
      confirmBtn.disabled = true;
      return;
    }
    const best = results.find(r => r.ok);
    host.innerHTML = results.map(r => `
      <div class="dteam ${best && r.team.id === best.team.id ? 'predicted' : ''} ${r.ok ? '' : 'unreachable'}">
        <b>T${r.team.id} · ${RAu.esc(r.team.name)}</b>
        <span style="color:var(--text-dim)">@ ${RAu.esc(r.team.locationName)}</span>
        <span class="dteam-dist">${r.ok ? r.distance + ' km' : 'UNREACHABLE'}</span>
        ${best && r.team.id === best.team.id ? '<span class="dteam-pick">BACKEND WILL PICK</span>' : ''}
      </div>`).join('');
    confirmBtn.disabled = !best;
    setStep(best ? 3 : 2);
  }

  function setStep(n) {
    $$('#dispatch-steps .dstep').forEach(li => {
      const step = parseInt(li.dataset.step, 10);
      li.classList.toggle('done', step < n);
      li.classList.toggle('active', step === n);
    });
  }

  async function confirmDispatch() {
    if (!selectedId) return;
    const btn = $('#btn-confirm-dispatch');
    btn.disabled = true; const original = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> DISPATCHING…';
    const report = RAState.state?.reports.find(r => r.id === selectedId);

    const res = await RABridge.assignTeam(selectedId).catch(e => ({ success: false, message: e.message, backendLog: '' }));
    $('#dispatch-log-wrap').hidden = false;
    $('#dispatch-log').textContent = res.backendLog || '(no backend log captured)';

    if (!res.success) {
      const box = $('#dispatch-result');
      box.hidden = false; box.className = 'dispatch-result fail';
      box.textContent = 'Dispatch failed — ' + (res.message || 'backend could not assign (no reachable team).');
      RAUI.toast('error', 'DISPATCH FAILED', res.message || 'Backend could not assign a team.');
      btn.innerHTML = original; btn.disabled = false;
      await RAu.sync('dispatch-fail');
      return;
    }

    const teamId = res.assignedTeam;
    const team = RAState.state?.teams.find(t => t.id === teamId);
    const teamLocIdx = team?.location ?? 0;
    // vehicle starts from the team's base node reported BEFORE assignment state moved on
    const path = await RABridge.shortestPath(teamLocIdx, report.location).then(r => r.pathIndexes).catch(() => null);

    const box = $('#dispatch-result');
    box.hidden = false; box.className = 'dispatch-result';
    box.innerHTML = `<strong>DISPATCHED — ${RAu.esc(report.rid)}</strong><br/>Team T${teamId}${team ? ' (' + RAu.esc(team.name) + ')' : ''} is en route to ${RAu.esc(report.locationName)}. Route computed by the backend Dijkstra.`;

    await RAu.sync('dispatch');
    RAAudio.dispatchConfirm();
    RAu.notify({ kind: 'dispatch', rid: report.rid, sev: report.severity, text: `${report.rid} dispatched — Team T${teamId} en route to ${report.locationName}.` });
    RAUI.toast('success', 'TEAM DISPATCHED', `T${teamId} → ${report.locationName}`);

    // Vehicle animation on the dispatch map
    const hud = $('#vehicle-hud');
    if (path && path.length >= 2) {
      await ensureMap();
      RAMap.drawRoute('dispatch', path);
      $('#vhud-team').textContent = `T${teamId}${team ? ' · ' + team.name.toUpperCase() : ''}`;
      $('#vhud-status').textContent = 'EN ROUTE';
      $('#vhud-dist').textContent = '—';
      $('#vhud-eta').textContent = '—';
      $('#btn-complete-mission').disabled = true;
      hud.hidden = false;
      activeDispatch = { reportId: report.id, teamId, path, arrived: false, distance: res.distance ?? path.length };
      RAMap.startVehicle('dispatch', path, {
        teamName: 'T' + teamId,
        onProgress: ({ remainingKm, fraction }) => {
          $('#vhud-dist').textContent = remainingKm.toFixed(2) + ' km';
          $('#vhud-eta').textContent = '~' + Math.max(1, Math.round((remainingKm / 40) * 60)) + ' min';
          $('#vhud-status').textContent = fraction >= 0.97 ? 'ARRIVING' : 'EN ROUTE';
        },
        onArrive: () => {
          $('#vhud-status').textContent = 'ON SCENE';
          $('#vhud-dist').textContent = '0.00 km';
          $('#vhud-eta').textContent = 'arrived';
          $('#btn-complete-mission').disabled = false;
          setStep(5);
          RAUI.toast('info', 'UNIT ON SCENE', `Team T${teamId} arrived (simulated movement). Complete the mission when clear.`);
          RAAudio.chime();
        }
      });
      setStep(4);
    } else {
      setStep(5);
      $('#btn-complete-mission').disabled = false;
      hud.hidden = false;
      $('#vhud-status').textContent = 'ON SCENE (route 0 km)';
    }
    fillEmergencySelect(null);
    btn.innerHTML = original;
  }

  async function completeMission() {
    if (!activeDispatch) return;
    const btn = $('#btn-complete-mission');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> COMPLETING…';
    const res = await RABridge.completeEmergency(activeDispatch.reportId).catch(e => ({ success: false, message: e.message }));
    $('#dispatch-log-wrap').hidden = false;
    $('#dispatch-log').textContent = (res.backendLog || '') + '\n\n' + ($('#dispatch-log').textContent || '');
    if (res.success) {
      RAAudio.resolved();
      RAu.notify({ kind: 'resolved', sev: 0, rid: RAu.rid(activeDispatch.reportId), text: `${RAu.rid(activeDispatch.reportId)} resolved — Team T${activeDispatch.teamId} back in service.` });
      RAUI.toast('success', 'MISSION COMPLETE', 'Incident completed; team released by the backend.');
      $('#vehicle-hud').hidden = true;
      RAMap.clearRoute('dispatch');
      activeDispatch = null;
      setStep(1);
      await RAu.sync('mission-complete');
      fillEmergencySelect(null);
    } else {
      RAUI.toast('error', 'COMPLETION FAILED', res.message || 'Backend rejected completion.');
      btn.disabled = false; btn.textContent = 'COMPLETE MISSION';
    }
    btn.innerHTML = 'COMPLETE MISSION';
  }

  function wire() {
    $('#dispatch-select').addEventListener('change', e => {
      selectedId = e.target.value ? parseInt(e.target.value, 10) : null;
      RAAudio.click();
      renderPreview(selectedId);
    });
    $('#btn-confirm-dispatch').addEventListener('click', () => { RAAudio.click(); confirmDispatch(); });
    $('#btn-complete-mission').addEventListener('click', completeMission);
    window.addEventListener('ra:dispatch-select', e => {
      fillEmergencySelect(e.detail.id);
      renderPreview(e.detail.id);
    });
    window.addEventListener('ra:screen', e => { if (e.detail.screen === 'dispatch') ensureMap().then(() => RAMap.resize('dispatch')); });
  }

  function render() {
    if (activeDispatch) return;   // mission in flight — do not reset the stepper/HUD
    fillEmergencySelect(selectedId);
    renderPreview(selectedId);
  }

  return { wire, render };
})();
window.RADispatch = RADispatch;
