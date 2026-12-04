// HTML renderers for the panels, inspector and modals. They only read `app` state; actions are wired in main.js via data-act.
import { ICON } from './icons.js';
import { TYPES, SEV_COLORS, SEV_LABELS, VEHICLE_LABEL, SIM_TAG } from './config.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const hhmmss = (ts) => ts ? new Date(ts * 1000).toLocaleTimeString([], { hour12: false }) : '—';
export const dur = (sec) => { sec = Math.max(0, Math.round(sec)); return sec < 60 ? sec + ' s' : Math.floor(sec / 60) + ' m ' + String(sec % 60).padStart(2, '0') + ' s'; };
export const typeOf = (r) => TYPES[r.typeIndex] || TYPES[6];
export const isSim = (r) => !!r && typeof r.description === 'string' && r.description.startsWith(SIM_TAG);
export const cleanDesc = (r) => (r && r.description ? (isSim(r) ? r.description.slice(SIM_TAG.length) : r.description) : '');
export const simBadge = (r) => isSim(r) ? '<span class="sim-badge" title="Created by a demo tool (scenario or live feed), not a real report">SIM</span>' : '';
export const sevPips = (n) => `<span class="pips" style="--c:${SEV_COLORS[n - 1]}">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
const pill = (r) => `<span class="pill s${r.severity}">${esc(r.severityLabel)}</span>`;
const sevBar = (n) => `<div class="sevbar">${[1, 2, 3, 4, 5].map(i => `<i style="${i <= n ? 'background:' + SEV_COLORS[n - 1] : ''}"></i>`).join('')}</div>`;
const teamName = (app, id) => { const t = app.s.teams.find(t => t.id === id); return t ? t.name : '—'; };

function head(eyebrow, title) { return `<div class="p-head"><div class="p-eyebrow">${eyebrow}</div><div class="p-title">${title}</div></div>`; }
function empty(h, p, btn = '') { return `<div class="empty"><h5>${h}</h5><div>${p}</div>${btn}</div>`; }

function incidentRow(app, r) {
  const t = typeOf(r), sel = app.sel && app.sel.kind === 'incident' && app.sel.id === r.id;
  const rank = r.priorityRank >= 0 ? `<div class="rank num" title="Rank in the C++ max-heap">${r.priorityRank + 1}</div>` : `<div class="ico t-${t.key}">${ICON[t.icon]}</div>`;
  return `<div class="item ${sel ? 'sel' : ''}" data-act="select-incident" data-id="${r.id}">
    ${rank}
    <div><div class="t1">${esc(r.label)} <span class="dim" style="font-weight:400">${esc(t.name)}</span>${simBadge(r)}</div><div class="t2">${esc(r.locationName)}${r.assignedTeam > 0 ? ' · ' + esc(teamName(app, r.assignedTeam)) : ''}</div></div>
    <div class="r">${pill(r)}<div class="st ${r.status}" style="margin-top:4px">${app.unitPhaseLabel(r) || r.status}</div></div></div>`;
}

export function overview(app) {
  const st = app.s.stats, rs = app.s.reports;
  const assigned = rs.filter(r => r.assignedAt > 0), done = rs.filter(r => r.completedAt > 0);
  const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const aDisp = avg(assigned.map(r => r.assignedAt - r.reportedAt)), aRes = avg(done.map(r => r.completedAt - r.reportedAt));
  const sevCount = [1, 2, 3, 4, 5].map(s => rs.filter(r => r.severity === s).length), maxS = Math.max(1, ...sevCount);
  const typeCount = TYPES.map((t, i) => rs.filter(r => r.typeIndex === i).length), maxT = Math.max(1, ...typeCount);
  const run = app.scenarioRun;
  return head('Analytics', 'Operations, <em>live</em>') + `
  <div class="kpis">
    <div class="kpi"><b class="num">${st.total}</b><span>Total reports</span></div>
    <div class="kpi ${st.pending ? 'warn' : ''}"><b class="num">${st.pending + st.active}</b><span>Active incidents</span></div>
    <div class="kpi ok"><b class="num">${st.teamsAvailable}<small class="muted" style="font-size:22px">/${st.teams}</small></b><span>Teams available</span></div>
    <div class="kpi ${st.teamsBusy ? 'hot' : ''}"><b class="num">${st.teamsBusy}</b><span>Units dispatched</span></div>
  </div>
  <div class="p-sec"><h4>Response statistics</h4>
    <table class="mini"><tr><th>Measure</th><th>Value</th></tr>
    <tr><td>Avg. time to dispatch</td><td class="num">${aDisp == null ? '—' : dur(aDisp)}</td></tr>
    <tr><td>Avg. time to resolve</td><td class="num">${aRes == null ? '—' : dur(aRes)}</td></tr>
    <tr><td>Resolved / pending / on route</td><td class="num">${st.completed} / ${st.pending} / ${st.active}</td></tr>
    <tr><td>Resolution rate</td><td class="num">${st.total ? Math.round(st.completed / st.total * 100) + '%' : '—'}</td></tr>
    <tr><td>Fleet utilisation right now</td><td class="num">${st.teams ? Math.round(st.teamsBusy / st.teams * 100) + '%' : '—'} (${st.teamsBusy} of ${st.teams} busy)</td></tr></table></div>
  <div class="p-sec"><h4>Team utilisation (jobs completed)</h4><div class="bars">${app.s.teams.map(t => `<div class="row"><span>${esc(t.name)}</span><div class="track"><div class="fill" style="width:${t.completedJobs / Math.max(1, ...app.s.teams.map(x => x.completedJobs)) * 100}%;background:${t.available ? 'var(--accent)' : 'var(--amber)'}"></div></div><span class="num">${t.completedJobs}</span></div>`).join('')}</div><p class="note">Blue = available now, amber = on a job. Response times use the report, assignment and completion times recorded by the backend.</p></div>
  <div class="p-sec"><h4>By severity</h4><div class="bars">${sevCount.map((c, i) => `<div class="row"><span>${SEV_LABELS[i]}</span><div class="track"><div class="fill" style="width:${c / maxS * 100}%;background:${SEV_COLORS[i]}"></div></div><span class="num">${c}</span></div>`).join('')}</div></div>
  <div class="p-sec"><h4>By type</h4><div class="bars">${TYPES.map((t, i) => `<div class="row"><span>${esc(t.name)}</span><div class="track"><div class="fill" style="width:${typeCount[i] / maxT * 100}%;background:${t.color}"></div></div><span class="num">${typeCount[i]}</span></div>`).join('')}</div></div>`;
}

export function sim(app) {
  const run = app.scenarioRun;
  return head('Demonstration tools', 'Simulation <em>controls</em>') + `
  <div class="p-sec" style="border-top:0;padding-top:0"><div class="sim-note"><b>What is real and what is simulated</b>
    <ul><li><b>Real:</b> every report, queue and heap entry, Dijkstra route, team assignment and status comes from the C++ backend.</li>
    <li><b>Demo tools (this tab):</b> scenarios and the live feed invent incidents and send them to the real backend. They are tagged <span class="sim-badge">SIM</span>.</li>
    <li><b>Visual only:</b> vehicles drive faster than real life (real-world ETA is shown separately), on-scene work time, and the decorative ambient traffic.</li></ul></div></div>
  <div class="p-sec"><h4>Scenario</h4>
    <div class="field"><label for="scn">Scenario</label><select id="scn">${app.scenarios.map(s => `<option value="${s.id}" ${app.scnId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
    <p class="note" style="margin:-4px 0 12px">${esc((app.scenarios.find(s => s.id === app.scnId) || app.scenarios[0]).summary)}</p>
    <div class="btn-row"><button class="btn primary" data-act="run-scenario">${ICON.play} ${run ? 'Running…' : 'Run scenario'}</button><button class="btn" data-act="open-register">${ICON.plus} Register a real report</button><button class="btn danger" data-act="reset">${ICON.reset} Reset</button></div></div>
  <div class="p-sec"><h4>Automation</h4>
    <label class="toggle"><span>Live incident feed<small>New random (SIM) incidents appear over time</small></span><span class="sw"><input type="checkbox" data-opt="live" ${app.opts.live ? 'checked' : ''}><i></i></span></label>
    <label class="toggle"><span>Autopilot dispatch<small>Calls the C++ heap and dispatches the top priority</small></span><span class="sw"><input type="checkbox" data-opt="autopilot" ${app.opts.autopilot ? 'checked' : ''}><i></i></span></label>
    <label class="toggle"><span>Auto-resolve on arrival<small>Completes the incident after the simulated on-scene work</small></span><span class="sw"><input type="checkbox" data-opt="autoResolve" ${app.opts.autoResolve ? 'checked' : ''}><i></i></span></label></div>`;
}

export function emergencies(app) {
  const f = app.filters, q = f.q.trim().toLowerCase();
  let rs = app.s.reports.slice();
  const byId = new Map(rs.map(r => [r.id, r]));
  if (f.tab === 'priority') rs = app.s.priorityOrder.map(id => byId.get(id)).filter(Boolean);
  else if (f.tab === 'arrival') rs = app.s.queue.map(id => byId.get(id)).filter(Boolean);
  else rs = rs.sort((a, b) => b.id - a.id);
  if (f.type != null) rs = rs.filter(r => r.typeIndex === f.type);
  if (f.sev != null) rs = rs.filter(r => r.severity === f.sev);
  if (f.tab === 'all' && f.status !== 'all') rs = rs.filter(r => r.status === f.status);
  if (q) rs = rs.filter(r => (r.label + ' ' + r.id + ' ' + r.type + ' ' + r.locationName + ' ' + r.description).toLowerCase().includes(q));
  const heapChips = app.s.heap.map((id, i) => `<span class="${i === 0 ? 'root' : ''}">${i === 0 ? 'ROOT ' : ''}E-${id}</span>`).join('');
  const qChips = app.s.queue.map((id, i) => `<span class="${i === 0 ? 'root' : ''}">${i === 0 ? 'FRONT ' : ''}E-${id}</span>`).join('');
  const top = app.s.priorityOrder[0];
  return head('Emergency management', 'Incident <em>queue</em>') + `
  <div class="p-sec" style="border-top:0;padding-top:0"><div class="btn-row">
    <button class="btn primary" data-act="open-register">${ICON.plus} Register emergency</button>
    <button class="btn" data-act="dispatch-next" ${top ? '' : 'disabled'}>${ICON.play} Dispatch top priority${top ? ' (E-' + top + ')' : ''}</button></div></div>
  <div class="tabs">${[['priority', 'Priority (max-heap)'], ['arrival', 'Arrival (queue)'], ['all', 'All reports']].map(([k, l]) => `<button class="${f.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>
  <div style="padding:0 22px 12px;display:grid;grid-template-columns:1fr auto;gap:8px">
    <input class="inp" id="em-q" placeholder="Filter by ID, type, place" value="${esc(f.q)}">
    ${f.tab === 'all' ? `<select class="inp" id="em-status" style="width:auto"><option value="all">Any status</option>${['Pending', 'Assigned', 'Completed'].map(s => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>` : ''}</div>
  <div style="padding:0 22px 12px" class="chips"><span class="chip ${f.sev == null ? 'on' : ''}" data-act="filter-sev" data-i="">Any severity</span>${SEV_LABELS.map((l, i) => `<span class="chip ${f.sev === i + 1 ? 'on' : ''}" data-act="filter-sev" data-i="${i + 1}" style="${f.sev === i + 1 ? 'border-color:' + SEV_COLORS[i] : ''}">${l}</span>`).join('')}</div>
  <div style="padding:0 22px 12px" class="chips"><span class="chip ${f.type == null ? 'on' : ''}" data-act="filter-type" data-i="">All types</span>${TYPES.map((t, i) => `<span class="chip ${f.type === i ? 'on' : ''}" data-act="filter-type" data-i="${i}">${esc(t.name)}</span>`).join('')}</div>
  <div class="list">${rs.length ? rs.map(r => incidentRow(app, r)).join('') : empty('Nothing here', f.tab === 'all' && !app.s.reports.length ? 'No emergencies have been registered yet.' : 'No incidents match this view.', app.s.reports.length ? '' : `<button class="btn primary" data-act="open-register">Register the first one</button>`)}</div>
  <div class="p-sec"><h4>Backend data structures (live)</h4>
    <p class="note"><b>Linked-list queue</b> keeps arrival order (FIFO):</p><div class="mono-chips">${qChips || '<span>empty</span>'}</div>
    <p class="note" style="margin-top:12px"><b>Max-heap</b> array, highest severity at the root (ties: older report first):</p><div class="mono-chips">${heapChips || '<span>empty</span>'}</div></div>`;
}

export function teams(app) {
  const ts = app.s.teams, free = ts.filter(t => t.available).length;
  return head('Rescue units', 'Teams & <em>crews</em>') + `
  <div class="kpis"><div class="kpi ok"><b class="num">${free}</b><span>Available</span></div><div class="kpi ${ts.length - free ? 'hot' : ''}"><b class="num">${ts.length - free}</b><span>Busy</span></div></div>
  <div class="p-sec" style="padding-bottom:6px"><div class="btn-row"><button class="btn primary" data-act="open-team" ${ts.length >= app.s.stats.maxTeams ? 'disabled' : ''}>${ICON.plus} Add new team</button><button class="btn" data-act="open-drawer" data-k="dispatch">${ICON.play} Assign to an incident</button></div></div>
  <div class="list">${ts.map(t => {
    const u = app.units.get(t.id), sel = app.sel && app.sel.kind === 'unit' && app.sel.id === t.id, trip = [...app.trips.values()].find(x => x.teamId === t.id), ro = app.rosterOf(t.id);
    const mine = app.s.reports.filter(r => r.assignedTeam === t.id).sort((a, b) => b.id - a.id).slice(0, 5);
    return `<div class="item team ${sel ? 'sel' : ''}" data-act="select-unit" data-id="${t.id}">
      <div class="ico">${ICON[u ? u.kind : 'rescue']}</div>
      <div><div class="t1">${esc(t.name)} <span class="dim" style="font-weight:400">T${t.id}</span></div>
      <div class="t2">${esc(ro.vehicle || (u ? VEHICLE_LABEL[u.kind] : ''))}${ro.plate ? ' · ' + esc(ro.plate) : ''}</div>
      <div class="t2">Crew: ${ro.members.length ? esc(ro.members.join(', ')) : '<span class="muted">not recorded (use Edit details)</span>'}</div>
      <div class="t2">Location: ${esc(t.locationName)} · ${app.unitStatusText(t)}</div>
      <div class="t2">Incidents: ${mine.length ? mine.map(r => `<a class="inc-link" data-act="select-incident" data-id="${r.id}">${esc(r.label)}${r.status === 'Completed' ? ' ✓' : ''}</a>`).join(' ') : '<span class="muted">none yet</span>'}</div>
      ${trip ? `<div class="progress" style="margin-top:7px"><i data-live="prog-${trip.reportId}"></i></div>` : ''}
      <div class="btn-row" style="margin-top:9px"><button class="btn sm" data-act="edit-roster" data-id="${t.id}">Edit details</button><button class="btn sm" data-act="focus-unit" data-id="${t.id}">${ICON.target} Locate</button></div></div>
      <div class="r"><span class="st ${t.available ? 'Completed' : 'Assigned'}">${t.available ? 'Available' : 'Busy'}</span><div class="num" style="margin-top:4px">${t.completedJobs} jobs</div></div></div>`; }).join('')}</div>
  <div class="p-sec"><p class="note"><b>From the C++ backend:</b> team name, base location, availability, current incident and jobs completed. Dispatch always picks the available team with the shortest Dijkstra route.<br><b>Saved in this browser only:</b> crew and vehicle details (the backend has no fields for them). The backend also has no edit, remove or offline function for teams, so the interface does not pretend to; Reset restores the default four.</p></div>`;
}

export function rosterModal(app) {
  const t = app.s.teams.find(x => x.id === app.modal.teamId); if (!t) return '';
  const ro = app.rosterOf(t.id);
  return `<div class="scrim" data-act="close-modal-bg"><div class="modal"><h3>${esc(t.name)} details</h3><p class="sub">Crew and vehicle notes are stored in this browser only; they are not sent to the C++ backend.</p>
    <div class="field"><label for="ro-members">Team members (one per line)</label><textarea id="ro-members" maxlength="400">${esc(ro.members.join('\n'))}</textarea></div>
    <div class="grid2"><div class="field"><label for="ro-vehicle">Vehicle</label><input id="ro-vehicle" maxlength="40" value="${esc(ro.vehicle)}" placeholder="e.g. Rescue ambulance"></div><div class="field"><label for="ro-plate">Plate / ID</label><input id="ro-plate" maxlength="20" value="${esc(ro.plate)}" placeholder="e.g. FSD-1122"></div></div>
    <div class="btn-row" style="justify-content:flex-end"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="save-roster" data-id="${t.id}">Save details</button></div></div></div>`;
}

// Dispatch centre: pick an incident, compare teams by real Dijkstra distance, dispatch, watch missions
export function dispatch(app) {
  const byId = new Map(app.s.reports.map(r => [r.id, r]));
  const pend = app.s.priorityOrder.map(id => byId.get(id)).filter(r => r && r.status === 'Pending');
  const inc = pend.find(r => r.id === app.dsp.incident) || pend[0] || null;
  if (inc) app.dsp.incident = inc.id;
  const free = app.s.teams.filter(t => t.available);
  const opts = inc ? app.s.teams.map(t => ({ t, d: app.distCache.get(t.location + '-' + inc.location) })) : [];
  const best = opts.filter(o => o.t.available && o.d && o.d.reachable).sort((a, b) => a.d.distanceKm - b.d.distanceKm || a.t.id - b.t.id)[0];
  const trips = [...app.trips.values()], hist = app.s.events.filter(e => ['dispatched', 'enroute', 'arrived', 'resolved'].includes(e.kind)).slice(-8).reverse();
  return head('Dispatch centre', 'Send <em>help</em>') + `
  <div class="p-sec" style="border-top:0;padding-top:0"><h4>1 · Select an active incident <span class="num">${pend.length} waiting</span></h4>
    ${pend.length ? `<div class="dsp-list">${pend.map(r => { const t = typeOf(r); return `<div class="dsp-inc ${inc && inc.id === r.id ? 'on' : ''}" style="--c:${SEV_COLORS[r.severity - 1]}" data-act="dsp-incident" data-id="${r.id}"><span class="ico t-${t.key}">${ICON[t.icon]}</span><div><b class="mono">${esc(r.label)}</b> ${esc(t.name)}${simBadge(r)}<div class="t2">${esc(r.locationName)}</div></div>${sevPips(r.severity)}</div>`; }).join('')}</div>`
      : `<p class="note">No incidents are waiting. ${app.s.reports.some(r => r.status === 'Assigned') ? 'Everything registered is already being handled.' : 'Register one to begin.'}</p><button class="btn primary" data-act="open-register">${ICON.plus} Register emergency</button>`}</div>
  ${inc ? `<div class="p-sec"><h4>2 · Rescue teams <span>distance to ${esc(inc.locationName)}</span></h4>
    <table class="mini dsp-teams"><tr><th>Team</th><th>Base</th><th>Status</th><th>Dijkstra</th></tr>${opts.map(({ t, d }) => `<tr class="${app.dsp.team === t.id ? 'on' : ''} ${t.available ? '' : 'dim-row'}" data-act="dsp-team" data-id="${t.id}"><td><b>${esc(t.name)}</b>${best && best.t.id === t.id ? ' <span class="pill s1">backend choice</span>' : ''}</td><td>${esc(t.locationName)}</td><td>${t.available ? 'Available' : 'Busy'}</td><td class="num">${d ? (d.reachable ? d.distanceKm + ' km' : 'no route') : '…'}</td></tr>`).join('')}</table>
    <p class="note">Distances come from the C++ shortest-path function, queried per team. Click a team to see its location and route on the map.</p></div>
  <div class="p-sec"><h4>3 · Dispatch</h4>
    ${free.length ? `<p class="note" style="margin:0 0 10px">${best ? `The backend will send <b>${esc(best.t.name)}</b> (${best.d.distanceKm} km). It always picks the nearest available team; choosing a different one is not something the C++ code supports.` : 'Calculating the nearest team…'}</p><button class="btn hot" data-act="dispatch" data-id="${inc.id}">${ICON.play} Dispatch for ${esc(inc.label)}</button>` : '<p class="note">All teams are busy. Dispatch unlocks when one is free.</p>'}</div>` : ''}
  <div class="p-sec"><h4>Active missions</h4>${trips.length ? trips.map(t => `<div class="dsp-mission"><div><b>${esc(teamName(app, t.teamId))}</b> → <span class="mono">E-${t.reportId}</span> <span class="phase ${t.phase}">${t.phase === 'enroute' ? 'En route' : 'On scene'}</span></div><div class="progress"><i data-live="prog-${t.reportId}"></i></div><div class="t2 num" data-live="eta-${t.reportId}">…</div><div class="btn-row"><button class="btn sm" data-act="mission" data-id="${t.reportId}">${ICON.film} Mission view</button><button class="btn sm" data-act="follow" data-id="${t.teamId}">${ICON.follow} Follow</button></div></div>`).join('') : '<p class="note">No unit is moving. Vehicle movement is a simulation: the backend assigns the team and route, the animation drives the vehicle along it.</p>'}</div>
  <div class="p-sec"><h4>Dispatch history</h4>${hist.length ? `<div class="tlw" style="padding:0">${hist.map(e => `<div class="ev"><i class="dot ${e.kind}"></i><div><div class="when">${hhmmss(e.t)} · ${esc(e.kind)}</div><div class="what">${esc(e.text)}</div></div></div>`).join('')}</div>` : '<p class="note">Nothing dispatched yet.</p>'}</div>`;
}

export function routes(app) {
  const nodes = app.s.network.nodes, edges = app.s.network.edges;
  const pr = app.preview, tr = app.trav;
  const opt = (sel) => nodes.map(n => `<option value="${n.id}" ${sel === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('');
  const trips = [...app.trips.values()];
  return head('Routing', 'Routes & <em>network</em>') + `
  <div class="p-sec" style="border-top:0;padding-top:0"><h4>Route planner (Dijkstra)</h4>
    <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div class="field"><label for="rt-from">From</label><select id="rt-from">${opt(app.rt.from)}</select></div><div class="field"><label for="rt-to">To</label><select id="rt-to">${opt(app.rt.to)}</select></div></div>
    ${app.s.reports.some(r => r.status !== 'Completed') ? `<div class="chips" style="margin-bottom:12px"><span class="note" style="margin:0">Route to an incident:</span>${app.s.reports.filter(r => r.status !== 'Completed').slice(0, 6).map(r => `<span class="chip" data-act="route-to-incident" data-id="${r.id}">${esc(r.label)} · ${esc(r.locationName)}</span>`).join('')}</div>` : ''}
    <button class="btn primary" data-act="find-route">${ICON.routes} Find shortest route</button>
    ${pr ? (pr.reachable ? `<table class="mini" style="margin-top:14px"><tr><th>Result from C++</th><th></th></tr>
      <tr><td>Path</td><td>${pr.path.map(i => esc(nodes[i].name)).join(' → ')}</td></tr>
      <tr><td>Graph distance</td><td class="num">${pr.distanceKm} km</td></tr>
      <tr><td>Road length (map)</td><td class="num">${pr.roadKm != null ? pr.roadKm.toFixed(1) + ' km' : '…'}</td></tr>
      <tr><td>Est. travel (${app.realKmh} km/h)</td><td class="num">${pr.roadKm != null ? Math.max(1, Math.round(pr.roadKm / app.realKmh * 60)) + ' min' : '…'}</td></tr></table>` : '<p class="note" style="margin-top:12px">No route: destination unreachable.</p>') : ''}
    <p class="note" style="margin-top:10px">Graph distances are the simulated weights from your backend. Road length is measured from the map geometry (${esc(app.routeSource)}).</p></div>
  <div class="p-sec"><h4>Active routes</h4>${trips.length ? trips.map(t => `<div style="margin-bottom:14px"><div style="display:flex;justify-content:space-between"><b>${esc(teamName(app, t.teamId))} → E-${t.reportId}</b><span class="num dim" data-live="eta-${t.reportId}">…</span></div>
    <div class="t2 muted" style="font-size:12px">${t.path.map(i => esc(nodes[i].name)).join(' → ')} · ${t.graphKm} km graph · <span class="num">${(t.poly.length / 1000).toFixed(1)} km</span> road</div>
    <div class="progress" style="margin-top:6px"><i data-live="prog-${t.reportId}"></i></div></div>`).join('') : '<p class="note">No units are moving. Dispatch an incident to see its route here.</p>'}
    ${app.lastAssign ? `<h4 style="margin-top:18px">Last dispatch: candidates compared</h4><table class="mini"><tr><th>Team</th><th>Dijkstra distance</th></tr>${app.lastAssign.candidates.map(c => `<tr><td>${esc(c.teamName)}${c.teamId === app.lastAssign.teamId ? ' <span class="pill s1">chosen</span>' : ''}</td><td class="num">${c.distanceKm < 0 ? 'unreachable' : c.distanceKm + ' km'}</td></tr>`).join('')}</table>
    <h4 style="margin-top:16px">C++ output</h4><div class="trace">${esc(app.lastTrace.join('\n'))}</div>` : ''}</div>
  <div class="p-sec"><h4>Explore the city graph</h4>
    <div class="field"><label for="tv-start">Start from</label><select id="tv-start">${opt(app.tv.start)}</select></div>
    <div class="btn-row"><button class="btn" data-act="traverse" data-algo="bfs">BFS (queue)</button><button class="btn" data-act="traverse" data-algo="dfs">DFS (recursion)</button></div>
    ${tr ? `<p class="note" style="margin-top:12px"><b>${tr.algorithm.toUpperCase()}</b> visit order from the C++ backend:</p><div class="mono-chips">${tr.order.map((i, k) => `<span>${k + 1}. ${esc(nodes[i].name)}</span>`).join('')}</div>${tr.unreachable.length ? '<p class="note">Unreachable: ' + tr.unreachable.map(i => esc(nodes[i].name)).join(', ') + '</p>' : ''}` : ''}</div>
  <div class="p-sec"><h4>Road network (${edges.length} roads)</h4><table class="mini"><tr><th>Between</th><th>Distance</th></tr>${edges.map(e => `<tr><td>${esc(nodes[e.a].name)} – ${esc(nodes[e.b].name)}</td><td class="num">${e.km} km</td></tr>`).join('')}</table></div>`;
}

export function timeline(app) {
  const evs = app.s.events.slice().reverse();
  const names = { reported: 'Reported', priority: 'Priority', dispatched: 'Dispatched', enroute: 'En route', arrived: 'Arrived', resolved: 'Resolved', team: 'Team', reset: 'System', note: 'Note' };
  const kinds = ['all', 'reported', 'priority', 'dispatched', 'enroute', 'arrived', 'resolved'];
  const list = evs.filter(e => app.filters.ev === 'all' || e.kind === app.filters.ev);
  return head('Activity timeline', 'What <em>happened</em>') + `
  <div class="tabs" style="flex-wrap:wrap">${kinds.map(k => `<button class="${app.filters.ev === k ? 'on' : ''}" data-act="ev-filter" data-k="${k}">${k === 'all' ? 'All' : names[k]}</button>`).join('')}</div>
  ${list.length ? `<div class="tlw">${list.map(e => `<div class="ev" ${e.reportId > 0 ? `data-act="select-incident" data-id="${e.reportId}" style="cursor:pointer"` : ''}><i class="dot ${e.kind}"></i><div><div class="when">${hhmmss(e.t)} · ${names[e.kind] || e.kind}</div><div class="what">${esc(e.text)}</div></div></div>`).join('')}</div>` : empty('No activity yet', 'Events from the C++ backend appear here as they happen.')}`;
}

export function registerModal(app) {
  const m = app.modal;
  return `<div class="scrim" data-act="close-modal-bg"><div class="modal" role="dialog" aria-label="Register emergency">
    <h3>Register emergency</h3><div class="sub">The report goes into the C++ linked-list queue and the max-heap.</div>
    <div class="field"><label>Emergency type</label><div class="type-pick">${TYPES.map((t, i) => `<button type="button" class="${m.type === i ? 'on' : ''}" data-act="set-type" data-i="${i}">${ICON[t.icon]}<span>${esc(t.name)}</span></button>`).join('')}</div></div>
    <div class="grid2"><div class="field"><label for="rg-loc">Location</label><select id="rg-loc">${app.s.network.nodes.map(n => `<option value="${n.id}" ${m.location === n.id ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Severity</label><div class="sev-pick">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="${m.severity === i ? 'on' : ''}" style="${m.severity === i ? 'background:' + SEV_COLORS[i - 1] : ''}" data-act="set-sev" data-i="${i}" title="${SEV_LABELS[i - 1]}">${i}</button>`).join('')}</div></div></div>
    <div class="field"><label for="rg-desc">Description</label><textarea id="rg-desc" maxlength="160" placeholder="What was reported?">${esc(m.description)}</textarea></div>
    <div class="btn-row" style="justify-content:flex-end"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="submit-register">Register emergency</button></div></div></div>`;
}
export function teamModal(app) {
  return `<div class="scrim" data-act="close-modal-bg"><div class="modal" role="dialog" aria-label="Add rescue team"><h3>Add rescue team</h3><div class="sub">Creates a team in the C++ backend (maximum ${app.s.stats.maxTeams}).</div>
    <div class="field"><label for="tm-name">Team name (one word)</label><input id="tm-name" maxlength="16" placeholder="Echo"></div>
    <div class="field"><label for="tm-loc">Base location</label><select id="tm-loc">${app.s.network.nodes.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('')}</select></div>
    <div class="btn-row" style="justify-content:flex-end"><button class="btn" data-act="close-modal">Cancel</button><button class="btn primary" data-act="submit-team">Add team</button></div></div></div>`;
}
