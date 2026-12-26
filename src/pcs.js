// My PCs: sleep, shut down, restart or lock a PC from here, from another PC, or (later) from the phone.
// Requests live in the database under the person's own account: users/{uid}/pcRequests, and each PC that allows it is listed in users/{uid}/pcs.
// Fields the phone app will use are written down in BUILD-NOTES.txt. Keep them the same.
const os = require('os'), crypto = require('crypto'), X = require('./fire'), A = require('./gauth'), W = require('./power');
const MIN = 60000, FRESH = 2 * MIN, LATE = 24 * 60 * MIN;
let env, hold = null, note = null, list = { pcs: [], err: '', at: 0 }, sent = null, beat = 0, looking = false, started = Date.now(), denied = '';
const DEF = () => ({ id: crypto.randomUUID(), name: os.hostname() || 'This PC', allow: false, warn: true, wait: true, log: [], run: null });
let cur = null; const get = () => { if (!cur) { const o = env.load(); cur = { ...DEF(), ...(o || {}) }; if (!o || !o.id) env.save(cur); } return cur; }, put = (v) => { cur = { ...get(), ...v }; env.save(cur); return cur; };
const uid = () => (A.user() || {}).uid || '', allowed = () => get().allow && !!uid() && get().uid === uid(), P = (id) => `users/${uid()}/pcRequests/${id}`, L = (id) => `users/${uid()}/pcs/${id}`;
const RULES = 'The Firebase security rules do not allow My PCs yet. Add the My PCs rules once, then try again.';
const plain = (e) => (e.code === 'denied' ? new Error(RULES) : e);
function log(what, from, end) { const l = get().log.filter((x) => x.at > Date.now() - 30 * 24 * 60 * MIN); l.unshift({ at: Date.now(), what, from, end: end || '' }); put({ log: l.slice(0, 200) }); env.changed(); }
// Every change to a request checks that nobody changed it in between, so a Cancel is never overwritten.
async function mark(h, status, text) {
  if (!h || !h.req) return 'ok'; try { await X.commit([X.update(P(h.req.id), { status, note: text || '', updatedAt: new Date() }, { at: h.req._update })]); const r = await X.get(P(h.req.id)); if (r) h.req = r; return r && r.status === 'cancelled' ? 'cancelled' : 'ok'; } catch (e) { if (e.code !== 'changed') return 'lost'; const r = await X.get(P(h.req.id)).catch(() => null); if (!r) return 'lost'; h.req = r; return r.status === 'cancelled' ? 'cancelled' : mark2(h, status, text); }
}
async function mark2(h, status, text) { try { await X.commit([X.update(P(h.req.id), { status, note: text || '', updatedAt: new Date() }, { at: h.req._update })]); return 'ok'; } catch (_e) { return 'lost'; } }
function show() { env.warn(hold && (hold.phase === 'warn' || hold.phase === 'busy' || hold.phase === 'check') ? { act: hold.act, name: W.ACTS[hold.act], from: hold.from, left: Math.max(0, Math.ceil((hold.at - Date.now()) / 1000)), phase: hold.phase } : note ? { stopped: true, ...note } : null); }
function drop(why, end) { const h = hold; if (!h) return; clearTimeout(h.t); hold = null; log(W.ACTS[h.act], h.from, end || why); show(); env.changed(); }
async function cancelHere() { const h = hold; if (!h) { note = null; show(); return; } if (h.phase === 'going') throw new Error('Too late to stop it from here.'); drop('', 'cancelled on this PC'); const r = await mark(h, 'cancelled', 'Cancelled on the PC'); if (r === 'lost') console.error('cancel not told'); }
function plan(act, at, from, req) { note = null; const s = get(), lead = act === 'lock' ? 0 : s.warn ? MIN : 10000; hold = { act, at: act === 'lock' ? at || Date.now() : Math.max(at || 0, Date.now() + lead), lead, from, req, phase: 'set' }; step(); env.changed(); return hold; }
function step() {
  const h = hold; if (!h) return; clearTimeout(h.t); const left = h.at - Date.now();
  if (left > h.lead) { h.t = setTimeout(step, Math.min(left - h.lead, 30 * MIN)); return; }
  if (left > 0) { if (h.phase !== 'warn') { h.phase = 'warn'; mark(h, 'warning', '').then((r) => { if (r === 'cancelled' && hold === h) drop('', 'cancelled from ' + h.from); }); env.changed(); } show(); h.t = setTimeout(step, Math.min(left, 1000)); if (h.req && Date.now() - (h.seen || 0) > 4000) { h.seen = Date.now(); X.get(P(h.req.id)).then((r) => { if (r && hold === h) { h.req = r; if (r.status === 'cancelled') drop('', 'cancelled from ' + h.from); } }).catch(() => {}); } return; }
  if (h.phase !== 'going' && h.phase !== 'check' && h.phase !== 'busy') go(h);
}
async function stop(h, text) { if (hold !== h) return; const r = W.ACTS[h.act] === 'Shut down' ? 'Shutdown' : W.ACTS[h.act]; note = { title: `${r} stopped: ${text}`, act: h.act }; hold = null; log(W.ACTS[h.act], h.from, 'stopped: ' + text); await mark(h, 'blocked', text); show(); env.tell(note.title, 'Your unsaved work is still open.'); env.changed(); }
async function go(h) {
  const s = get(); try {
    if (s.wait && env.busy()) { h.phase = 'busy'; show(); env.changed(); const end = Date.now() + 10 * MIN; while (env.busy()) { if (hold !== h) return; if (Date.now() > end) return stop(h, 'My Assistant was still working after 10 minutes'); await new Promise((r) => setTimeout(r, 1500)); } if (hold !== h) return; }
    if (h.act === 'shutdown' || h.act === 'restart') { h.phase = 'check'; show(); const c = await W.check(env.pids()); if (hold !== h) return; if (c.stop.length) { const n = c.stop.slice(0, 3).map((x) => x.name).join(', '); return stop(h, c.stop.every((x) => x.wait) ? `${n} did not answer. It may be asking you to save` : `${n} ${c.stop.length > 1 ? 'have' : 'has'} work that is not saved`); } }
    if (h.req) { const r = await mark(h, 'ending', ''); if (hold !== h) return; if (r === 'cancelled') return drop('', 'cancelled from ' + h.from); if (r === 'lost') return stop(h, 'the PC could not check that you had not cancelled it'); }
    h.phase = 'going'; show(); put({ run: { act: h.act, at: Date.now(), from: h.from, id: h.req ? h.req.id : '', uid: uid() } }); if (h.act !== 'lock') await alive(false).catch(() => {}); env.changed(); await W.act(h.act);
    if (h.act === 'lock' || h.act === 'sleep') { if (hold === h) hold = null; put({ run: null }); log(W.ACTS[h.act], h.from); beat = 0; await mark(h, 'done', ''); env.changed(); return; }
    h.t = setTimeout(() => { if (hold === h) { put({ run: null }); beat = 0; stop(h, 'Windows did not finish. A program may still be open'); } }, 3 * MIN);
  } catch (e) { put({ run: null }); beat = 0; if (hold === h) stop(h, e.message.replace(/\.$/, '')); }
}
// After a start: say how the last one ended, and drop everything asked before this start. An old request never runs.
async function begin() {
  const r = get().run; if (r) { put({ run: null }); log(W.ACTS[r.act] || r.act, r.from, r.ended ? '' : 'not confirmed'); if (r.id && r.uid === uid()) { try { await X.commit([X.update(P(r.id), { status: 'done', note: r.ended ? '' : 'My Assistant was opened again', updatedAt: new Date() })]); } catch (_e) { /* only information */ } } }
  if (allowed()) for (const st of ['received', 'warning']) { try { const { docs } = await X.query('users/' + uid(), 'pcRequests', [['pc', 'EQUAL', get().id], ['status', 'EQUAL', st]], 20); for (const q of docs) if (!hold || !hold.req || hold.req.id !== q.id) await mark({ req: q }, 'dropped', 'My Assistant was restarted on the PC'); } catch (_e) { /* next start */ } }
}
const sessionEnd = () => { const r = get().run; if (r) put({ run: { ...r, ended: true } }); };
async function alive(on = true) { const s = get(); if (!allowed()) return; // turned on for one Google account only
  await X.commit([X.set(L(s.id), { name: s.name, on, allow: true, warn: s.warn, seenAt: new Date(), startedAt: new Date(started), version: env.version })]); beat = on ? Date.now() : 0; }
