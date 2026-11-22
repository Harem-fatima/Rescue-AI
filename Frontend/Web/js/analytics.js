/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — analytics.js
   Module 9 · Analytics — every figure computed from live backend state.
   Response time is intentionally shown as "not tracked" (the backend
   keeps no timestamps — inventing numbers would violate the brief).
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAAnalytics = (() => {
  const { $ } = RAUI;

  function compute(state) {
    const r = state.reports;
    const byType = {}, byLoc = {}, bySev = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const x of r) {
      byType[x.type] = (byType[x.type] || 0) + 1;
      byLoc[x.locationName] = (byLoc[x.locationName] || 0) + 1;
      bySev[x.severity] = (bySev[x.severity] || 0) + 1;
    }
    return { byType, byLoc, bySev, total: r.length };
  }

  function barChart(hostId, entries, { red = false } = {}) {
    const host = $(hostId);
    if (!entries.length) { host.innerHTML = '<div class="empty-hint">No data yet — reports will populate this chart.</div>'; return; }
    const max = Math.max(...entries.map(e => e[1]), 1);
    host.innerHTML = entries.map(([label, count]) => `
      <div class="bar-row"><span class="bar-label" title="${RAu.esc(label)}">${RAu.esc(label)}</span>
        <span class="bar-track"><span class="bar-fill ${red ? 'red' : ''}" style="width:${(count / max) * 100}%"></span></span>
        <span class="bar-value">${count}</span>
      </div>`).join('');
  }

  function renderDonut(bySev) {
    const svg = $('#chart-severity');
    const legend = $('#chart-severity-legend');
    const total = Object.values(bySev).reduce((a, b) => a + b, 0);
    const colors = { 1: '#56CCF2', 2: '#7CEAFF', 3: '#FFC24B', 4: '#FF8A2A', 5: '#FF2E4D' };
    const labels = { 1: 'Low', 2: 'Moderate', 3: 'High', 4: 'Critical', 5: 'Catastrophic' };
    if (!total) {
      svg.innerHTML = '<circle cx="60" cy="60" r="42" fill="none" stroke="#0B2036" stroke-width="16"/><text x="60" y="64" text-anchor="middle" fill="#3F5A6D" font-size="10" font-family="Consolas">NO DATA</text>';
      legend.innerHTML = '';
      return;
    }
    const R = 42, C = 2 * Math.PI * R;
    let offsetFrac = 0;
    let arcs = '';
    for (const sev of [1, 2, 3, 4, 5]) {
      const v = bySev[sev]; if (!v) continue;
      const frac = v / total;
      arcs += `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${colors[sev]}" stroke-width="15" stroke-dasharray="${(C * frac).toFixed(2)} ${(C * (1 - frac)).toFixed(2)}" stroke-dashoffset="${(-offsetFrac * C).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
      offsetFrac += frac;
    }
    svg.innerHTML = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="#081C33" stroke-width="15"/>${arcs}<text x="60" y="57" text-anchor="middle" fill="#EFFFFF" font-size="17" font-family="Consolas" font-weight="bold">${total}</text><text x="60" y="73" text-anchor="middle" fill="#6E94A8" font-size="6.5" font-family="Consolas" letter-spacing="1">REPORTS</text>`;
    legend.innerHTML = [1, 2, 3, 4, 5].filter(s => bySev[s]).map(s => `<div><span class="donut-seg" style="background:${colors[s]}"></span>${labels[s]} — <b>${bySev[s]}</b></div>`).join('');
  }

  function renderTiles(state) {
    const t = state.stats;
    const tiles = [
      { label: 'TOTAL REPORTS', value: t.totalReports, cls: 'accent' },
      { label: 'ACTIVE', value: t.pending + t.assigned, cls: 'warn' },
      { label: 'PENDING', value: t.pending, cls: 'warn' },
      { label: 'RESOLVED', value: t.completed, cls: 'good' },
      { label: 'CANCELLED', value: t.cancelled, cls: '' },
      { label: 'CRITICAL PENDING', value: t.criticalPending, cls: 'danger' },
      { label: 'TEAMS AVAILABLE', value: t.teamsAvailable + '/' + t.teamsTotal, cls: 'good' },
      { label: 'JOBS COMPLETED', value: t.completedJobs, cls: 'accent' },
      { label: 'AVG SEVERITY', value: Number(t.avgSeverity || 0).toFixed(2), cls: '' }
    ];
    $('#stat-tiles').innerHTML = tiles.map(x => `<div class="stat-tile ${x.cls}"><label>${x.label}</label><b>${x.value}</b></div>`).join('');
  }

  function renderDispatchHistory(state) {
    const tbody = $('#table-dispatch-history tbody');
    const rows = (state.activity || []).filter(a => /ASSIGNED|COMPLETED|DISPATCH|PROCESSED/i.test(a.text)).slice(-14).reverse();
    tbody.innerHTML = rows.length
      ? rows.map(a => `<tr><td style="font-family:var(--font-mono);white-space:nowrap">${RAu.esc(a.time)}</td><td>${RAu.esc(a.text)}</td></tr>`).join('')
      : '<tr><td colspan="2" style="color:var(--text-faint)">No dispatch events yet this session.</td></tr>';
  }

  function render() {
    const s = RAState.state; if (!s) return;
    const { byType, byLoc, bySev } = compute(s);
    renderTiles(s);
    barChart('#chart-type', Object.entries(byType).sort((a, b) => b[1] - a[1]));
    barChart('#chart-location', Object.entries(byLoc).sort((a, b) => b[1] - a[1]));
    barChart('#chart-teams', s.teams.map(t => ['T' + t.id + ' · ' + t.name, t.completedJobs]));
    renderDonut(bySev);
    renderDispatchHistory(s);
  }

  function copySummary() {
    const s = RAState.state; if (!s) return;
    const t = s.stats;
    const txt = [
      'RESCUE AI — SESSION SUMMARY',
      'Generated: ' + new Date().toLocaleString('en-GB', { timeZone: 'Asia/Karachi' }),
      '',
      `Total reports: ${t.totalReports} (${t.pending} pending, ${t.assigned} assigned, ${t.completed} completed, ${t.cancelled} cancelled)`,
      `Critical pending: ${t.criticalPending}`,
      `Teams: ${t.teamsTotal} total · ${t.teamsAvailable} available · ${t.teamsBusy} busy · ${t.teamsOffline} offline`,
      `Completed jobs: ${t.completedJobs}`,
      `Average severity: ${Number(t.avgSeverity || 0).toFixed(2)}`,
      '',
      'Source: original Rescue-ai C++ backend (in-memory session).'
    ].join('\n');
    const done = () => RAUI.toast('success', 'SUMMARY COPIED', 'Plain-text analytics summary copied to the clipboard.');
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(txt).then(done); else done();
  }

  function wire() {
    $('#btn-analytics-refresh').addEventListener('click', async () => { RAAudio.click(); await RAu.sync('analytics'); RAUI.toast('info', 'RECOMPUTED', 'Analytics recalculated from live backend state.'); });
    $('#btn-analytics-copy').addEventListener('click', copySummary);
  }

  return { wire, render };
})();
window.RAAnalytics = RAAnalytics;
