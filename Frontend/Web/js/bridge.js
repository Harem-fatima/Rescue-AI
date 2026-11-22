/* ═══════════════════════════════════════════════════════════════════
   RESCUE AI — bridge.js
   JS ↔ C# (WPF WebView2) ↔ C++ (RescueAI.Bridge.dll) client.

   JS posts:  { requestId, cmd, args }          via window.chrome.webview
   C# replies { requestId, ok,  data|error }    (data = raw bridge JSON)

   If the page is opened outside the WPF shell (no window.chrome.webview),
   every call rejects with BridgeError and the app shows the
   "backend bridge not detected" overlay. No backend logic is ever
   re-implemented in JavaScript.
   ═══════════════════════════════════════════════════════════════════ */
'use strict';

class BridgeError extends Error {}

const RABridge = (() => {
  const pending = new Map();
  let seq = 0;
  let bridgeAvailable = null; // null = unknown, true/false once probed

  const native = typeof window.chrome !== 'undefined' && window.chrome.webview;

  if (native) {
    window.chrome.webview.addEventListener('message', evt => {
      let msg = evt.data;
      if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { return; } }
      if (!msg || !msg.requestId) return;
      const entry = pending.get(msg.requestId);
      if (!entry) return;
      pending.delete(msg.requestId);
      clearTimeout(entry.timer);
      if (msg.ok === false) entry.reject(new BridgeError(msg.error || 'Bridge error'));
      else entry.resolve(msg.data);
    });
  }

  function call(cmd, args = {}, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (!native) { bridgeAvailable = false; reject(new BridgeError('Native bridge unavailable in this context')); return; }
      const requestId = 'r-' + (++seq) + '-' + Date.now().toString(36);
      const timer = setTimeout(() => { pending.delete(requestId); reject(new BridgeError('Bridge timeout for ' + cmd)); }, timeoutMs);
      pending.set(requestId, { resolve, reject, timer });
      try {
        window.chrome.webview.postMessage({ requestId, cmd, args });
        bridgeAvailable = true;
      } catch (e) {
        clearTimeout(timer); pending.delete(requestId); bridgeAvailable = false;
        reject(new BridgeError('Failed to post to native bridge: ' + e.message));
      }
    });
  }

  async function probe() {
    if (!native) { bridgeAvailable = false; return false; }
    try { await call('GetVersion', {}, 3000); bridgeAvailable = true; return true; }
    catch { bridgeAvailable = false; return false; }
  }

  const isNative = () => !!native;
  const isAvailable = () => bridgeAvailable;

  return {
    BridgeError, call, probe, isNative, isAvailable,
    getVersion:      () => call('GetVersion'),
    getState:        () => call('GetState'),
    addEmergency:    (type, location, severity) => call('AddEmergency', { type, location, severity }),
    editIncident:    (reportId, type, location, severity) => call('EditIncident', { reportId, type, location, severity }),
    cancelIncident:  (reportId) => call('CancelIncident', { reportId }),
    assignTeam:      (reportId) => call('AssignTeam', { reportId }),
    processHighest:  () => call('ProcessHighestPriority'),
    completeEmergency:(reportId) => call('CompleteEmergency', { reportId }),
    shortestPath:    (src, dest) => call('ShortestPath', { src, dest }),
    traversal:       (which, start) => call('Traversal', { which, start }),
    addTeam:         (name, location) => call('AddTeam', { name, location }),
    updateTeam:      (teamId, name, location) => call('UpdateTeam', { teamId, name, location }),
    removeTeam:      (teamId) => call('RemoveTeam', { teamId }),
    setTeamOffline:  (teamId, offline) => call('SetTeamOffline', { teamId, offline })
  };
})();
window.RABridge = RABridge;
