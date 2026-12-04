// Thin client for the C++ backend (ApiServer.cpp). Nothing here fakes a result: every call goes to the C++ process.
export class BackendDown extends Error {}

async function call(path, method = 'GET', params = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) qs.set(k, String(v));
  const url = path + (qs.toString() ? '?' + qs.toString() : '');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  let res;
  try { res = await fetch(url, { method, signal: ctl.signal, cache: 'no-store' }); }
  catch (e) { throw new BackendDown('Cannot reach the RescueAI C++ backend.'); }
  finally { clearTimeout(timer); }
  let data;
  try { data = await res.json(); } catch (e) { throw new BackendDown('Backend returned an unreadable response.'); }
  return data;
}

export const api = {
  health: () => call('/api/health'),
  state: () => call('/api/state'),
  addEmergency: ({ type, location, severity, description }) => call('/api/emergency', 'POST', { type, location, severity, description }),
  dispatch: (id) => call('/api/dispatch', 'POST', { id }),
  dispatchNext: () => call('/api/dispatch-next', 'POST'),
  complete: (id) => call('/api/complete', 'POST', { id }),
  addTeam: (name, location) => call('/api/team', 'POST', { name, location }),
  route: (from, to) => call('/api/route', 'GET', { from, to }),
  traverse: (algo, start) => call('/api/traverse', 'GET', { algo, start }),
  event: (kind, report, team, text) => call('/api/event', 'POST', { kind, report, team, text }),
  reset: () => call('/api/reset', 'POST')
};
