// Photos of dates. Copies are kept in the "photos" folder of the user data folder; the person's own files are never changed or deleted.
// photos.json: opt (phone, print), items[ref] = { name, k, yearly, list [{ id, w, h }], at { id, y } }. ref = n:<NoteApp id>, g:<Google id>, p:<this PC's id>.
// at = photo "id" is used in year "y"; for a birthday or anniversary, the one after it is used the year after, and so on.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const MAX = 10, COL = 'datePhotos';
let env, st = null, undo = null, small = new Map(), going = null, again = false, err = '', timer = null, tried = 0;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), file = (id, t) => path.join(env.dir, id + (t ? '.t' : '') + '.jpg'), isId = (x) => /^[0-9a-f-]{36}$/.test(String(x));
function get() { if (st) return st; const o = env.load('photos.json', {}); st = { opt: { phone: true, print: true, ...obj(o.opt) }, items: obj(o.items), sent: { uid: '', ids: [], sig: '', ...obj(o.sent) }, pc: isId(o.pc) ? o.pc : crypto.randomUUID() }; return st; }
const save = () => env.save('photos.json', st), copy = (v) => JSON.parse(JSON.stringify(v));
// Files that nothing uses any more (removed, and the Undo has passed).
function sweep() { try { const used = new Set(Object.values(get().items).flatMap((x) => x.list.map((p) => p.id))); if (undo && undo.was) undo.was.list.forEach((p) => used.add(p.id)); for (const f of fs.readdirSync(env.dir)) { const m = /^([0-9a-f-]{36})(\.t)?\.jpg$/.exec(f); if (m && !used.has(m[1])) { fs.rmSync(path.join(env.dir, f), { force: true }); small.delete(m[1]); } } } catch (_e) { /* no photos yet */ } }
const spot = (e, y) => { const i = Math.max(0, e.list.findIndex((p) => p.id === e.at.id)), n = e.list.length; return e.yearly ? (((i + (y - e.at.y)) % n) + n) % n : i; };
const on = (ref, y) => { const e = get().items[ref]; return e && e.list.length ? e.list[spot(e, y)] : null; };
const url = (id, t) => { if (t && small.has(id)) return small.get(id); try { const s = 'data:image/jpeg;base64,' + fs.readFileSync(file(id, t)).toString('base64'); if (t) small.set(id, s); return s; } catch (_e) { return ''; } };
const view = (ref, y) => { const e = get().items[ref]; if (!e || !e.list.length) return { pics: [], use: '' }; return { pics: e.list.map((p) => ({ id: p.id, src: url(p.id, true) })), use: e.list[spot(e, y)].id }; };
function change(r, y, text, fn) { const s = get(), was = s.items[r.ref] ? copy(s.items[r.ref]) : null, e = was ? copy(was) : { list: [], at: { id: '', y } }; if (e.list.length) e.at = { id: e.list[spot(e, y)].id, y }; Object.assign(e, { name: r.n, k: r.k, yearly: !!r.yearly }); fn(e); if (e.list.length) s.items[r.ref] = e; else delete s.items[r.ref]; undo = text ? { ref: r.ref, was, text } : null; save(); sweep(); later(); }
const jpeg = (b) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
function add(r, y, pics) {
  if (!Array.isArray(pics) || !pics.length) throw new Error('No photo was chosen.'); const e = get().items[r.ref], n = e ? e.list.length : 0; if (n + pics.length > MAX) throw new Error(`Up to ${MAX} photos for each date. ${n ? `There ${n === 1 ? 'is' : 'are'} ${n} already.` : ''}`.trim());
  fs.mkdirSync(env.dir, { recursive: true }); const l = pics.map((p) => { const big = Buffer.from(p.big), t = Buffer.from(p.small), w = Math.round(p.w), h = Math.round(p.h); if (!jpeg(big) || !jpeg(t) || big.length > 6e6 || t.length > 1e6 || !(w > 0) || !(h > 0)) throw new Error('A photo could not be saved.'); return { id: crypto.randomUUID(), w, h, big, t }; });
  l.forEach((p) => { fs.writeFileSync(file(p.id), p.big); fs.writeFileSync(file(p.id, true), p.t); }); change(r, y, `${l.length} ${l.length === 1 ? 'photo' : 'photos'} added to ${r.n}.`, (x) => { x.list.push(...l.map(({ id, w, h }) => ({ id, w, h }))); if (!n) x.at = { id: l[0].id, y }; });
}
const known = (ref, id) => { const e = get().items[ref]; if (!e || !e.list.some((p) => p.id === id)) throw new Error('This photo was not found.'); };
function use(r, y, id) { known(r.ref, id); change(r, y, '', (e) => { e.at = { id, y }; }); }
function drop(r, y, id) { known(r.ref, id); change(r, y, `Photo removed from ${r.n}. Your own file is still there.`, (e) => { const i = e.list.findIndex((p) => p.id === id); e.list.splice(i, 1); if (e.at.id === id && e.list.length) e.at = { id: e.list[i % e.list.length].id, y }; }); }
function back() { if (!undo) return; const s = get(); if (undo.was) s.items[undo.ref] = undo.was; else delete s.items[undo.ref]; undo = null; save(); sweep(); later(); }
// A birthday typed here that is now in NoteApp too: its photos go with it.
function follow(from, to) { const s = get(); if (!s.items[from] || s.items[to]) return; s.items[to] = s.items[from]; delete s.items[from]; undo = null; save(); later(); }
function set(key, value) { if (!['phone', 'print'].includes(key) || typeof value !== 'boolean') throw new Error('Unknown setting.'); get().opt[key] = value; err = ''; save(); if (key === 'phone') later(0); }
const orphans = (refs) => Object.entries(get().items).filter(([k]) => !refs.has(k)).map(([ref, e]) => ({ ref, n: e.name, k: e.k, yearly: e.yearly }));
// ---- Small copies for the phone, in the person's own part of the database: users/{uid}/datePhotos.
function phoneCopy(id) { const i = env.image(file(id)), z = i.getSize(); if (!z.width) return null; const big = Math.max(z.width, z.height), s = big > 1080 ? i.resize(z.width >= z.height ? { width: 1080, quality: 'good' } : { height: 1080, quality: 'good' }) : i; for (const q of [80, 65, 50, 35]) { const b = s.toJPEG(q); if (b.length < 600000) return { b, ...s.getSize() }; } return null; }
function later(ms = 1500) { clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), ms); if (timer.unref) timer.unref(); }
async function sync() {
  if (going) { again = true; return going; } going = (async () => { do { again = false; await push(); } while (again); })(); try { await going; if (err) env.changed(); err = ''; } catch (e) { const t = e.code === 'denied' ? 'rules' : e.message; if (t !== err) { err = t; env.changed(); } } finally { going = null; }
}
async function push() {
  const s = get(), X = env.fire, uid = env.uid(); tried = Date.now(); if (!uid) return; if (s.sent.uid !== uid) { s.sent = { uid, ids: [], sig: '' }; save(); }
  const base = `users/${uid}/${COL}/`, want = s.opt.phone ? Object.entries(s.items).flatMap(([ref, e]) => e.list.map((p) => ({ ...p, ref }))) : [], ids = new Set(want.map((p) => p.id)), note = () => { if (get().sent.uid === uid) save(); };
  const gone = s.sent.ids.filter((x) => !ids.has(x)); for (let i = 0; i < gone.length; i += 100) { const l = gone.slice(i, i + 100); await X.commit(l.map((x) => X.del(base + x))); s.sent.ids = s.sent.ids.filter((x) => !l.includes(x)); note(); }
  for (const p of want) { if (s.sent.ids.includes(p.id)) continue; let c = null; try { c = phoneCopy(p.id); } catch (_e) { /* the file is missing */ } if (!c || again) continue; await X.commit([X.set(base + p.id, { type: 'photo', pc: s.pc, ref: p.ref, w: c.width, h: c.height, jpg: c.b, updatedAt: new Date() })]); s.sent.ids.push(p.id); note(); }
  const list = Object.fromEntries(Object.entries(s.items).map(([ref, e]) => [ref, { name: e.name, kind: e.k, yearly: !!e.yearly, ids: e.list.map((p) => p.id), useId: e.at.id, useYear: e.at.y }])), sig = want.length ? crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex') : ''; if (again || sig === s.sent.sig) return;
  await X.commit([sig ? X.set(base + 'index-' + s.pc, { type: 'index', pc: s.pc, json: JSON.stringify(list), updatedAt: new Date() }) : X.del(base + 'index-' + s.pc)]); s.sent.sig = sig; note();
}
// Tries again now and then, for example after the internet was off.
const tick = () => { if (Date.now() - tried > (err === 'rules' ? 60 : 10) * 60000 && !going) { tried = Date.now(); const s = get(); if (Object.keys(s.items).length || s.sent.ids.length || s.sent.sig) sync().catch(() => {}); } };
const opts = () => ({ ...get().opt, err, on: !!env.uid(), any: Object.keys(get().items).length > 0, undo: undo ? undo.text : '' });
module.exports = { init: (e) => { env = e; st = null; undo = null; small = new Map(); err = ''; sweep(); }, get, on, url, view, add, use, drop, back, keep: () => { undo = null; sweep(); }, follow, set, orphans, sync, tick, opts, MAX, spot };
