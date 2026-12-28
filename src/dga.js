// DGA app connection, READ ONLY: this file only signs in and reads projects, their revisions and their history. It has no way to save, change or delete.
// The key below is the DGA app's public app key; the person's own DGA login decides what can be read.
const URL_ = process.env.MA_DGA_URL || 'https://mbbgpltectzrxtxfkkqf.supabase.co', KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1iYmdwbHRlY3R6cnh0eGZra3FmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA0NDgyOTcsImV4cCI6MjEwNjAyNDI5N30.57I-coKZYSfvXwztMvrvuzjxrhUdzOp5ZIDE4OX5R7w';
let store, sess = null, cache = null, renewing = null;
const COLS = 'id,jn,aq_jn,title,builder,address,builder_address,zone,stage,project_type,is_urgent,partial_name,partial_root,partial_channels,partial_merged_at,sort_order,archive_reason,created_at';
// Dates and counts for Home, Projects and Tools (DGA app 0.3.10). If the database does not have a group of these, it is asked again without that group.
const MORE = ',received_at,oz_received_at,date_sent_to_sales,oz_date_sent_to_sales,date_sent_to_client,oz_date_sent_to_client,zone_changed_at,is_oz,is_dga,active_channel,oz_is_urgent,client_approved,oz_client_approved,assigned_drafter,oz_assigned_drafter,due_date,item_count,oz_item_count,page_count,oz_page_count,production_item_count,oz_production_item_count,salesperson,client_approved_at,oz_client_approved_at';
// Optional groups, each from its own DGA app update: Priority levels (0.3.11: 0 none, 1 Priority, 2 Urgent, 3 Needed Today) and the import from the records sheet (0.3.12). A missing imported_at means "not imported".
const GROUPS = { more: MORE, due: ',due_time', parent: ',partial_parent', level: ',priority_level,oz_priority_level', imp: ',imported_at,import_id,est_dates' }; let lack = new Set();
const asked = () => COLS + Object.keys(GROUPS).filter((g) => !lack.has(g)).map((g) => GROUPS[g]).join('');
// Which group to leave out: the one that holds the column the database named, or else the first one left.
const without = (msg) => { const left = Object.keys(GROUPS).filter((g) => !lack.has(g)), names = String(msg).match(/[a-z_]+/g) || []; return left.find((g) => GROUPS[g].split(',').some((c) => c && names.includes(c))) || left.pop(); };
const levelOf = (p, oz) => { const k = oz ? 'oz_' : '', v = p[k + 'priority_level']; return v == null ? (p[k + 'is_urgent'] ? 2 : 0) : Math.max(0, Math.min(3, Number(v) || 0)); };
async function call(path, opt = {}, token) {
  let r; try { r = await fetch(URL_ + path, { ...opt, signal: AbortSignal.timeout(20000), headers: { apikey: KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || KEY), ...(opt.headers || {}) } }); } catch (_e) { throw new Error('Could not reach the DGA database. Check your internet connection.'); }
  const j = await r.json().catch(() => null); if (!r.ok) { const e = new Error((j && (j.error_description || j.msg || j.message)) || 'The DGA database answered with an error (' + r.status + ').'); e.status = r.status; throw e; }
  return j;
}
const keep = (j) => { sess = { access: j.access_token, refresh: j.refresh_token, until: Date.now() + (j.expires_in - 60) * 1000, uid: j.user.id, name: sess ? sess.name : '', role: sess ? sess.role : '' }; store.set({ refresh: sess.refresh }); };
const drop = () => { sess = null; cache = null; evCache = null; revCache = null; dueCache = null; insCache = null; store.set(null); };
async function renew() {
  if (!renewing) renewing = (async () => {
    const saved = sess ? { refresh: sess.refresh } : store.get(); if (!saved) throw new Error('Not connected to the DGA app.');
    try { keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: saved.refresh }) })); } catch (e) { if (e.status) { drop(); throw new Error('Your DGA sign-in has ended. Connect again.'); } throw e; }
  })().finally(() => { renewing = null; });
  return renewing;
}
async function token() { if (!sess || Date.now() > sess.until) await renew(); return sess.access; }
async function who() { const t = await token(), p = await call('/rest/v1/profiles?select=full_name,role&id=eq.' + sess.uid, {}, t); if (!p[0]) { drop(); throw new Error('This login has no DGA app profile.'); } sess.name = p[0].full_name; sess.role = p[0].role; if (sess.role === 'visitor') { drop(); throw new Error('Visitor accounts cannot be connected.'); } }
async function status() { if (!sess && !store.get()) return { on: false }; try { if (!sess || !sess.name) await who(); return { on: true, name: sess.name, uid: sess.uid }; } catch (e) { return { on: false, error: e.message, saved: !!store.get() }; } }
async function signIn(email, password) { sess = null; cache = null; revCache = null; dueCache = null; insCache = null; keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) })); await who(); return { on: true, name: sess.name, uid: sess.uid }; }
async function signOut() { const t = sess && sess.access; drop(); if (t) await call('/auth/v1/logout?scope=local', { method: 'POST' }, t).catch(() => {}); return { on: false }; }
async function projects(fresh) {
  if (!fresh && cache && Date.now() - cache.t < 60000) return cache.v;
  if (fresh || !cache || Date.now() - cache.t > 600000) lack = new Set(); // a database update may have been run meanwhile
  const out = []; for (let i = 0; i < 100; i++) { let p; for (;;) { try { p = await call(`/rest/v1/projects?select=${asked()}&is_draft=eq.false&deleted_at=is.null&order=created_at.asc,id.asc&limit=1000&offset=${i * 1000}`, {}, await token()); break; } catch (e) { if (e.status !== 400 || lack.size === Object.keys(GROUPS).length) throw e; lack.add(without(e.message)); i = 0; out.length = 0; } } out.push(...p); if (p.length < 1000) break; }
  out.forEach((p) => { p.level = levelOf(p, p.active_channel === 'oz'); }); cache = { t: Date.now(), v: out }; return out;
}
// Every revision row: when it was received, sent to sales and sent to the client.
let revCache = null;
async function revisions(fresh) {
  if (!fresh && revCache && Date.now() - revCache.t < 60000) return revCache.v; const out = [];
  for (let i = 0; i < 100; i++) { const p = await call(`/rest/v1/project_revisions?select=*&order=created_at.asc,id.asc&limit=1000&offset=${i * 1000}`, {}, await token()); out.push(...p.map((r) => ({ id: r.id, project_id: r.project_id, rev_no: r.rev_no, received_at: r.received_at, sales_at: r.sales_at, sent_at: r.sent_at, drafter: r.drafter, pages: r.pages, description: r.description, origin: r.origin, created_at: r.created_at }))); if (p.length < 1000) break; }
  revCache = { t: Date.now(), v: out }; return out;
}
// The "+" additional changes under a revision. null = they cannot be read (older database).
async function additions() {
  const out = []; try { for (let i = 0; i < 100; i++) { const p = await call(`/rest/v1/project_revision_additions?select=*&order=received_at.asc,id.asc&limit=1000&offset=${i * 1000}`, {}, await token()); out.push(...p); if (p.length < 1000) break; } } catch (e) { if (!e.status || e.status >= 500 || e.status === 401 || e.status === 429) throw e; return null; }
  return out.map((a) => ({ id: a.id, revision_id: a.revision_id, project_id: a.project_id, received_at: a.received_at, sales_at: a.sales_at, sent_at: a.sent_at, drafter: a.drafter, pages: a.pages, description: a.description, created_at: a.created_at }));
}
const UU = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function full(id) { if (!UU.test(String(id))) throw new Error('Unknown project.'); const p = (await call('/rest/v1/projects?select=*&id=eq.' + id, {}, await token()))[0]; if (!p) throw new Error('This project was not found in the DGA app.'); return p; }
// Moves and changes the DGA app recorded for these projects. A list that cannot be read is named in "missing".
async function trail(ids) {
  if (!ids.length || !ids.every((i) => UU.test(i))) throw new Error('Unknown project.'); const missing = [], get = async (t, by, name) => { try { return await call(`/rest/v1/${t}?select=*&project_id=in.(${ids.join(',')})&order=${by}.desc&limit=500`, {}, await token()); } catch (e) { if (!e.status) throw e; missing.push(name); return []; } };
  const [moves, changes] = await Promise.all([get('project_transfers', 'transferred_at', 'moves'), get('project_change_log', 'changed_at', 'changes')]); return { moves, changes, missing };
}
// Due dates that were moved, for every project. If they cannot be read, the timeline shows without them.
let dueCache = null;
async function dueMoves(fresh) {
  if (!fresh && dueCache && Date.now() - dueCache.t < 60000) return dueCache.v; const out = [];
  try { for (let i = 0; i < 20; i++) { const p = await call(`/rest/v1/project_change_log?select=*&action=ilike.*due%20date*&order=changed_at.asc,id.asc&limit=1000&offset=${i * 1000}`, {}, await token()); out.push(...p); if (p.length < 1000) break; } } catch (e) { if (!e.status) throw e; return null; }
  dueCache = { t: Date.now(), v: out }; return out;
}
// For Insights: the saved timer records, the people, their leave (dates only, never the note), every move, and why a time was stopped (DGA app 0.3.11, timer_reasons). A list that cannot be read is null.
let insCache = null;
async function activity(fresh) {
  if (!fresh && insCache && Date.now() - insCache.t < 60000) return insCache.v;
  const all = async (t, cols, by) => { const out = []; try { for (let i = 0; i < 200; i++) { const p = await call(`/rest/v1/${t}?select=${cols}&order=${by}&limit=1000&offset=${i * 1000}`, {}, await token()); out.push(...p); if (p.length < 1000) break; } } catch (e) { if (!e.status || e.status >= 500 || e.status === 401 || e.status === 429) throw e; return null; } return out; };
  const [entries, people, leave, moves, reasons] = await Promise.all([all('project_time_entries', 'id,project_id,drafter_id,started_at,ended_at,duration_seconds', 'started_at.asc,id.asc'), all('profiles', 'id,full_name,drafter_key', 'id.asc'), all('leave_records', 'id,user_id,start_date,end_date', 'start_date.asc,id.asc'), all('project_transfers', 'id,project_id,to_label,transferred_at', 'transferred_at.asc,id.asc'), all('timer_reasons', '*', 'entry_id.asc')]);
  const v = { entries, people, leave, moves, reasons }; insCache = { t: Date.now(), v }; return v;
}
// The DGA app's own calendar (0.3.10): the team's events, and this person's own ones. A repeated event is saved as one row a day. null = it cannot be read.
let evCache = null;
async function events(from, to) {
  const k = from + to + (sess && sess.uid); if (evCache && evCache.k === k && Date.now() - evCache.t < 60000) return evCache.v; const t = await token(), low = new Date(Date.parse(from) - 62 * 864e5).toISOString().slice(0, 10), v = [];
  try { for (let i = 0; i < 10; i++) { const p = await call(`/rest/v1/dashboard_events?select=*&or=(owner_id.is.null,owner_id.eq.${sess.uid})&event_date=gte.${low}&event_date=lte.${to}T23:59:59&order=event_date.asc,id.asc&limit=1000&offset=${i * 1000}`, {}, t); v.push(...p); if (p.length < 1000) break; } } catch (e) { if (!e.status || e.status >= 500 || e.status === 401 || e.status === 429) throw e; return null; }
  evCache = { k, t: Date.now(), v }; return v;
}
// Where the DGA app keeps this project's folder, as saved. A part without its own folder uses its main project's.
async function folderOf(id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) throw new Error('Unknown project.'); const one = async (i) => (await call('/rest/v1/projects?select=id,folder_path,partial_root&id=eq.' + i, {}, await token()))[0];
  const p = await one(id); if (!p) throw new Error('This project was not found in the DGA app.'); if (p.folder_path || !p.partial_root) return p.folder_path || null; const m = await one(p.partial_root); return (m && m.folder_path) || null;
}
const TYPES = 'street st road rd avenue ave drive dr place pl court ct crescent cres terrace tce parade pde highway hwy lane ln close cl way wy boulevard boulevarde blvd circuit cct loop grove gr square sq rise view vista'.split(' ');
function addr(s) {
  const m = /(?:^|[^\w])(\d+[a-z]?(?:\s*\/\s*\d+[a-z]?)?)\s*,?\s+([a-z][a-z' ]*)/i.exec(String(s || '').toLowerCase().replace(/[’`]/g, "'")); if (!m) return null;
  const w = m[2].replace(/'/g, '').split(/\s+/).filter(Boolean), the = w[0] === 'the' ? 1 : 0, i = w.findIndex((x, n) => n > 0 && !the && TYPES.includes(x));
  return { no: m[1].replace(/\s/g, ''), st: w.slice(the, the ? 2 : i > 0 ? i : 1).join('') };
}
const near = (a, b) => a === b || (Math.min(a.length, b.length) > 6 && Math.abs(a.length - b.length) <= 1 && (a.startsWith(b) || b.startsWith(a)));
const dig = (s) => String(s || '').replace(/\D/g, '').replace(/^0+/, '');
function match(list, { jn, aq, address }) {
  const J = dig(jn), A = dig(aq), W = addr(address), out = [];
  for (const p of list) {
    const by = []; if (J && dig(p.jn) === J) by.push('JN'); if (A && A === dig(p.aq_jn)) by.push('AQ#');
    const P = addr(p.address) || addr(p.builder_address); if (W && P && W.no === P.no && near(W.st, P.st)) by.push('address');
    if (by.length) out.push({ id: p.id, root: p.partial_root || p.id, split: !p.partial_root && (p.partial_channels || []).length > 0, merged: !!p.partial_merged_at, jn: p.jn || '', aq: p.aq_jn || '', part: p.partial_name || '', address: p.address || p.builder_address || p.title || '', zone: p.zone, stage: p.stage, type: p.project_type, by: by.join(' and '), n: by.length });
  }
  return out.sort((a, b) => b.n - a.n || (a.zone === 'archive') - (b.zone === 'archive')).slice(0, 8);
}
module.exports = { dated: () => !lack.has('more'), projects, revisions, additions, dueMoves, activity, events, full, trail, dig, init: (s) => { store = s; }, status, signIn, signOut, folderOf, uid: () => (sess ? sess.uid : null), find: async (q) => ({ items: match(await projects(q.fresh), q) }), pending: async (fresh) => ({ items: (await projects(fresh)).filter((p) => p.zone === 'new_project' && !p.partial_merged_at && !(!p.partial_root && (p.partial_channels || []).length)).sort((a, b) => ((x, y) => x - y)(a.sort_order != null ? a.sort_order : Date.parse(a.created_at) || 0, b.sort_order != null ? b.sort_order : Date.parse(b.created_at) || 0)).map((p) => ({ id: p.id, root: p.partial_root || p.id, jn: p.jn || '', aq: p.aq_jn || '', part: p.partial_name || '', address: p.address || p.builder_address || p.title || '', level: p.level, urgent: p.level >= 2, priority: p.level === 1 })), ready: !lack.has('level') }), match, addr };
