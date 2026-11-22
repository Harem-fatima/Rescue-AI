/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — incidents.js
   Module 2 · Incident Management.
   Register / view / edit / assign / complete / cancel — every mutation
   goes through the native bridge to the original C++ backend.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAIncidents = (() => {
  const { $, $$ } = RAUI;
  const F = RAState.ui.incidentFilters;

  const typeOptions = () => (RAState.state?.emergencyTypes || []).map(t => `<option value="${RAu.esc(t)}">${RAu.esc(t)}</option>`).join('');
  const locationOptions = (sel = -1) => LOCATIONS.map((l, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${i + 1}. ${RAu.esc(l.name)}</option>`).join('');

  /* ── filter chips ─────────────────────────────────────── */
  function buildFilters() {
    const types = ['ALL', ...(RAState.state?.emergencyTypes || [])];
    $('#incident-type-filters').innerHTML = types.map(t => `<button class="f-chip ${F.type === t ? 'active' : ''}" data-group="type" data-value="${RAu.esc(t)}">${t === 'ALL' ? 'ALL TYPES' : RAu.esc(t.toUpperCase())}</button>`).join('');
    $('#incident-sev-filters').innerHTML = ['ALL', 1, 2, 3, 4, 5].map(s => `<button class="f-chip ${String(F.severity) === String(s) ? 'active' : ''}" data-group="severity" data-value="${s}">${s === 'ALL' ? 'ALL SEV' : 'SEV ' + s}</button>`).join('');
    $('#incident-status-filters').innerHTML = ['ALL', 'Pending', 'Assigned', 'Completed', 'Cancelled'].map(s => `<button class="f-chip ${F.status === s ? 'active' : ''}" data-group="status" data-value="${s}">${s === 'ALL' ? 'ALL STATUS' : s.toUpperCase()}</button>`).join('');
  }

  function filteredIncidents() {
    const state = RAState.state; if (!state) return [];
    return state.reports.filter(r => {
      if (F.type !== 'ALL' && r.type !== F.type) return false;
      if (String(F.severity) !== 'ALL' && r.severity !== Number(F.severity)) return false;
      if (F.status !== 'ALL' && r.status !== F.status) return false;
      if (!RAUI.SEARCH_MATCH(`${r.rid} ${r.type} ${r.locationName} ${r.status} ${r.severityLabel}`)) return false;
      return true;
    }).sort((a, b) => {
      const order = { Pending: 0, Assigned: 1, Completed: 2, Cancelled: 3 };
      return (order[a.status] - order[b.status]) || b.severity - a.severity || a.id - b.id;
    });
  }

  /* ── list ─────────────────────────────────────────────── */
  function renderList() {
    const list = $('#incidents-list');
    const items = filteredIncidents();
    $('#incidents-count').textContent = `${items.length} report${items.length === 1 ? '' : 's'}`;
    if (!items.length) {
      list.innerHTML = `<div class="empty-hint" style="margin:20px 10px">No incidents match the current filters.${RAState.state?.reports.length ? '' : '<br/>Register the first emergency to begin tracking.'}</div>`;
    } else {
      list.innerHTML = items.map(r => `
        <button class="incident-row ${RAState.ui.selectedIncidentId === r.id ? 'selected' : ''}" data-id="${r.id}" aria-pressed="${RAState.ui.selectedIncidentId === r.id}">
          <span class="ir-sev" style="background:${RAu.sevColor(r.severity)};box-shadow:0 0 10px ${RAu.sevColor(r.severity)}"></span>
          <span class="ir-body">
            <span class="ir-line1"><span class="ir-rid">${RAu.esc(r.rid)}</span><span class="ir-type">${RAu.esc(r.type)}</span><span class="ic-status ${STATUS_CLASS[r.status]}">${r.status.toUpperCase()}</span></span>
            <span class="ir-line2"><span>▸ ${RAu.esc(r.locationName)}</span><span>SEV ${r.severity} · ${RAu.esc(r.severityLabel).toUpperCase()}</span>${r.assignedTeam !== -1 ? `<span>→ T${r.assignedTeam}</span>` : ''}</span>
          </span>
        </button>`).join('');
    }
    renderDetail();
  }

  /* ── detail panel ─────────────────────────────────────── */
  function renderDetail() {
    const state = RAState.state; if (!state) return;
    const id = RAState.ui.selectedIncidentId;
    const r = state.reports.find(x => x.id === id);
    $('#incident-detail-empty').hidden = !!r;
    const body = $('#incident-detail-body');
    body.hidden = !r;
    if (!r) return;

    const team = r.assignedTeam !== -1 ? state.teams.find(t => t.id === r.assignedTeam) : null;
    const timeline = (state.activity || []).filter(a => a.text.includes(r.rid)).slice(-6).reverse();
    const canEdit = r.status === 'Pending';
    const canComplete = r.status === 'Assigned';

    body.innerHTML = `
      <div class="id-header">
        <div class="id-ridline">
          <span class="id-rid">${RAu.esc(r.rid)}</span>
          <span class="ic-status ${STATUS_CLASS[r.status]}" style="font-size:10px;padding:4px 10px">${r.status.toUpperCase()}</span>
          <span class="sev-pill sev-${r.severity}" style="margin-left:auto;font-size:10px">${RAu.esc(r.severityLabel).toUpperCase()}</span>
        </div>
      </div>
      <div class="id-grid">
        <div class="id-field"><label>EMERGENCY TYPE</label><div>${RAu.esc(r.type)}</div></div>
        <div class="id-field"><label>SEVERITY</label><div>${r.severity} — ${RAu.esc(r.severityLabel)}</div></div>
        <div class="id-field"><label>LOCATION (BACKEND NODE ${r.location + 1})</label><div>${RAu.esc(r.locationName)}</div></div>
        <div class="id-field"><label>ASSIGNED TEAM</label><div>${team ? `T${team.id} — ${RAu.esc(team.name)} (${RAu.esc(team.locationName)})` : '— unassigned'}</div></div>
      </div>
      <div class="id-actions">
        ${r.status === 'Pending' ? `<button class="btn btn-primary" data-act="dispatch">DISPATCH →</button>` : ''}
        ${canEdit ? `<button class="btn btn-ghost" data-act="edit">EDIT</button>` : ''}
        ${canComplete ? `<button class="btn btn-primary" data-act="complete">✓ COMPLETE INCIDENT</button>` : ''}
        ${canEdit ? `<button class="btn btn-danger" data-act="cancel">CANCEL INCIDENT</button>` : ''}
      </div>
      <div class="id-timeline">
        <h4>INCIDENT TIMELINE (SESSION LOG)</h4>
        ${timeline.length ? timeline.map(t => `<div class="timeline-item"><time>${RAu.esc(t.time)}</time><span>${RAu.esc(t.text)}</span></div>`).join('') : '<div class="timeline-item"><span style="color:var(--text-faint)">No backend events logged for this incident yet.</span></div>'}
      </div>`;
  }

  /* ── register / edit modal ───────────────────────────────── */
  function incidentFormHTML({ type = '', location = -1, severity = 3 }) {
    const state = RAState.state;
    const types = state?.emergencyTypes || [];
    return `
      <div class="form-grid">
        <div class="field form-full">
          <label for="f-type">EMERGENCY TYPE</label>
          <select id="f-type" class="select">${types.map((t, i) => `<option value="${i + 1}" ${t === type ? 'selected' : ''}>${i + 1}. ${RAu.esc(t)}</option>`).join('')}</select>
        </div>
        <div class="field form-full">
          <label for="f-location">LOCATION (BACKEND NODE)</label>
          <select id="f-location" class="select">${locationOptions(location)}</select>
        </div>
        <div class="field form-full">
          <label>SEVERITY</label>
          <div class="seg" id="f-severity">${[1, 2, 3, 4, 5].map(s => `<button type="button" class="sev-pick-${s} ${s === severity ? 'active' : ''}" data-sev="${s}">${s}<small style="display:block;font-size:7px;letter-spacing:.1em">${RAu.sevLabel(s).toUpperCase()}</small></button>`).join('')}</div>
        </div>
      </div>
      <p class="modal-note">Reports enter the backend FIFO queue and the severity max-heap with the next sequential ID (E-1001+). Severity ≥ 4 raises a critical alert.</p>`;
  }

  function readIncidentForm() {
    const type = parseInt($('#f-type').value, 10);
    const location = parseInt($('#f-location').value, 10) + 1; // backend 1-based
    const severity = parseInt($('#f-severity .active')?.dataset.sev || '3', 10);
    return { type, location, severity };
  }

  function wireSeveritySeg() {
    $$('#f-severity button').forEach(btn => btn.addEventListener('click', () => {
      $$('#f-severity button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      RAAudio.click();
    }));
  }

  function openRegister() {
    RAAudio.click();
    RAUI.openModal({
      title: 'Register Incident',
      bodyHTML: incidentFormHTML({ location: -1, severity: 3 }),
      footerHTML: `<button class="btn btn-ghost" data-action="close">CANCEL</button><button class="btn btn-danger" id="f-submit">REGISTER EMERGENCY</button>`
    });
    wireSeveritySeg();
    $('#f-submit').addEventListener('click', async () => {
      const { type, location, severity } = readIncidentForm();
      const btn = $('#f-submit'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> REGISTERING…';
      try {
        const res = await RABridge.addEmergency(type, location, severity);
        if (!res.success) throw new Error(res.message || 'Backend refused the report');
        RAUI.closeModal();
        await RAu.sync('register');
        const rep = res.report;
        RAState.ui.selectedIncidentId = rep.id;
        RAu.notify({ kind: 'emergency', sev: rep.severity, rid: rep.rid, text: `${rep.rid} — ${rep.type} at ${rep.locationName} (severity ${rep.severity}, ${rep.severityLabel}) registered via backend.` });
        RAUI.toast(rep.severity >= 4 ? 'critical' : 'success', rep.severity >= 4 ? 'CRITICAL EMERGENCY REGISTERED' : 'EMERGENCY REGISTERED', `${rep.rid} · ${rep.type} · ${rep.locationName}`);
        RAAudio.dispatchConfirm();
        renderList();
      } catch (err) {
        RAUI.toast('error', 'REGISTRATION FAILED', err.message || String(err));
        btn.disabled = false; btn.textContent = 'REGISTER EMERGENCY';
      }
    });
  }

  function openEdit(r) {
    RAAudio.click();
    RAUI.openModal({
      title: `Edit ${r.rid}`,
      bodyHTML: incidentFormHTML({ type: r.type, location: r.location, severity: r.severity }),
      footerHTML: `<button class="btn btn-ghost" data-action="close">CANCEL</button><button class="btn btn-primary" id="f-submit">SAVE CHANGES</button>`
    });
    wireSeveritySeg();
    $('#f-submit').addEventListener('click', async () => {
      const { type, location, severity } = readIncidentForm();
      const btn = $('#f-submit'); btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> SAVING…';
      try {
        const res = await RABridge.editIncident(r.id, type, location, severity);
        if (!res.success) throw new Error(res.message || 'Edit failed');
        RAUI.closeModal();
        await RAu.sync('edit');
        RAUI.toast('success', 'INCIDENT UPDATED', `${r.rid} updated. Note: FIFO position reset to rear of the pending queue.`);
        RAu.notify({ kind: 'update', rid: r.rid, text: `${r.rid} edited (type/location/severity).`, silent: true });
        renderList();
      } catch (err) {
        RAUI.toast('error', 'EDIT FAILED', err.message || String(err));
        btn.disabled = false; btn.textContent = 'SAVE CHANGES';
      }
    });
  }

  /* ── actions ───────────────────────────────────────────── */
  async function completeIncident(r) {
    RAUI.confirmModal({
      title: 'COMPLETE INCIDENT', danger: false, confirmLabel: 'MARK COMPLETED',
      message: `Mark ${r.rid} (${r.type} at ${r.locationName}) as COMPLETED? Team T${r.assignedTeam} will be released and its completed-job counter incremented — by the backend.`,
      onConfirm: async () => {
        const res = await RABridge.completeEmergency(r.id).catch(e => ({ success: false, message: e.message }));
        if (!res.success) { RAUI.toast('error', 'COMPLETION FAILED', res.message || 'Backend rejected the completion.'); return; }
        await RAu.sync('complete');
        RAAudio.resolved();
        RAu.notify({ kind: 'resolved', sev: 0, rid: r.rid, text: `${r.rid} resolved. Team T${r.assignedTeam} back in service at ${r.locationName}.` });
        RAUI.toast('success', 'INCIDENT RESOLVED', `${r.rid} marked COMPLETED by the backend.`);
        renderList();
      }
    });
  }

  async function cancelIncident(r) {
    RAUI.confirmModal({
      title: 'CANCEL INCIDENT', danger: true, confirmLabel: 'CANCEL INCIDENT',
      message: `Cancel ${r.rid}? It will be removed from the pending queue and marked Cancelled. Assigned incidents cannot be cancelled — complete them instead.`,
      onConfirm: async () => {
        const res = await RABridge.cancelIncident(r.id).catch(e => ({ success: false, message: e.message }));
        if (!res.success) { RAUI.toast('error', 'CANCEL FAILED', res.message || 'Backend rejected the cancellation.'); return; }
        await RAu.sync('cancel');
        RAu.notify({ kind: 'cancelled', rid: r.rid, text: `${r.rid} cancelled by operator.`, silent: true });
        RAUI.toast('info', 'INCIDENT CANCELLED', `${r.rid} removed from the pending queue.`);
        renderList();
      }
    });
  }

  function exportCsv() {
    const items = filteredIncidents();
    const header = 'ID,Type,Location,Severity,SeverityLabel,Status,AssignedTeam\n';
    const body = items.map(r => [r.rid, r.type, r.locationName, r.severity, r.severityLabel, r.status, r.assignedTeam === -1 ? '' : 'T' + r.assignedTeam].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const csv = header + body;
    const done = () => RAUI.toast('success', 'CSV COPIED', `${items.length} incident rows copied to the clipboard.`);
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(csv).then(done).catch(() => fallbackCopy(csv, done));
    else fallbackCopy(csv, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch {} ta.remove();
  }

  /* ── events ───────────────────────────────────────────── */
  function wire() {
    $('#incident-type-filters').addEventListener('click', filterClick);
    $('#incident-sev-filters').addEventListener('click', filterClick);
    $('#incident-status-filters').addEventListener('click', filterClick);
    $('#incidents-list').addEventListener('click', e => {
      const row = e.target.closest('.incident-row'); if (!row) return;
      RAState.ui.selectedIncidentId = parseInt(row.dataset.id, 10);
      RAAudio.click();
      renderList();
    });
    $('#incident-detail-body').addEventListener('click', e => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const r = RAState.state?.reports.find(x => x.id === RAState.ui.selectedIncidentId); if (!r) return;
      const act = btn.dataset.act;
      if (act === 'dispatch') { RAAudio.click(); RAUI.go('dispatch'); window.dispatchEvent(new CustomEvent('ra:dispatch-select', { detail: { id: r.id } })); }
      else if (act === 'edit') openEdit(r);
      else if (act === 'complete') completeIncident(r);
      else if (act === 'cancel') cancelIncident(r);
    });
    $('#btn-register-incident').addEventListener('click', openRegister);
    $('#btn-empty-register').addEventListener('click', openRegister);
    $('#btn-export-incidents').addEventListener('click', exportCsv);
    window.addEventListener('ra:select-incident', e => { RAState.ui.selectedIncidentId = e.detail.id; renderList(); });
    window.addEventListener('ra:search', renderList);
  }
  function filterClick(e) {
    const chip = e.target.closest('.f-chip'); if (!chip) return;
    F[chip.dataset.group] = chip.dataset.value;
    RAAudio.click();
    buildFilters(); renderList();
  }
  function render() { buildFilters(); renderList(); }

  return { wire, render, openRegister };
})();
window.RAIncidents = RAIncidents;
