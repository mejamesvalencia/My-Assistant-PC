// Gmail and Google Calendar over the web. The app can only READ, with one exception: addEvent() puts a new event in the calendar.
// Google has no "add only" permission for events, so this file is what keeps it add only. Never add a way to change, delete or send here.
const A = require('./gauth');
const GM = (process.env.MA_G_API || 'https://gmail.googleapis.com') + '/gmail/v1/users/me/', GC = (process.env.MA_G_API || 'https://www.googleapis.com') + '/calendar/v3/';
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function call(url, body, n = 0) {
  const t = await A.access(n === 1); let r; const again = n < 3;
  try { r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) }); } catch (_e) { const e = new Error('Could not reach Google. Check your internet connection.'); e.code = 'net'; throw e; }
  const j = await r.json().catch(() => null); if (r.ok) return j; if (r.status === 401 && n === 0) return call(url, body, 1);
  const x = (j && j.error) || {}, why = JSON.stringify([x.status, x.errors, x.details]), cal = url.startsWith(GC), what = cal ? 'Google Calendar' : 'Gmail', e = new Error(`${what} answered with an error (${r.status}).`); e.status = r.status;
  if (/rateLimitExceeded|RATE_LIMIT|userRateLimit|RESOURCE_EXHAUSTED/i.test(why) || r.status === 429 || (r.status >= 500 && !body)) { if (again) { await wait(700 * 2 ** n + Math.random() * 400); return call(url, body, Math.max(2, n + 1)); } e.message = `${what} is busy. It tries again by itself.`; }
  else if (/accessNotConfigured|SERVICE_DISABLED/i.test(why)) { e.code = cal ? 'calOff' : 'mailOff'; e.message = `The ${what} API is not turned on in your Google Cloud project yet. The steps are on Connections.`; }
  else if (/insufficient|SCOPE/i.test(why) || r.status === 401) { e.code = 'scope'; e.message = `${what} was not allowed. Allow it on Connections, and tick every box on Google’s page.`; }
  throw e;
}
const q = (o) => { const p = new URLSearchParams(); Object.entries(o || {}).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, v); }); const s = p.toString(); return s ? '?' + s : ''; };
const mail = (path, o) => call(GM + path + q(o)), cal = (path, o) => call(GC + path + q(o));
async function addEvent(ev) { try { return await call(GC + 'calendars/primary/events', ev); } catch (e) { if (e.status === 409) return { id: ev.id, again: true }; throw e; } } // the id is made here, so a repeat cannot add it twice
module.exports = { mail, cal, addEvent };
