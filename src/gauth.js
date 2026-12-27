// Google sign-in for the Personal side. The browser opens for it, so the password never reaches this app.
// It ends in the same Firebase account as the Budget app, so the same security rules decide what can be read.
// Setup (client id, project key) and the sign-in are kept encrypted by Windows. Never put either in this repo.
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const U = { auth: process.env.MA_G_AUTH || 'https://accounts.google.com/o/oauth2/v2/auth', token: process.env.MA_G_TOKEN || 'https://oauth2.googleapis.com/token', idp: process.env.MA_G_IDP || 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp', sec: process.env.MA_G_SEC || 'https://securetoken.googleapis.com/v1/token' };
let setup, sess, grant, tok = null, going = null;
const b64 = (b) => b.toString('base64url');
async function post(url, body, form) {
  let r; try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' }, body: form ? new URLSearchParams(body).toString() : JSON.stringify(body), signal: AbortSignal.timeout(30000) }); } catch (_e) { const e = new Error('Could not reach Google. Check your internet connection.'); e.net = true; throw e; }
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}
// The two files: the desktop client from Google Cloud, and google-services.json (already in the Budget app's folder).
function servicesKey(j) { const p = j && j.project_info && j.project_info.project_id, k = p && (j.client || []).map((c) => ((c.api_key || [])[0] || {}).current_key).find(Boolean); return k ? { projectId: p, apiKey: k } : null; }
function findServices(projectId, home) {
  const top = path.join(home, 'AndroidStudioProjects'); let l = []; try { l = fs.readdirSync(top); } catch (_e) { return null; }
  for (const d of l) { try { const s = servicesKey(JSON.parse(fs.readFileSync(path.join(top, d, 'app', 'google-services.json'), 'utf8'))); if (s && s.projectId === projectId) return s; } catch (_e) { /* not this one */ } } return null;
}
function addFile(text, home) {
  let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (_e) { throw new Error('This is not the file from Google. Choose the .json file that Google downloaded.'); }
  const now = setup.get() || {}, s = servicesKey(j);
  if (s) { if (now.projectId && now.projectId !== s.projectId) throw new Error('This google-services.json is from another Firebase project.'); setup.set({ ...now, ...s }); return info(); }
  if (j && j.type === 'service_account') throw new Error('This is the key for Records. The sign-in needs the Desktop app client file.');
  if (j && j.web) throw new Error('This client is for a website. In Google Cloud, create one with the type Desktop app.');
  const c = j && j.installed; if (!c || !c.client_id || !c.client_secret || !c.project_id) throw new Error('This is not the Desktop app client file.');
  const found = findServices(c.project_id, home) || (now.projectId === c.project_id ? { apiKey: now.apiKey } : {}); setup.set({ projectId: c.project_id, clientId: c.client_id, secret: c.client_secret, apiKey: found.apiKey || '' }); return info();
}
const info = () => { const s = setup.get() || {}, u = sess.get(); return { client: !!s.clientId, key: !!s.apiKey, ready: !!(s.clientId && s.apiKey), on: !!u, email: u ? u.email : '', name: u ? u.name : '', isNew: !!(u && u.isNew), waiting: !!going && going.kind === 'in' }; };
const page = (t, s) => `<!doctype html><meta charset="utf-8"><title>My Assistant</title><body style="font:18px/1.6 Segoe UI,sans-serif;padding:60px;background:#0a0a0c;color:#f4f4f6"><h1 style="font-size:26px">${t}</h1><p>${s}</p>`;
function cancel() { if (going) going.stop(new Error('The sign-in was cancelled.')); }
// Opens Google in the browser and waits for its answer on this PC. Gives Google's own tokens.
async function browse(open, kind, more) {
  const s = setup.get() || {}; cancel();
  const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(24)); let server, back;
  const code = new Promise((ok, no) => {
    let t; const end = (fn, v) => { clearTimeout(t); going = null; setTimeout(() => server.close(), 200); server.closeIdleConnections(); fn(v); };
    going = { kind, stop: (e) => end(no, e) }; t = setTimeout(() => end(no, new Error('The sign-in took too long. Try again.')), 5 * 60000);
    server = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://127.0.0.1'), say = (h, p) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' }); r.end(page(h, p)); };
      if (u.pathname !== '/' || (!u.searchParams.has('code') && !u.searchParams.has('error'))) { r.writeHead(404); r.end(); return; }
      if (u.searchParams.get('state') !== state) { say('This link is not from your sign-in', 'Go back to My Assistant and try again.'); return; }
      if (u.searchParams.has('error')) { say('Not signed in', 'You can close this tab.'); end(no, new Error('Google did not complete the sign-in' + (u.searchParams.get('error') === 'access_denied' ? ': it was cancelled, or this Google account is not on the project’s test users.' : '.'))); return; }
      say('You are signed in', 'You can close this tab and go back to My Assistant.'); end(ok, u.searchParams.get('code'));
    });
    server.on('error', (e) => end(no, e));
  });
  code.catch(() => {}); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); back = `http://127.0.0.1:${server.address().port}/`;
  await open(U.auth + '?' + new URLSearchParams({ client_id: s.clientId, redirect_uri: back, response_type: 'code', state, code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', ...more }));
  const c = await code, a = await post(U.token, { client_id: s.clientId, client_secret: s.secret, code: c, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: back }, true);
  if (!a.ok || !a.j.id_token) throw new Error('Google did not accept the setup file. Create a new Desktop app client and choose its file again.'); return a.j;
}
async function signIn(open) {
  const s = setup.get() || {}; if (!s.clientId || !s.apiKey) throw new Error('Finish the setup first.');
  const a = await browse(open, 'in', { scope: 'openid email profile', prompt: 'select_account' });
  const f = await post(U.idp + '?key=' + encodeURIComponent(s.apiKey), { postBody: new URLSearchParams({ id_token: a.id_token, providerId: 'google.com' }).toString(), requestUri: 'http://localhost', returnSecureToken: true, returnIdpCredential: false });
  if (!f.ok || !f.j.refreshToken) { const m = (f.j.error && f.j.error.message) || ''; throw new Error(/API key/i.test(m) ? 'The project key was not accepted. Choose google-services.json from the Budget app’s folder again.' : 'The Budget app’s project did not accept this sign-in' + (m ? ': ' + m.slice(0, 120) : '.')); }
  sess.set({ refresh: f.j.refreshToken, uid: f.j.localId, email: f.j.email || '', name: f.j.displayName || '', isNew: !!f.j.isNewUser }); tok = { t: f.j.idToken, until: Date.now() + (Number(f.j.expiresIn || 3600) - 120) * 1000 }; return info();
}
// Mails and Calendar: a second, separate permission. It can be another Google account than the one of the Budget app.
const SC = 'https://www.googleapis.com/auth/', MAIL = SC + 'gmail.readonly', CALS = SC + 'calendar.calendarlist.readonly', EVENTS = SC + 'calendar.events'; let acc = null;
const has = (g, x) => (g.scopes || []).includes(x);
const api = () => { const g = grant.get(), s = setup.get() || {}; return { ready: !!s.clientId, on: !!g, email: g ? g.email : '', mail: !!g && has(g, MAIL), cal: !!g && has(g, CALS) && has(g, EVENTS), waiting: !!going && going.kind === 'api' }; };
async function allow(open) {
  if (!(setup.get() || {}).clientId) throw new Error('Finish the Google setup first.'); const u = grant.get() || sess.get();
  const a = await browse(open, 'api', { scope: ['openid', 'email', MAIL, CALS, EVENTS].join(' '), access_type: 'offline', prompt: 'consent', ...(u && u.email ? { login_hint: u.email } : {}) });
  if (!a.refresh_token) throw new Error('Google did not give a lasting permission. Try again.'); let who = {}; try { who = JSON.parse(Buffer.from(a.id_token.split('.')[1], 'base64url').toString('utf8')); } catch (_e) { /* the name is only shown */ }
  const scopes = String(a.scope || '').split(' '); if (!scopes.includes(MAIL) && !scopes.includes(EVENTS)) throw new Error('No box was ticked on Google’s page, so nothing was allowed. Try again and tick them.');
  grant.set({ refresh: a.refresh_token, email: who.email || '', scopes }); acc = { t: a.access_token, until: Date.now() + (Number(a.expires_in || 3600) - 120) * 1000 }; return api();
}
async function access(fresh) {
  if (!fresh && acc && Date.now() < acc.until) return acc.t; const g = grant.get(), s = setup.get(); if (!g || !s) { const e = new Error('Allow Mails and Calendar first, on Connections.'); e.code = 'off'; throw e; }
  const r = await post(U.token, { client_id: s.clientId, client_secret: s.secret, grant_type: 'refresh_token', refresh_token: g.refresh }, true);
  if (!r.ok || !r.j.access_token) { if (r.j.error === 'invalid_grant') { disallow(); const e = new Error('Google ended the permission for Mails and Calendar. Allow it again on Connections.'); e.code = 'off'; throw e; } throw new Error('Google did not renew the permission. It tries again by itself.'); }
  acc = { t: r.j.access_token, until: Date.now() + (Number(r.j.expires_in || 3600) - 120) * 1000 }; return acc.t;
}
// Only forgets it on this PC. Revoking it at Google would also end Gmail in the phone app, which uses the same project.
function disallow() { grant.set(null); acc = null; }
async function token(fresh) {
  if (!fresh && tok && Date.now() < tok.until) return tok.t; const u = sess.get(), s = setup.get(); if (!u || !s) throw new Error('Sign in with Google first, on Connections.');
  const r = await post(U.sec + '?key=' + encodeURIComponent(s.apiKey), { grant_type: 'refresh_token', refresh_token: u.refresh }, true);
  if (!r.ok || !r.j.id_token) { const m = (r.j.error && r.j.error.message) || ''; if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(m)) { signOut(); throw new Error('Your Google sign-in has ended. Sign in again on Connections.'); } throw new Error('Google did not renew the sign-in. It tries again by itself.'); }
  if (sess.get() && sess.get().uid === u.uid && r.j.refresh_token && r.j.refresh_token !== u.refresh) sess.set({ ...u, refresh: r.j.refresh_token }); tok = { t: r.j.id_token, until: Date.now() + (Number(r.j.expires_in || 3600) - 120) * 1000 }; return tok.t;
}
function signOut() { sess.set(null); tok = null; }
module.exports = { init: (a, b, c) => { setup = a; sess = b; grant = c; tok = null; acc = null; }, addFile, info, api, allow, access, disallow, grant: () => grant.get(), signIn, cancel, token, signOut, user: () => sess.get(), project: () => (setup.get() || {}).projectId || '' };