async function look() {
  const s = get(); if (!allowed() || looking) return; looking = true;
  try {
    if (Date.now() - beat > 5 * MIN && !(hold && hold.phase === 'going')) await alive(true); const { docs, at } = await X.query('users/' + uid(), 'pcRequests', [['pc', 'EQUAL', s.id], ['status', 'EQUAL', 'sent']], 10); denied = '';
    for (const q of docs.sort((a, b) => a._create.localeCompare(b._create))) {
      const age = at - Date.parse(q._create), from = String(q.from || 'your phone').slice(0, 40), h = { req: q }, when = q.runAt instanceof Date ? q.runAt.getTime() - at : 0;
      if (age > FRESH || Date.parse(q._create) < started - 5000) { await mark(h, 'dropped', 'The PC received it too late'); continue; } if (!Object.hasOwn(W.ACTS, q.act) || when > LATE) { await mark(h, 'dropped', 'Not a known request'); continue; }
      if (hold) { await mark(h, 'blocked', `${W.ACTS[hold.act]} is already set on this PC. Stop that first`); continue; } if (await mark(h, 'received', '') !== 'ok') continue; plan(q.act, when > 0 ? Date.now() + when : 0, from, h.req);
    }
    if (hold && hold.req && hold.phase === 'set') { const r = await X.get(P(hold.req.id)); if (r && hold && r.id === hold.req.id) { hold.req = r; if (r.status === 'cancelled') drop('', 'cancelled from ' + hold.from); } }
  } catch (e) { if (e.code === 'denied') denied = RULES; else console.error('pcs', e.message); } finally { looking = false; }
}
async function load() {
  if (!uid()) { list = { pcs: [], err: '', at: 0 }; return; }
  try { const l = await X.list(`users/${uid()}/pcs`); list = { pcs: l.filter((p) => p.id !== get().id && p.allow === true).map((p) => ({ id: p.id, name: String(p.name || 'PC').slice(0, 40), seen: p.seenAt instanceof Date ? p.seenAt.getTime() : 0, on: p.on === true && p.seenAt instanceof Date && Date.now() - p.seenAt < 7 * MIN })), err: '', at: Date.now() }; if (sent) { const r = await X.get(P(sent.id)); if (r) sent = { ...sent, status: r.status, note: r.note || '', _update: r._update }; } } catch (e) { list = { ...list, err: e.code === 'denied' ? RULES : e.message, at: Date.now() }; }
}
// when: 0 = now, 30 or 60 = minutes, "HH:MM" = the next time the clock shows it.
function timeOf(when) { if (!when) return 0; if (when === 30 || when === 60) return Date.now() + when * MIN; const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(when)); if (!m) throw new Error('Choose a time first.'); const d = new Date(); d.setHours(Number(m[1]), Number(m[2]), 0, 0); if (d <= Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); }
async function ask({ pc, act, when }) {
  if (!Object.hasOwn(W.ACTS, act)) throw new Error('Unknown action.'); const at = timeOf(when);
  if (pc === 'this') { if (!W.works) throw new Error('This works only on Windows.'); if (hold) throw new Error(`${W.ACTS[hold.act]} is already set. Stop that first.`); plan(act, at, 'this PC', null); return view(); }
  await load(); const p = list.pcs.find((x) => x.id === pc); if (!p) throw new Error('This PC was not found.'); if (!p.on) throw new Error('This PC is off, asleep or offline, so it cannot be reached.'); const id = X.newId();
  try { await X.commit([X.add(P(id), { pc, act, status: 'sent', note: '', from: get().name, fromId: get().id, runAt: at ? new Date(at) : null, updatedAt: new Date() })]); } catch (e) { throw plain(e); } sent = { id, pc, act, at, status: 'sent', note: '', made: Date.now() }; log(W.ACTS[act] + ' on ' + p.name, 'this PC'); tidy(); return view();
}
async function unsend() { if (!sent) return view(); const r = await X.get(P(sent.id)); if (r && ['sent', 'received', 'warning'].includes(r.status)) { await X.commit([X.update(P(sent.id), { status: 'cancelled', note: 'Cancelled from ' + get().name, updatedAt: new Date() }, { at: r._update })]); sent = { ...sent, status: 'cancelled' }; } else if (r) { sent = { ...sent, status: r.status, note: r.note || '' }; throw new Error('Too late to stop it from here.'); } return view(); }
async function tidy() { try { const { docs } = await X.query('users/' + uid(), 'pcRequests', [['updatedAt', 'LESS_THAN', new Date(Date.now() - 30 * 24 * 60 * MIN)]], 50); if (docs.length) await X.commit(docs.map((d) => X.del(P(d.id)))); } catch (_e) { /* next time */ } }
async function choose({ key, value }) {
  const s = get(); if (key === 'name') { const n = String(value || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!n) throw new Error('Type a name for this PC.'); put({ name: n }); beat = 0; if (s.allow) await alive(true).catch(() => {}); return view(); } if (!['allow', 'warn', 'wait'].includes(key) || typeof value !== 'boolean') throw new Error('Unknown setting.');
  if (key !== 'allow') { put({ [key]: value }); return view(); } if (value) { if (!W.works) throw new Error('This works only on Windows.'); if (!uid()) throw new Error('Sign in with Google first, on Connections.'); put({ allow: true, uid: uid() }); try { await alive(true); await X.query('users/' + uid(), 'pcRequests', [['pc', 'EQUAL', s.id], ['status', 'EQUAL', 'sent']], 1); denied = ''; } catch (e) { put({ allow: false }); throw plain(e); } } else { await off(); } return view();
}
async function off() { const s = get(); if (hold && hold.req) await cancelHere().catch(() => {}); if (s.allow && uid()) await X.commit([X.del(L(s.id))]).catch(() => {}); put({ allow: false }); }
function view() { const s = get(), h = hold; return { works: W.works, on: !!uid(), me: { name: s.name, allow: allowed(), warn: s.warn, wait: s.wait }, hold: h && { act: h.act, name: W.ACTS[h.act], at: h.at, from: h.from, phase: h.phase, now: h.at - Date.now() <= h.lead + 1500 }, note, pcs: list.pcs, err: list.err || denied, sent: sent && Date.now() - sent.made < 24 * 60 * MIN ? sent : null, log: s.log.filter((x) => x.at > Date.now() - 30 * 24 * 60 * MIN).slice(0, 60) }; }
const now = () => { if (!hold) throw new Error('Nothing is set.'); if (hold.phase === 'going' || hold.phase === 'check' || hold.phase === 'busy') return; hold.at = Date.now(); step(); };
const again = () => { const n = note; if (!n) return; note = null; plan(n.act, 0, 'this PC', null); };
module.exports = { init: (e) => { env = e; cur = null; started = Date.now(); }, begin, look, load, ask, unsend, choose, off, view, cancelHere, now, again, dismiss: () => { note = null; show(); env.changed(); }, sessionEnd, bye: () => (allowed() ? alive(false).catch(() => {}) : Promise.resolve()), timeOf, get };
