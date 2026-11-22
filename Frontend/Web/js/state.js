/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — state.js
   Shared store: backend snapshot, Faisalabad node coordinates
   (approximate real-world positions of the backend's 8 simulated
   locations), severity metadata, formatting helpers, bridge sync.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const LOCATIONS = Object.freeze([
  { name: 'Clock Tower',           lat: 31.4179, lon: 73.0899, kind: 'landmark' },
  { name: 'D-Ground',              lat: 31.4183, lon: 73.0784, kind: 'district' },
  { name: 'Susan Road',            lat: 31.4139, lon: 73.0761, kind: 'corridor' },
  { name: 'Madina Town',           lat: 31.3985, lon: 73.0728, kind: 'district' },
  { name: 'Jinnah Colony',         lat: 31.4152, lon: 73.0987, kind: 'district' },
  { name: 'Allied Hospital',       lat: 31.4116, lon: 73.0940, kind: 'hospital' },
  { name: 'DHQ Hospital',          lat: 31.4185, lon: 73.0918, kind: 'hospital' },
  { name: 'Ghulam Muhammad Abad',  lat: 31.3947, lon: 73.0834, kind: 'district' }
]);

const SEVERITY = Object.freeze([
  null,
  { label: 'Low',          color: '#56CCF2', short: 'SEV 1' },
  { label: 'Moderate',     color: '#7CEAFF', short: 'SEV 2' },
  { label: 'High',         color: '#FFC24B', short: 'SEV 3' },
  { label: 'Critical',     color: '#FF8A2A', short: 'SEV 4' },
  { label: 'Catastrophic', color: '#FF2E4D', short: 'SEV 5' }
]);

const STATUS_CLASS = { Pending: 'st-pending', Assigned: 'st-assigned', Completed: 'st-completed', Cancelled: 'st-cancelled' };

const RAState = {
  state: null,            // last backend snapshot
  bridgeOk: false,
  syncing: false,
  notifications: [],      // session notifications
  notifSeq: 0,
  ui: {
    screen: 'dashboard',
    query: '',
    selectedIncidentId: null,
    incidentFilters: { type: 'ALL', severity: 'ALL', status: 'ALL' },
    unitFilter: 'ALL',
    demoLoaded: false
  },
  listeners: new Set()
};

const RAu = {
  esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  sevColor(s) { return (SEVERITY[s] || SEVERITY[1]).color; },
  sevLabel(s) { return (SEVERITY[s] || SEVERITY[1]).label; },
  rid(n) { return 'E-' + n; },
  locOf(i) { return LOCATIONS[i] || LOCATIONS[0]; },
  avg(list, fn) { if (!list.length) return 0; return list.reduce((a, x) => a + fn(x), 0) / list.length; },
  fmtTime(d = new Date()) { return d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); },
  clock() { const el = document.getElementById('clock-time'); if (el) el.textContent = RAu.fmtTime(); },

  haversineKm(a, b) {
    const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLon = (b.lon - a.lon) * Math.PI / 180;
    const la = a.lat * Math.PI / 180, lb = b.lat * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  },

  /* ── notifications ─────────────────────────────────────────── */
  notify({ title, text, sev = 0, rid = null, kind = 'info', silent = false }) {
    const n = { id: ++RAState.notifSeq, time: RAu.fmtTime(), title, text, sev, rid, kind, read: false };
    RAState.notifications.unshift(n);
    if (RAState.notifications.length > 60) RAState.notifications.pop();
    RAu.renderNotifications();
    if (!silent && RAAudio.getNotifSound()) {
      if (sev >= 4) RAAudio.alert(); else RAAudio.chime();
    }
    return n;
  },
  markAllRead() { RAState.notifications.forEach(n => n.read = true); RAu.renderNotifications(); },

  /* ── backend sync ─────────────────────────────────────────── */
  async sync(source = 'manual') {
    if (RAState.syncing) return RAState.state;
    RAState.syncing = true;
    const bar = document.getElementById('top-progress');
    if (bar) bar.classList.add('active');
    try {
      const res = await RABridge.getState();
      const prevCritical = RAState.state?.stats?.criticalPending ?? 0;
      RAState.state = res.state;
      RAState.bridgeOk = true;
      RAu.updateBridgeChrome();
      RAState.listeners.forEach(fn => { try { fn(RAState.state, source); } catch (e) { console.error('listener', e); } });
      return RAState.state;
    } catch (err) {
      RAState.bridgeOk = false;
      RAu.updateBridgeChrome();
      console.error('sync failed', err);
      return null;
    } finally {
      RAState.syncing = false;
      if (bar) bar.classList.remove('active');
    }
  },
  onSync(fn) { RAState.listeners.add(fn); return () => RAState.listeners.delete(fn); },

  updateBridgeChrome() {
    const overlay = document.getElementById('bridge-down-overlay');
    if (overlay) overlay.hidden = RAState.bridgeOk;  // show whenever the C++ bridge isn't answering
    const versionEl = document.getElementById('side-backend-version');
    if (versionEl) versionEl.textContent = RAState.bridgeOk ? 'C++ core · online' : 'bridge offline';
    const ledText = document.getElementById('side-backend-version');
    if (ledText) ledText.style.color = RAState.bridgeOk ? '#3BA8C4' : '#FF8A2A';
  },

  renderNotifications() {
    const list = document.getElementById('notif-list');
    const badge = document.getElementById('notif-badge');
    if (!list || !badge) return;
    const unread = RAState.notifications.filter(n => !n.read).length;
    badge.hidden = unread === 0;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    if (!RAState.notifications.length) {
      list.innerHTML = '<div class="notif-empty">No notifications yet.<br/>Emergencies you register, dispatch and resolve will appear here — sourced from the live backend, never on a timer.</div>';
      return;
    }
    list.innerHTML = RAState.notifications.map(n => `
      <div class="notif-item ${n.read ? '' : 'unread'} sev-${n.sev}" data-id="${n.id}">
        <div class="notif-item-head"><span>${RAu.esc(n.kind.toUpperCase())}</span><span>·</span><time>${RAu.esc(n.time)}</time>${n.rid ? `<span>·</span><span>${RAu.esc(n.rid)}</span>` : ''}</div>
        <div class="notif-item-text">${RAu.esc(n.text)}</div>
        <div class="notif-item-actions">
          ${n.rid ? `<button class="btn btn-ghost btn-xs" data-action="open-incident" data-rid="${RAu.esc(n.rid)}">OPEN INCIDENT</button>` : ''}
          ${n.rid ? `<button class="btn btn-primary btn-xs" data-action="dispatch" data-rid="${RAu.esc(n.rid)}">DISPATCH →</button>` : ''}
        </div>
      </div>`).join('');
  }
};

window.LOCATIONS = LOCATIONS;
window.SEVERITY = SEVERITY;
window.STATUS_CLASS = STATUS_CLASS;
window.RAState = RAState;
window.RAu = RAu;
