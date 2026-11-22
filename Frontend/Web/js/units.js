/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — units.js
   Module 1 · Rescue Units.
   Roster rendered from the live backend. Add/edit/remove/offline are
   bridge operations on the backend's team array (remove refused while
   busy). Vehicle/member metadata does not exist in the backend —
   per-team local notes are offered, stored in this WebView2 profile
   only, and always labelled "local".
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAUnits = (() => {
  const { $, $$ } = RAUI;
  const FILTERS = ['ALL', 'AVAILABLE', 'BUSY', 'OFFLINE'];
  const NOTES_KEY = id => 'ra.localnotes.team.' + id;

  function buildFilters() {
    $('#unit-status-filters').innerHTML = FILTERS.map(f => `<button class="f-chip ${RAState.ui.unitFilter === f ? 'active' : ''}" data-value="${f}">${f}</button>`).join('');
  }

  function visibleTeams() {
    const state = RAState.state; if (!state) return [];
    return state.teams.filter(t => {
      if (RAState.ui.unitFilter !== 'ALL' && t.status !== RAState.ui.unitFilter) return false;
      return RAUI.SEARCH_MATCH(`T${t.id} ${t.name} ${t.locationName} ${t.status} ${t.currentEmergencyRid || ''}`);
    });
  }

  function renderUtilization(state) {
    const busy = state.teams.filter(t => t.status === 'BUSY').length;
    const total = state.teams.length || 1;
    const pct = Math.round((busy / total) * 100);
    $('#util-fill').style.width = pct + '%';
    $('#util-value').textContent = pct + '%';
  }

  function renderGrid() {
    const state = RAState.state; if (!state) return;
    buildFilters(); renderUtilization(state);
    const grid = $('#units-grid');
    const teams = visibleTeams();
    const searchNote = RAState.ui.query ? ` matching “${RAu.esc(RAState.ui.query)}”` : '';
    if (!teams.length) {
      grid.innerHTML = `<div class="empty-hint" style="grid-column:1/-1;padding:34px">No teams${searchNote}. Add a team with the button above — it is stored by the backend (max 20).</div>`;
      return;
    }
    grid.innerHTML = teams.map(t => {
      const localNote = localStorage.getItem(NOTES_KEY(t.id));
      return `
      <article class="unit-card status-${t.status}" data-id="${t.id}">
        <div class="unit-head">
          <div class="unit-badge">T${t.id}</div>
          <div><div class="unit-name">${RAu.esc(t.name)}</div><div class="unit-id">TEAM ${String(t.id).padStart(2, '0')} · C++ BACKEND</div></div>
          <span class="status-pill ${t.status}">${t.status}</span>
        </div>
        <div class="unit-rows">
          <div class="unit-row"><span>CURRENT LOCATION</span><b>${RAu.esc(t.locationName)}</b></div>
          <div class="unit-row"><span>ASSIGNMENT</span><b>${t.currentEmergencyRid ? RAu.esc(t.currentEmergencyRid) + ' (active)' : '— none'}</b></div>
          <div class="unit-row"><span>JOBS COMPLETED</span><b>${t.completedJobs}</b></div>
          <div class="unit-row"><span>VEHICLE / MEMBERS</span><b>not recorded by backend</b></div>
        </div>
        <div class="unit-actions">
          <button class="btn btn-ghost btn-sm" data-act="details">DETAILS</button>
          <button class="btn btn-ghost btn-sm" data-act="edit">EDIT</button>
          <button class="btn btn-ghost btn-sm" data-act="toggle-offline">${t.status === 'OFFLINE' ? 'SET AVAILABLE' : 'SET OFFLINE'}</button>
          <button class="btn btn-ghost btn-sm" data-act="remove" style="color:#FF9AA4;border-color:rgba(255,61,85,.35)">REMOVE</button>
        </div>
        ${localNote ? `<div class="unit-note-chip">LOCAL NOTE: ${RAu.esc(localNote.slice(0, 90))}${localNote.length > 90 ? '…' : ''}</div>` : ''}
      </article>`;
    }).join('');
  }

  /* ── add team ─────────────────────────────────────────── */
  function openAdd() {
    RAAudio.click();
    RAUI.openModal({
      title: 'Add Rescue Team',
      bodyHTML: `
        <div class="form-grid">
          <div class="field form-full"><label for="t-name">TEAM NAME (ONE WORD)</label><input id="t-name" class="select" maxlength="14" placeholder="e.g. Echo" autocomplete="off"/></div>
          <div class="field form-full"><label for="t-location">BASE LOCATION</label><select id="t-location" class="select">${LOCATIONS.map((l, i) => `<option value="${i + 1}">${i + 1}. ${RAu.esc(l.name)}</option>`).join('')}</select></div>
        </div>
        <p class="modal-note">The backend stores up to 20 teams. IDs are assigned sequentially and never reused. Names are stored as a single word (backend contract).</p>`,
      footerHTML: `<button class="btn btn-ghost" data-action="close">CANCEL</button><button class="btn btn-primary" id="t-submit">ADD TEAM</button>`
    });
    $('#t-name').focus();
    $('#t-submit').addEventListener('click', async () => {
      const name = $('#t-name').value;
      const location = parseInt($('#t-location').value, 10);
      const btn = $('#t-submit'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> ADDING…';
      const res = await RABridge.addTeam(name, location).catch(e => ({ success: false, message: e.message }));
      if (!res.success) { RAUI.toast('error', 'ADD TEAM FAILED', res.message || 'Unknown error'); btn.disabled = false; btn.textContent = 'ADD TEAM'; return; }
      RAUI.closeModal();
      await RAu.sync('add-team');
      RAu.notify({ kind: 'team', text: `Team T${res.team.id} (${res.team.name}) added at ${res.team.locationName}.`, silent: true });
      RAUI.toast('success', 'TEAM ADDED', `T${res.team.id} (${res.team.name}) stationed at ${res.team.locationName}.`);
      RAAudio.success();
      renderGrid();
    });
  }

  /* ── edit team ────────────────────────────────────────── */
  function openEdit(team) {
    RAAudio.click();
    RAUI.openModal({
      title: `Edit Team T${team.id}`,
      bodyHTML: `
        <div class="form-grid">
          <div class="field form-full"><label for="t-name">TEAM NAME</label><input id="t-name" class="select" maxlength="14" value="${RAu.esc(team.name)}" autocomplete="off"/></div>
          <div class="field form-full"><label for="t-location">BASE LOCATION</label><select id="t-location" class="select">${LOCATIONS.map((l, i) => `<option value="${i + 1}" ${i === team.location ? 'selected' : ''}>${i + 1}. ${RAu.esc(l.name)}</option>`).join('')}</select></div>
        </div>
        <p class="modal-note">Busy teams cannot be edited — release them with Complete Mission first. Offline is a session-only bridge flag; the backend sees the team as unavailable either way.</p>`,
      footerHTML: `<button class="btn btn-ghost" data-action="close">CANCEL</button><button class="btn btn-primary" id="t-submit">SAVE</button>`
    });
    $('#t-submit').addEventListener('click', async () => {
      const name = $('#t-name').value;
      const location = parseInt($('#t-location').value, 10);
      const btn = $('#t-submit'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> SAVING…';
      const res = await RABridge.updateTeam(team.id, name, location).catch(e => ({ success: false, message: e.message }));
      if (!res.success) { RAUI.toast('error', 'EDIT FAILED', res.message || 'Unknown error'); btn.disabled = false; btn.textContent = 'SAVE'; return; }
      RAUI.closeModal();
      await RAu.sync('edit-team');
      RAUI.toast('success', 'TEAM UPDATED', `T${team.id} updated.`);
      renderGrid();
    });
  }

  /* ── details modal (with clearly-labelled local notes) ─── */
  function openDetails(team) {
    RAAudio.click();
    const note = localStorage.getItem(NOTES_KEY(team.id)) || '';
    RAUI.openModal({
      title: `Team T${team.id} — ${team.name}`,
      bodyHTML: `
        <div class="id-grid" style="padding:0">
          <div class="id-field"><label>STATUS</label><div>${team.status}</div></div>
          <div class="id-field"><label>BASE / CURRENT LOCATION</label><div>${RAu.esc(team.locationName)}</div></div>
          <div class="id-field"><label>COMPLETED JOBS</label><div>${team.completedJobs}</div></div>
          <div class="id-field"><label>CURRENT ASSIGNMENT</label><div>${team.currentEmergencyRid ? RAu.esc(team.currentEmergencyRid) : '— none'}</div></div>
        </div>
        <div class="field" style="margin-top:12px">
          <label for="t-local-note">LOCAL NOTE — VEHICLE &amp; MEMBERS <em style="color:var(--text-faint);font-style:normal">(stored in this profile only — NOT the backend, NOT synced)</em></label>
          <textarea id="t-local-note" class="textarea" placeholder="e.g. Toyota HiAce ambulance · 4 personnel · defibrillator + extraction kit">${RAu.esc(note)}</textarea>
        </div>`,
      footerHTML: `<button class="btn btn-ghost" data-action="close">CLOSE</button><button class="btn btn-primary" id="t-note-save">SAVE LOCAL NOTE</button>`
    });
    $('#t-note-save').addEventListener('click', () => {
      const v = $('#t-local-note').value.trim();
      if (v) localStorage.setItem(NOTES_KEY(team.id), v); else localStorage.removeItem(NOTES_KEY(team.id));
      RAAudio.success();
      RAUI.toast('success', 'LOCAL NOTE SAVED', 'Stored in this WebView2 profile only — the C++ backend is untouched.');
      RAUI.closeModal();
      renderGrid();
    });
  }

  /* ── remove / offline ──────────────────────────────────── */
  function removeTeam(team) {
    RAUI.confirmModal({
      title: 'REMOVE TEAM', danger: true, confirmLabel: 'REMOVE TEAM',
      message: `Remove T${team.id} (${team.name}) from the roster? This edits the backend's in-memory team array for this session. Teams on an active assignment cannot be removed.`,
      onConfirm: async () => {
        const res = await RABridge.removeTeam(team.id).catch(e => ({ success: false, message: e.message }));
        if (!res.success) { RAUI.toast('error', 'REMOVE FAILED', res.message || 'Unknown error'); return; }
        await RAu.sync('remove-team');
        RAu.notify({ kind: 'team', text: `Team T${team.id} (${team.name}) removed from roster.`, silent: true });
        RAUI.toast('info', 'TEAM REMOVED', `T${team.id} (${team.name}) removed.`);
        renderGrid();
      }
    });
  }
  async function toggleOffline(team) {
    const makeOffline = team.status !== 'OFFLINE';
    if (makeOffline) {
      const res = await RABridge.setTeamOffline(team.id, true).catch(e => ({ success: false, message: e.message }));
      if (!res.success) { RAUI.toast('error', 'CANNOT SET OFFLINE', res.message || 'Unknown error'); return; }
      RAUI.toast('info', 'TEAM OFFLINE', `T${team.id} will not receive auto-dispatch until set available.`);
    } else {
      const res = await RABridge.setTeamOffline(team.id, false).catch(e => ({ success: false, message: e.message }));
      if (!res.success) { RAUI.toast('error', 'CANNOT SET AVAILABLE', res.message || 'Unknown error'); return; }
      RAUI.toast('success', 'TEAM AVAILABLE', `T${team.id} returned to the dispatch pool.`);
    }
    await RAu.sync('offline-team');
    renderGrid();
  }
  async function processHighest() {
    const btn = $('#btn-process-highest');
    btn.disabled = true; const original = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> PROCESSING…';
    const res = await RABridge.processHighest().catch(e => ({ success: false, message: e.message, backendLog: '' }));
    await RAu.sync('process-highest');
    btn.disabled = false; btn.innerHTML = original;
    if (res.success) {
      RAAudio.dispatchConfirm();
      RAu.notify({ kind: 'dispatch', rid: RAu.rid(res.reportId), sev: 4, text: `Highest-priority incident ${RAu.rid(res.reportId)} dispatched by the backend (heap root).` });
      RAUI.toast('success', 'HIGHEST PRIORITY DISPATCHED', `${RAu.rid(res.reportId)} assigned by the backend.`);
    } else {
      RAUI.toast('error', 'NOT DISPATCHED', res.message || 'No pending emergency or no reachable team.');
    }
  }

  /* ── events ───────────────────────────────────────────── */
  function wire() {
    $('#unit-status-filters').addEventListener('click', e => {
      const chip = e.target.closest('.f-chip'); if (!chip) return;
      RAState.ui.unitFilter = chip.dataset.value; RAAudio.click(); renderGrid();
    });
    $('#units-grid').addEventListener('click', e => {
      const card = e.target.closest('.unit-card'); if (!card) return;
      const team = RAState.state?.teams.find(t => t.id === parseInt(card.dataset.id, 10)); if (!team) return;
      const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'details') openDetails(team);
      else if (act === 'edit') openEdit(team);
      else if (act === 'remove') removeTeam(team);
      else if (act === 'toggle-offline') toggleOffline(team);
    });
    $('#btn-add-team').addEventListener('click', openAdd);
    $('#btn-process-highest').addEventListener('click', processHighest);
    window.addEventListener('ra:search', renderGrid);
  }
  function render() { renderGrid(); }

  return { wire, render };
})();
window.RAUnits = RAUnits;
