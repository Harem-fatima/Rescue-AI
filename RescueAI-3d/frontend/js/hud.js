// HTML for the floating command-centre widgets. Pure functions of `app` state; actions are wired in main.js via data-act.
import { ICON } from './icons.js';
import { SEV_COLORS, SEV_LABELS, VEHICLE_LABEL } from './config.js';
import { CAM_MODES } from './camera.js';
import { esc, hhmmss, dur, typeOf, cleanDesc, simBadge, sevPips } from './ui.js';

const teamName = (app, id) => { const t = app.s.teams.find(t => t.id === id); return t ? t.name : '—'; };

// Active = pending (in C++ heap order) followed by assigned (highest severity first)
export function activeReports(app) {
  const byId = new Map(app.s.reports.map(r => [r.id, r]));
  const pend = app.s.priorityOrder.map(id => byId.get(id)).filter(r => r && r.status === 'Pending');
  const seen = new Set(pend.map(r => r.id));
  const rest = app.s.reports.filter(r => r.status === 'Pending' && !seen.has(r.id));
  const asg = app.s.reports.filter(r => r.status === 'Assigned').sort((a, b) => b.severity - a.severity || a.id - b.id);
  return [...pend, ...rest, ...asg];
}

export function topStatus(app) {
  if (!app.s) return { cls: 'calm', text: 'Starting…' };
  const st = app.s.stats, act = st.pending + st.active, crit = app.s.reports.filter(r => r.status !== 'Completed' && r.severity >= 4).length;
  if (!act) return { cls: 'calm', text: 'All clear · no active emergencies' };
  const parts = [`${act} active`]; if (st.pending) parts.push(`${st.pending} awaiting dispatch`); if (st.active) parts.push(`${st.active} responding`);
  return { cls: crit ? 'alert' : 'warn', text: parts.join(' · ') + (crit ? ` · ${crit} critical` : '') };
}

function emergRow(app, r) {
  const t = typeOf(r), c = SEV_COLORS[r.severity - 1], sel = app.sel && app.sel.kind === 'incident' && app.sel.id === r.id;
  const phase = r.status === 'Assigned' ? (app.unitPhaseLabel(r) || 'Assigned') : 'Awaiting dispatch';
  return `<div class="er ${sel ? 'sel' : ''}" style="--c:${c}" data-act="select-incident" data-id="${r.id}">
    <div class="rk num" title="Rank in the C++ max-heap">${r.priorityRank >= 0 ? '#' + (r.priorityRank + 1) : ''}</div>
    <div class="er-main"><div class="t1"><span class="mono">${esc(r.label)}</span> ${esc(t.name)}${simBadge(r)}</div><div class="t2">${esc(r.locationName)}</div></div>
    <div class="r">${sevPips(r.severity)}<div class="st ${r.status}">${esc(phase)}</div></div></div>`;
}

export function emergWidget(app) {
  const act = activeReports(app), pips = act.slice(0, 10).map(r => `<i style="--c:${SEV_COLORS[r.severity - 1]}"></i>`).join('');
  return `<div class="glass w-card">
    <div class="w-head" data-act="toggle-widget" data-w="emerg"><span class="live-dot ${act.length ? 'on' : ''}"></span>
      <span class="w-count num">${act.length}</span><span class="w-label">Active emergencies</span><span class="pips-mini">${pips}</span>
      <button class="icon-btn sm" data-act="open-register" title="Register an emergency" aria-label="Register an emergency">${ICON.plus}</button></div>
    <div class="w-body"><div class="inner">
      ${act.length ? `<div class="rows">${act.map(r => emergRow(app, r)).join('')}</div>` : '<div class="w-empty">No active emergencies.<br><span>New reports appear here and on the map instantly.</span></div>'}
      <button class="w-foot" data-act="open-drawer" data-k="emergencies">Queue, heap and statistics ${ICON.chevron}</button>
    </div></div></div>`;
}

function missionCard(app, t) {
  const u = app.units.get(t.teamId), team = app.s.teams.find(x => x.id === t.teamId);
  return `<div class="ms" data-act="select-incident" data-id="${t.reportId}">
    <div class="ms-top"><span class="ms-ico">${ICON[u ? u.kind : 'rescue']}</span><b>${esc(team ? team.name : 'Unit')}</b><span class="arrow">→</span><span class="mono">E-${t.reportId}</span><span class="phase ${t.phase}" data-live="phase-${t.reportId}">${t.phase === 'enroute' ? 'En route' : 'On scene'}</span></div>
    <div class="progress"><i data-live="prog-${t.reportId}"></i></div>
    <div class="ms-bot"><span class="num" data-live="etas-${t.reportId}">…</span>
      <span class="ms-act"><button data-act="mission" data-id="${t.reportId}">${ICON.film} Mission view</button><button data-act="follow" data-id="${t.teamId}">${ICON.follow}</button></span></div></div>`;
}

