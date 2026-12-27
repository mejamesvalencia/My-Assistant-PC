// Mails: what was read (kept encrypted on this PC), what James closed, snoozed or ignored, his tabs, and the notifications.
// Closing an email here changes nothing in Gmail.
const crypto = require('crypto'), fs = require('fs'), path = require('path'), M = require('./gmail'), L = require('./mailrules'), A = require('./gauth');
const { app, shell, protocol } = require('electron');
const HOUR = 3600000, MB = 1048576; let env, box = null, st = null, busy = null, err = '', undo = null, tried = 0, open = null;
const EMPTY = { mails: [], drafts: [], at: 0, email: '' };
function state() {
  if (st) return st; const o = env.load('mails.json', {}), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), arr = (v) => (Array.isArray(v) ? v : []);
  return (st = { tabs: Array.isArray(o.tabs) ? o.tabs : L.START(), vip: arr(o.vip), ign: arr(o.ign), done: obj(o.done), snooze: obj(o.snooze), keep: arr(o.keep), hold: arr(o.hold), did: obj(o.did), opts: { ads: true, tellVip: true, ...obj(o.opts) } });
}
const save = () => env.save('mails.json', st), mailbox = () => box || (box = env.box.get() || { ...EMPTY });
const list = (now = Date.now()) => L.build(mailbox(), state(), now, env.bills());
const on = () => A.api().mail;
function forget() { box = { ...EMPTY }; env.box.set(null); open = null; err = ''; undo = null; if (st) { st.hold = []; save(); } }
function check() {
  if (busy) return busy; if (!on()) return Promise.resolve(); const g = A.api().email; tried = Date.now();
  busy = (async () => {
    const old = mailbox().email === g ? mailbox() : { ...EMPTY }, first = !old.at, had = new Set([...old.mails, ...old.drafts].map((x) => x.id)), n = await M.check(old); if (!on() || A.api().email !== g) return;
    box = { ...n, email: g }; env.box.set(box); err = ''; const s = state(), now = Date.now();
    for (const [k, t] of Object.entries(s.done)) if (now - t > 60 * 24 * HOUR) delete s.done[k];
    if (!first) { const tell = new Set(s.tabs.filter((t) => t.tell === 'new').map((t) => t.id)); for (const x of list(now)) if (!had.has(x.id) && !x.sent && ((s.opts.tellVip && x.vip) || x.tabs.some((t) => tell.has(t))) && !s.hold.includes(x.key)) s.hold.push(x.key); } save();
  })().catch((e) => { err = e.message; throw e; }).finally(() => { busy = null; });
  return busy;
}
const say = (l, head) => env.pop(l.length === 1 ? `${head}: ${l[0].from.name}` : `${head}: ${l.length} emails`, l.length === 1 ? l[0].subj : l.slice(0, 3).map((x) => `${x.from.name}: ${x.subj}`).join('\n'), l.length === 1 ? '1 email. Open My Assistant to see it.' : `${l.length} emails. Open My Assistant to see them.`);
// Every half minute. Notifications wait while Personal alerts are muted.
async function tick(now = Date.now()) {
  if (!on()) return; if (now - Math.max(tried, mailbox().at) > 5 * 60000) { try { await check(); } catch (_e) { /* shown on the page */ } env.changed(); }
  const s = state(), back = Object.entries(s.snooze).filter(([, t]) => t <= now).map(([k]) => k); if (env.quiet()) return;
  if (back.length) { back.forEach((k) => delete s.snooze[k]); save(); const l = list(now).filter((x) => back.includes(x.key)); if (l.length) { say(l, 'Back from snooze'); env.changed(); } }
  if (s.hold.length) { const l = list(now).filter((x) => s.hold.includes(x.key)); s.hold = []; save(); if (l.length) say(l, 'New email'); }
  const day = env.day(); if (s.tabs.some((t) => t.tell === 'day') && env.daily() && s.did.day !== day && mailbox().at) { s.did.day = day; save(); const l = list(now); for (const t of s.tabs.filter((x) => x.tell === 'day')) { const n = l.filter((x) => x.tabs.includes(t.id)); if (n.length) env.pop(`${t.name}: ${n.length} ${n.length === 1 ? 'email' : 'emails'}`, n.slice(0, 3).map((x) => x.subj).join('\n'), 'Open My Assistant to see them.'); } }
}
const row = (x) => ({ key: x.key, from: x.draft ? 'Draft' + (x.to.length ? ' to ' + x.to.map((p) => p.name).slice(0, 2).join(', ') : '') : x.sent ? 'To ' + x.to.map((p) => p.name).slice(0, 2).join(', ') : x.from.name, subj: x.subj, at: x.at, why: x.why, tag: x.tag, tabs: x.tabs, folders: x.folders, unread: !!x.unread && !x.sent, files: x.files.length, draft: !!x.draft, sent: x.sent, vip: x.vip });
function view() { const s = state(), a = A.api(); return { on: a.mail, email: a.email, at: mailbox().at, busy: !!busy, err, cut: !!mailbox().cut, list: a.mail ? list().map(row) : [], tabs: s.tabs, vip: s.vip, ign: s.ign, opts: s.opts, snoozed: Object.values(s.snooze).filter((t) => t > Date.now()).length, undo: undo ? undo.text : '', names: { f: L.FIELD, s: L.SMART, o: L.OPS, y: L.YES } }; }
const find = (k) => { const x = [...mailbox().mails, ...mailbox().drafts].find((m) => L.key(m) === k); if (!x) throw new Error('This email is no longer in the last 14 days.'); return x; };
function act({ key, act: a, ms }) {
  const s = state(), x = find(key), was = JSON.stringify({ done: s.done, snooze: s.snooze, ign: s.ign, keep: s.keep }); let text;
  if (a === 'done') { s.done[key] = Date.now(); delete s.snooze[key]; text = 'Marked done.'; }
  else if (a === 'snooze') { const n = Number(ms); if (![1, 2, 4, 24].includes(n)) throw new Error('Unknown time.'); s.snooze[key] = Date.now() + n * HOUR; text = n === 24 ? 'Back tomorrow.' : `Back in ${n} ${n === 1 ? 'hour' : 'hours'}.`; }
  else if (a === 'ignore' && !x.sent && !x.draft) { s.ign = [{ email: x.from.email, name: x.from.name, like: L.like(x.subj), subj: x.subj }, ...s.ign].slice(0, 500); text = 'Emails like this are ignored from now on.'; }
  else if (a === 'keep' && x.draft) { s.keep = [...s.keep, x.draft].slice(-500); text = 'This draft is not shown any more.'; } else throw new Error('Unknown button.');
  save(); undo = { was, text }; return view();
}
function back() { if (undo) { Object.assign(state(), JSON.parse(undo.was)); undo = null; save(); } return view(); }
function set({ key, value }) {
  const s = state(); if (['ads', 'tellVip'].includes(key) && typeof value === 'boolean') s.opts[key] = value;
  else if (key === 'vip') { const e = String((value && value.email) || value || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('Type a full email address.'); const had = s.vip.some((v) => v.email === e); s.vip = had ? s.vip.filter((v) => v.email !== e) : [...s.vip, { email: e, name: String((value && value.name) || e).slice(0, 80) }].slice(0, 300); }
  else if (key === 'unignore') { s.ign = s.ign.filter((x) => x.email + '|' + x.like !== value); undo = null; } else throw new Error('Unknown setting.'); save(); return view();
}
function tab({ tab: t, of }) {
  const s = state(), x = L.tidy(t, !!of), l = of ? (s.tabs.find((y) => y.id === of) || {}).folders : s.tabs; if (!l) throw new Error('This tab was not found.'); if (l.some((y) => y.id !== x.id && y.name.toLowerCase() === x.name.toLowerCase())) throw new Error('This name is already used.');
  const i = l.findIndex((y) => y.id === x.id); if (i >= 0) { if (!of) x.folders = l[i].folders; l[i] = x; } else { if (l.length >= 20) throw new Error('20 is the most.'); if (!of) x.folders = []; x.id = 't' + crypto.randomBytes(5).toString('hex'); l.push(x); } save(); return { ...view(), made: x.id };
}
function drop({ id, of }) { const s = state(); if (of) { const t = s.tabs.find((y) => y.id === of); if (t) t.folders = t.folders.filter((f) => f.id !== id); } else s.tabs = s.tabs.filter((t) => t.id !== id); save(); return view(); }
// ---- One email. Its page is served on its own address, without scripts, and without pictures from the internet until asked.
const POLICY = (img) => `default-src 'none'; style-src 'unsafe-inline'; img-src data:${img ? ' https:' : ''}; form-action 'none'; base-uri 'none'${img ? '; upgrade-insecure-requests' : ''}`;
function serve() {
  protocol.handle('mailview', (r) => { const u = new URL(r.url), img = u.searchParams.get('img') === '1', ok = open && u.pathname === '/' + open.token; return new Response(ok ? `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{margin:0;padding:18px 20px;background:#fff;color:#202124;font:14px/1.6 "Segoe UI",Arial,sans-serif;overflow-wrap:break-word}img{max-width:100%}pre{white-space:pre-wrap;font:inherit;margin:0}a{color:#1a56c4}</style></head><body>${open.html}</body></html>` : '', { status: ok ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': POLICY(img), 'Referrer-Policy': 'no-referrer', 'X-DNS-Prefetch-Control': 'off', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' } }); });
}
async function read({ key }) { const x = find(key), m = await M.read(x.id); open = { token: crypto.randomBytes(16).toString('hex'), key, id: x.id, html: m.html, atts: m.atts }; return { key, url: `mailview://m/${open.token}`, from: m.from, to: m.to.map((p) => p.name).slice(0, 6), cc: m.cc.map((p) => p.name).slice(0, 6), subj: m.subj, at: m.at, web: m.web, atts: m.atts.map((a) => ({ name: a.name, size: a.size })) }; }
const SAFE = /\.(pdf|jpe?g|png|gif|webp|heic|txt|csv|docx|xlsx|pptx|ics)$/i, dir = () => path.join(app.getPath('temp'), 'my-assistant-mail');
async function attach({ key, i }) {
  const a = open && open.key === key && open.atts[i]; if (!a) throw new Error('Open the email again first.'); if (!SAFE.test(a.name)) throw new Error('This kind of file is not opened from here, to be safe. Open the email in Gmail if you trust it.'); if (a.size > 30 * MB) throw new Error('This file is over 30 MB. Open the email in Gmail.');
  const d = path.join(dir(), crypto.randomBytes(6).toString('hex')), f = path.join(d, path.basename(a.name.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')).slice(-120)), b = await M.attachment(open.id, a.aid); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, b);
  if (process.platform === 'win32') { try { fs.writeFileSync(f + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n'); } catch (_e) { /* only marks it as from the internet */ } } const e = await shell.openPath(f); if (e) throw new Error(e); return { ok: true };
}
async function web({ key }) { const x = find(key), u = `https://mail.google.com/mail/u/${encodeURIComponent(A.api().email)}/`; await shell.openExternal(u + (x.draft ? `#drafts?compose=${x.id}` : `#all/${x.th}`)); return { ok: true }; }
function init(e) { env = e; box = st = open = undo = null; try { fs.rmSync(dir(), { recursive: true, force: true }); } catch (_e) { /* a file is still open */ } serve(); }
module.exports = { init, check, tick, view, list, act, back, set, tab, drop, read, attach, web, forget, on, reading: () => !!open, close: () => { open = null; }, doneSince: (t) => Object.values(state().done).filter((x) => x > t).length, mails: () => [...mailbox().mails, ...mailbox().drafts] };
