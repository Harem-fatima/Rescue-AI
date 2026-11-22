/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — ui.js
   Toasts, modals, confirm dialogs, navigation, top bar chrome,
   notifications panel, global search, keyboard shortcuts.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

const RAUI = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const SCREEN_TITLES = {
    dashboard: 'Digital Twin — Faisalabad', incidents: 'Incident Management', units: 'Rescue Units',
    route: 'Shortest Path — Dijkstra', dispatch: 'Dispatch Centre', command: 'Command Centre',
    radar: 'Emergency Radar', analytics: 'Analytics', settings: 'Settings & Audio'
  };

  /* ── toasts ─────────────────────────────────────────────── */
  const ICONS = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="#2EE6A8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="#FF3D55" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="#17E0FF" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    critical: '<svg viewBox="0 0 24 24" fill="none" stroke="#FF5A6E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.8 19.5h18.4L12 3Z"/><path d="M12 10v4M12 17h.01"/></svg>'
  };
  function toast(kind, title, message, timeoutMs = 4600) {
    const stack = $('#toast-stack');
    const el = document.createElement('div');
    el.className = 'toast toast-' + kind;
    el.innerHTML = `<span class="toast-icon">${ICONS[kind] || ICONS.info}</span><span><span class="toast-title">${RAu.esc(title)}</span><br/>${RAu.esc(message)}</span>`;
    stack.appendChild(el);
    const kill = () => { el.style.opacity = '0'; el.style.transform = 'translateX(40px)'; setTimeout(() => el.remove(), 220); };
    el.addEventListener('click', kill);
    setTimeout(kill, timeoutMs);
    if (kind === 'critical') RAAudio.alert();
  }

  /* ── modal system ───────────────────────────────────────── */
  function closeModal() { $('#modal-root').innerHTML = ''; }
  function openModal({ title, bodyHTML, footerHTML, wide }) {
    const root = $('#modal-root');
    root.innerHTML = `
      <div class="modal-backdrop" data-action="backdrop">
        <div class="modal" role="dialog" aria-modal="true" aria-label="${RAu.esc(title)}" ${wide ? 'style="width:min(680px,94vw)"' : ''}>
          <div class="modal-head"><h3>${RAu.esc(title)}</h3><button class="icon-btn icon-btn-xs" data-action="close" aria-label="Close">✕</button></div>
          <div class="modal-body">${bodyHTML}</div>
          ${footerHTML ? `<div class="modal-foot">${footerHTML}</div>` : ''}
        </div>
      </div>`;
    return $('.modal', root);
  }
  function confirmModal({ title = 'CONFIRM', message, confirmLabel = 'CONFIRM', danger = false, onConfirm }) {
    openModal({
      title,
      bodyHTML: `<p class="confirm-text">${RAu.esc(message)}</p>`,
      footerHTML: `<button class="btn btn-ghost" data-action="close">CANCEL</button>
                   <button class="${danger ? 'btn btn-danger' : 'btn btn-primary'}" data-action="confirm">${RAu.esc(confirmLabel)}</button>`
    });
    $('#modal-root').addEventListener('click', function handler(e) {
      const action = e.target.closest('[data-action]')?.dataset.action;
      if (action === 'confirm') { closeModal(); $('#modal-root').removeEventListener('click', handler); onConfirm && onConfirm(); }
      else if (action === 'close' || action === 'backdrop') { closeModal(); $('#modal-root').removeEventListener('click', handler); }
    });
  }

  /* ── modal root delegation (close buttons / backdrops) ──── */
  document.addEventListener('click', e => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'close' || action === 'backdrop') {
      // backdrop only when clicking the backdrop itself, not the modal
      if (action === 'backdrop' && !e.target.classList.contains('modal-backdrop')) return;
      closeModal();
    }
  });

  /* ── navigation ─────────────────────────────────────────── */
  function go(screen) {
    if (!SCREEN_TITLES[screen]) return;
    RAState.ui.screen = screen;
    $$('.nav-btn[data-screen]').forEach(b => b.classList.toggle('active', b.dataset.screen === screen));
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + screen));
    // Let lazily-created map viewers re-measure after becoming visible
    window.dispatchEvent(new CustomEvent('ra:screen', { detail: { screen } }));
    if (screen === 'command') { const m = document.getElementById('cesium-command'); }
  }

  /* ── top bar chrome ─────────────────────────────────────── */
  function updateTopbar(state) {
    const pending = state?.stats?.pending ?? 0;
    const critical = state?.stats?.criticalPending ?? 0;
    const completed = state?.stats?.completed ?? 0;
    $('#chip-pending b').textContent = pending;
    $('#chip-critical b').textContent = critical;
    $('#chip-done b').textContent = completed;
    $('#chip-critical').classList.toggle('hot', critical > 0);
    const badge = $('#nav-badge-incidents');
    badge.hidden = pending === 0;
    badge.textContent = pending;
  }

  function setMuteUi(muted) {
    $('.ic-sound-on', $('#mute-quick')).hidden = muted;
    $('.ic-sound-off', $('#mute-quick')).hidden = !muted;
    const btn = $('#btn-toggle-mute');
    if (btn) btn.textContent = muted ? 'UNMUTE ALL (Ctrl+M)' : 'MUTE ALL (Ctrl+M)';
  }

  /* ── global search ──────────────────────────────────────── */
  function applySearch(value) {
    RAState.ui.query = value.trim().toLowerCase();
    window.dispatchEvent(new CustomEvent('ra:search', { detail: { query: RAState.ui.query } }));
  }

  const SEARCH_MATCH = (text) => !RAState.ui.query || String(text).toLowerCase().includes(RAState.ui.query);

  /* ── wire chrome ────────────────────────────────────────── */
  function initChrome() {
    $$('.nav-btn[data-screen]').forEach(btn => btn.addEventListener('click', () => { RAAudio.click(); go(btn.dataset.screen); }));

    const search = $('#global-search');
    search.addEventListener('input', e => applySearch(e.target.value));

    $('#mute-quick').addEventListener('click', () => { const muted = RAAudio.toggleMute(); setMuteUi(muted); RAAudio.click(); });

    const panel = $('#notif-panel');
    $('#notif-toggle').addEventListener('click', () => { RAAudio.click(); panel.classList.toggle('open'); });
    $('#notif-close').addEventListener('click', () => panel.classList.remove('open'));
    $('#notif-mark-all').addEventListener('click', () => { RAState.notifications.forEach(n => n.read = true); RAu.renderNotifications(); RAAudio.click(); });
    $('#notif-list').addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const rid = btn.dataset.rid;
      const id = parseInt(rid.replace(/\D/g, ''), 10);
      if (btn.dataset.action === 'open-incident') { panel.classList.remove('open'); RAState.ui.selectedIncidentId = id; go('incidents'); window.dispatchEvent(new CustomEvent('ra:select-incident', { detail: { id } })); }
      else if (btn.dataset.action === 'dispatch') { panel.classList.remove('open'); go('dispatch'); window.dispatchEvent(new CustomEvent('ra:dispatch-select', { detail: { id } })); }
    });

    // Demo banner dismiss
    $('#demo-banner-dismiss')?.addEventListener('click', () => { $('#demo-banner').hidden = true; });

    // Clock
    setInterval(RAu.clock, 1000); RAu.clock();

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      const tag = (e.target.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable;
      if (e.key === 'Escape') {
        if ($('#modal-root .modal-backdrop')) { closeModal(); return; }
        if (panel.classList.contains('open')) { panel.classList.remove('open'); return; }
        if (RAState.ui.screen === 'command') { go('dashboard'); return; }
        return;
      }
      if (typing) return;
      if (e.key === '/' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); search.focus(); return; }
      if (e.ctrlKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); setMuteUi(RAAudio.toggleMute()); return; }
      if (e.ctrlKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); RAu.sync('keyboard').then(() => toast('info', 'SYNCED', 'State re-read from the C++ backend.')); return; }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const target = $$('.nav-btn[data-screen]').find(b => b.dataset.key === e.key);
        if (target) { RAAudio.click(); go(target.dataset.screen); }
      }
    });
  }

  return { $, $$, toast, openModal, closeModal, confirmModal, go, SCREEN_TITLES, updateTopbar, setMuteUi, initChrome, SEARCH_MATCH };
})();
window.RAUI = RAUI;