export function unitsWidget(app) {
  const ts = app.s.teams, ready = ts.filter(t => t.available).length, trips = [...app.trips.values()];
  const dots = ts.map(t => `<i class="ud ${t.available ? 'ready' : 'busy'}" title="${esc(t.name)}"></i>`).join('');
  return `<div class="glass w-card">
    <div class="w-head" data-act="toggle-widget" data-w="units"><span class="w-ico">${ICON.siren}</span><span class="w-label">Rescue units</span>
      <span class="w-count num">${ready}<small>/${ts.length}</small></span><span class="w-sub">ready</span><span class="unit-dots">${dots}</span></div>
    ${trips.length ? `<div class="missions">${trips.map(t => missionCard(app, t)).join('')}</div>` : ''}
    <div class="w-body"><div class="inner"><div class="rows">${ts.map(t => {
      const u = app.units.get(t.id), sel = app.sel && app.sel.kind === 'unit' && app.sel.id === t.id;
      return `<div class="er unit ${sel ? 'sel' : ''}" data-act="select-unit" data-id="${t.id}">
        <div class="rk">${ICON[u ? u.kind : 'rescue']}</div><div class="er-main"><div class="t1">${esc(t.name)} <span class="dim">${esc(u ? VEHICLE_LABEL[u.kind] : '')}</span></div><div class="t2">${esc(app.unitStatusText(t))}</div></div>
        <div class="r"><span class="st ${t.available ? 'Completed' : 'Assigned'}">${t.available ? 'Ready' : 'Busy'}</span></div></div>`; }).join('')}</div>
      <button class="w-foot" data-act="open-drawer" data-k="teams">Manage teams ${ICON.chevron}</button></div></div></div>`;
}

export function camModesHtml(app, current) {
  const mk = (k, label, icon) => `<button class="${current === k ? 'on' : ''}" data-cam="${k}" title="${label}">${ICON[icon]}<span>${label}</span></button>`;
  return mk('free', 'Free', 'free') + Object.entries(CAM_MODES).map(([k, m]) => mk(k, m.label, m.icon)).join('');
}

// ---- inspector (selected incident or unit) ----
export function inspectorCard(app) {
  const s = app.sel; if (!s) return '';
  if (s.kind === 'incident') {
    const r = app.s.reports.find(x => x.id === s.id); if (!r) return '';
    const t = typeOf(r), trip = app.trips.get(r.id), c = SEV_COLORS[r.severity - 1], free = app.s.stats.teamsAvailable;
    const phase = app.unitPhaseLabel(r) || r.status;
    return `<div class="ins-top" style="--c:${c}"><div class="ins-ico" style="--tc:${t.color}">${ICON[t.icon]}</div>
      <div class="ins-id"><div class="mono big">${esc(r.label)}</div><div class="t2">${esc(t.name)}${simBadge(r)}</div></div>
      <button class="icon-btn sm" data-act="close-inspector" aria-label="Close">${ICON.close}</button></div>
    <div class="ins-chips"><span class="sev-chip" style="--c:${c}">${esc(SEV_LABELS[r.severity - 1])} ${sevPips(r.severity)}</span><span class="st-chip ${r.status}">${esc(phase)}</span></div>
    <div class="ins-loc">${ICON.pin}<span>${esc(r.locationName)}</span></div>
    <p class="ins-desc">${esc(cleanDesc(r) || 'No description recorded.')}</p>
    <dl class="kv"><dt>Priority</dt><dd>${r.priorityRank >= 0 ? '#' + (r.priorityRank + 1) + ' in the max-heap' : r.status === 'Pending' ? '—' : 'Dispatched'}</dd>
      <dt>Reported</dt><dd class="num">${hhmmss(r.reportedAt)}</dd>
      <dt>Unit</dt><dd>${r.assignedTeam > 0 ? esc(teamName(app, r.assignedTeam)) : (free ? free + ' available' : '<span class="warn-t">none available</span>')}</dd>
      ${trip ? `<dt>Progress</dt><dd><div class="progress"><i data-live="prog-${r.id}"></i></div><div class="num t2" data-live="eta-${r.id}">…</div></dd>` : ''}
      ${r.completedAt ? `<dt>Resolved</dt><dd class="num">${hhmmss(r.completedAt)} (${dur(r.completedAt - r.reportedAt)})</dd>` : ''}</dl>
    ${(() => { const ev = app.s.events.filter(e => e.reportId === r.id).slice(-5).reverse(); return ev.length ? `<div class="ins-hist"><b>History</b>${ev.map(e => `<span><time>${hhmmss(e.t)}</time>${esc(e.text)}</span>`).join('')}</div>` : ''; })()}
    <div class="ins-actions">
      ${r.status === 'Pending' ? `<button class="btn hot" data-act="dispatch" data-id="${r.id}" ${free ? '' : 'disabled'} title="C++ compares every free team with Dijkstra and sends the nearest">${ICON.play} Dispatch</button>` : ''}
      ${r.status !== 'Completed' ? `<button class="btn primary" data-act="mission" data-id="${r.id}">${ICON.film} Mission view</button>` : ''}
      <button class="btn" data-act="focus-incident" data-id="${r.id}">${ICON.target} Focus</button>
      ${r.status === 'Assigned' && r.assignedTeam > 0 ? `<button class="btn" data-act="resolve" data-id="${r.id}">${ICON.check} Resolve</button>` : ''}
    </div>`;
  }
  const t = app.s.teams.find(x => x.id === s.id); if (!t) return '';
  const u = app.units.get(t.id), trip = [...app.trips.values()].find(x => x.teamId === t.id), inc = app.s.reports.find(r => r.id === t.currentEmergency);
  return `<div class="ins-top"><div class="ins-ico">${ICON[u ? u.kind : 'rescue']}</div><div class="ins-id"><div class="big">${esc(t.name)}</div><div class="t2">${esc(u ? VEHICLE_LABEL[u.kind] : 'Unit')} · T${t.id}</div></div><button class="icon-btn sm" data-act="close-inspector" aria-label="Close">${ICON.close}</button></div>
    <div class="ins-chips"><span class="st-chip ${t.available ? 'Completed' : 'Assigned'}">${esc(app.unitStatusText(t))}</span></div>
    <dl class="kv"><dt>Vehicle</dt><dd>${esc(app.rosterOf(t.id).vehicle || (u ? VEHICLE_LABEL[u.kind] : '—'))}${app.rosterOf(t.id).plate ? ' · ' + esc(app.rosterOf(t.id).plate) : ''}</dd><dt>Crew</dt><dd>${app.rosterOf(t.id).members.length ? esc(app.rosterOf(t.id).members.join(', ')) : '<span class="muted">not recorded</span>'}</dd><dt>Base</dt><dd>${esc(t.locationName)}</dd><dt>Jobs done</dt><dd class="num">${t.completedJobs}</dd><dt>Assignment</dt><dd>${inc ? esc(inc.label) + ' · ' + esc(typeOf(inc).name) : 'None'}</dd>
      ${trip ? `<dt>Speed</dt><dd class="num" data-live="spd-${trip.reportId}">…</dd><dt>Route</dt><dd>${trip.path.map(i => esc(app.s.network.nodes[i].name)).join(' → ')}</dd><dt>Progress</dt><dd><div class="progress"><i data-live="prog-${trip.reportId}"></i></div><div class="num t2" data-live="eta-${trip.reportId}">…</div></dd>` : ''}</dl>
    <div class="ins-actions">${trip ? `<button class="btn primary" data-act="mission" data-id="${trip.reportId}">${ICON.film} Mission view</button>` : ''}<button class="btn" data-act="follow" data-id="${t.id}">${ICON.follow} Follow</button><button class="btn" data-act="focus-unit" data-id="${t.id}">${ICON.target} Focus</button></div>`;
}

// ---- mission view ----
export function missionInfo(app) {
  const m = app.mission; if (!m) return null;
  const r = app.s.reports.find(x => x.id === m.reportId); if (!r) return { gone: true };
  const trip = app.trips.get(r.id), t = typeOf(r);
  let state = 'pending', label = 'Awaiting dispatch';
  if (r.status === 'Completed') { state = 'done'; label = 'Resolved'; }
  else if (trip) { state = trip.phase; label = trip.phase === 'enroute' ? 'En route' : 'On scene'; }
  else if (r.status === 'Assigned') { state = 'assigned'; label = 'Assigned'; }
  return { r, trip, t, state, label, sig: r.id + state + app.s.stats.teamsAvailable };
}
export function missionTele(app, mi) {
  const { r, trip, state } = mi, free = app.s.stats.teamsAvailable;
  if (state === 'pending') return `<div class="m-msg"><b>No unit assigned yet.</b><span>${free ? 'The C++ backend will compare all ' + free + ' free units with Dijkstra and send the nearest.' : 'All units are busy. Dispatch becomes available when one is free.'}</span></div>
    <button class="btn hot" data-act="dispatch" data-id="${r.id}" ${free ? '' : 'disabled'}>${ICON.play} Dispatch now</button>`;
  if (state === 'done') return `<div class="m-msg"><b>Mission complete.</b><span>Resolved ${hhmmss(r.completedAt)} · ${dur(r.completedAt - r.reportedAt)} after the report.</span></div>`;
  const team = teamName(app, r.assignedTeam), u = app.units.get(r.assignedTeam);
  const cell = (k, v, live) => `<div class="tc"><span>${k}</span><b class="num" ${live ? `data-live="${live}"` : ''}>${v}</b></div>`;
  return `<div class="m-unit"><span class="ms-ico">${ICON[u ? u.kind : 'rescue']}</span><div><b>${esc(team)}</b><span>${esc(u ? VEHICLE_LABEL[u.kind] : '')}</span></div></div>
    ${cell('Speed', '0 km/h', 'spd-' + r.id)}${cell('Distance left', '…', 'left-' + r.id)}${cell(state === 'enroute' ? 'ETA' : 'On scene', '…', 'etam-' + r.id)}
    <div class="tc wide"><div class="progress"><i data-live="prog-${r.id}"></i></div></div>
    ${state === 'onscene' ? `<button class="btn primary" data-act="resolve" data-id="${r.id}">${ICON.check} Resolve</button>` : ''}`;
}
