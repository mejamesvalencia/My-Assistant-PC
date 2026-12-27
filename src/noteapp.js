// NoteApp's birthdays, reminders, events and schedules. Read from its code on 27 Dec 2026 (BirthdayData.kt, ReminderData.kt, DashboardData.kt, Family.kt).
// It uses the same Firebase project and the same families as the Budget app. Only addBirthday() writes, and it writes exactly what NoteApp itself writes.
const X = require('./fire'), A = require('./gauth'), C = require('./calend');
const KEEP = 10 * 60000, KINDS = ['birthday', 'anniversary', 'other'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let last = null, busy = null;
const forget = () => { last = null; busy = null; }, day0 = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }, lastDay = (y, m) => new Date(y, m + 1, 0).getDate(), ms = (v) => (v instanceof Date ? v.getTime() : 0), int = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : d);
function bday(b, side) { return { id: b.id, side, name: String(b.name || '').trim(), nick: String(b.nickname || '').trim(), m: Math.min(12, Math.max(1, int(b.month, 1))), d: Math.min(31, Math.max(1, int(b.day, 1))), y: int(b.year, 0), kind: KINDS.includes(b.kind) ? b.kind : 'birthday' }; }
function rem(r, side, uid) { return { id: r.id, side, t: String(r.title || '').trim() || 'No title', kind: ['event', 'schedule'].includes(r.kind) ? r.kind : 'reminder', due: ms(r.dueAt), end: ms(r.endAt), repeat: r.repeat || 'none', every: Math.max(1, int(r.every, 1)), day: int(r.repeatDay, 0), allDay: r.allDay === true, loc: String(r.location || '').trim(), who: r.forUid && r.forUid !== uid ? String(r.forName || '').trim() || 'someone else' : '' }; }
async function load(fresh) {
  const u = A.user(); if (!u) return { status: 'off' }; if (!fresh && last && last.uid === u.uid && Date.now() - last.at < KEEP) return last; if (busy && busy.uid === u.uid) return busy.p;
  const p = (async () => {
    const me = await X.get('users/' + u.uid), hid = (me && me.householdId) || '', sides = [['personal', 'users/' + u.uid], ...(hid ? [['family', 'households/' + hid]] : [])];
    const got = await Promise.all(sides.map(async ([side, at]) => { const [b, r] = await Promise.all([X.query(at, 'noteBirthdays', [['deleted', 'EQUAL', false]]), X.query(at, 'noteReminders', [['deleted', 'EQUAL', false], ['done', 'EQUAL', false]])]); return { b: b.docs.filter((x) => x.inVault !== true && x.deleted !== true && (x.name || x.nickname)).map((x) => bday(x, side)), r: r.docs.filter((x) => x.inVault !== true && x.deleted !== true && x.done !== true && x.trigger !== 'place' && x.dueAt instanceof Date).map((x) => rem(x, side, u.uid)) }; }));
    const v = { status: 'ok', uid: u.uid, hid, at: Date.now(), birthdays: got.flatMap((x) => x.b), rems: got.flatMap((x) => x.r) }; if (A.user() && A.user().uid === u.uid) last = v; return v;
  })(); busy = { uid: u.uid, p }; try { return await p; } finally { if (busy && busy.p === p) busy = null; }
}
const peek = () => { const u = A.user(); return u && last && last.uid === u.uid ? last : null; };
// ---- Repeats, the same as ReminderTime in NoteApp.
const has = (bits, wd) => (bits & (1 << (wd + 1))) !== 0; // NoteApp counts Sunday as bit 1
function step(r, t, anchor) {
  const d = new Date(t), n = r.every, add = (k) => d.setDate(d.getDate() + k), month = (k) => { d.setDate(1); d.setMonth(d.getMonth() + k); d.setDate(Math.min(anchor, lastDay(d.getFullYear(), d.getMonth()))); };
  if (r.repeat === 'daily') add(n); else if (r.repeat === 'weekly') add(7 * n); else if (r.repeat === 'weekdays') do add(1); while (d.getDay() === 0 || d.getDay() === 6);
  else if (r.repeat === 'days') { if (!(r.day & 0xfe)) return Infinity; do add(1); while (!has(r.day, d.getDay())); } else if (r.repeat === 'monthly') month(n); else if (r.repeat === 'yearly') month(12 * n); else return Infinity; return d.getTime();
}
// Every start from "from" until before "to". A schedule stops after its last day.
function times(r, from, to, max = 400) {
  const stop = r.kind === 'schedule' && r.end ? Math.min(to, +new Date(day0(r.end).getTime() + 26 * 3600000).setHours(0, 0, 0, 0)) : to, a = r.day >= 1 && r.day <= 31 && r.repeat !== 'days' ? r.day : new Date(r.due).getDate(), out = [];
  for (let t = r.due, n = 0; t < stop && n < 20000 && out.length < max; t = step(r, t, a), n++) if (t >= from) out.push(t); return out;
}
const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'), clock = (t) => { const d = new Date(t); return C.hr(d.getHours() + d.getMinutes() / 60); };
function repeats(r) {
  const n = r.every, d = new Date(r.due); if (r.repeat === 'daily') return n === 1 ? 'Every day' : `Every ${n} days`; if (r.repeat === 'weekdays') return 'Every weekday'; if (r.repeat === 'weekly') return n === 1 ? `Every ${WD[d.getDay()]}` : `Every ${n} weeks on ${WD[d.getDay()]}`;
  if (r.repeat === 'monthly') { const x = 'on the ' + ord(r.day >= 1 && r.day <= 31 ? r.day : d.getDate()); return n === 1 ? `Every month ${x}` : `Every ${n} months ${x}`; } if (r.repeat === 'yearly') return n === 1 ? 'Every year' : `Every ${n} years`;
  if (r.repeat === 'days') { const l = [1, 2, 3, 4, 5, 6, 0].filter((x) => has(r.day, x)); return l.length === 7 ? 'Every day' : l.map((x) => WD[x]).join(', '); } return '';
}
const NAME = { event: 'Event', schedule: 'Schedule', reminder: 'Reminder' }, from = (side) => 'NoteApp, ' + side;
// Calendar lines of these days (a and b are days, both included).
function items(v, a, b) {
  const out = [], lo = +C.at(a), hi = +C.at(C.plus(b, 1)); for (const r of v.rems) {
    const len = r.kind === 'event' && r.end > r.due ? r.end - r.due : 0, w = [`${from(r.side)}. ${NAME[r.kind]}`, repeats(r), r.loc, r.who ? 'For ' + r.who : ''].filter(Boolean).join('. ');
    for (const t of times(r, lo - len - 864e5, hi)) {
      const s = new Date(t), first = C.iso(s), f = new Date(len ? t + len : t), z = r.allDay || !len ? C.iso(f) : C.iso(new Date(+f - 1)), hh = (x) => x.getHours() + x.getMinutes() / 60; for (let d = first, i = 0; d <= z && i < 60; d = C.plus(d, 1), i++) { if (d < a || d > b) continue;
        out.push({ id: `n${r.id}|${d}`, ref: 'n:' + r.id, k: 'note', d, n: r.t, w, tag: NAME[r.kind], rem: r.kind !== 'event', often: ['daily', 'weekdays'].includes(r.repeat) || (r.repeat === 'days' && repeats(r) === 'Every day'), other: !!r.who, start: t, first: d === first, ...(r.allDay ? {} : { h: d === first ? hh(s) : 0, ...(len ? { e: d === C.iso(f) ? hh(f) : 24 } : {}) }) }); }
    }
  } return out;
}
// The name NoteApp shows for this person: the family name, or the start of the email.
async function myName(u, hid) { if (hid) { const n = await X.get(`households/${hid}/nicknames/${u.uid}`).catch(() => null); if (n && String(n.name || '').trim()) return String(n.name); } const s = String(u.email || '').split('@')[0]; return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Family member'; }
const same = (a, b) => String(a).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') === String(b).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
async function addBirthday({ name, m, d, y, kind, side }) {
  const v = await load(true), u = A.user(); if (v.status !== 'ok') throw new Error('NoteApp is not connected. Sign in with Google on Connections.'); if (side === 'family' && !v.hid) throw new Error('This Google account is not in a family. Choose Personal.'); if (!['family', 'personal'].includes(side) || !['birthday', 'anniversary'].includes(kind)) throw new Error('Choose where to save it.');
  if (v.birthdays.some((b) => b.side === side && b.m === m && b.d === d && (same(b.name, name) || (b.nick && same(b.nick, name))))) throw new Error(`${name} is already in NoteApp on this date.`);
  const by = await myName(u, v.hid), now = new Date(), id = X.newId(), base = side === 'family' ? 'households/' + v.hid : 'users/' + u.uid, P = `${base}/noteBirthdays/${id}`, w = [
    X.add(P, { name, nickname: '', month: m, day: d, year: y, kind, gifts: '', weekBefore: false, scope: side, ownerUid: u.uid, ownerName: by, createdAt: now, updatedAt: now, updatedByName: by, deleted: false, deletedAt: null, inVault: false, contactKey: '', tags: [], schemaVersion: 1 }), X.add(`${P}/history/${X.newId()}`, { text: 'added this', byUid: u.uid, byName: by, at: now })];
  if (side === 'family') w.push(X.add(`${base}/noteActivity/${X.newId()}`, { text: 'added this', kind: 'birthday', refId: id, title: name, byUid: u.uid, byName: by, at: now }));
  await X.commit(w); if (last && last.uid === u.uid) last.birthdays.push({ id, side, name, nick: '', m, d, y, kind }); return { id, side };
}
// ---- Shopping lists: read from ChecklistData.kt on 27 Dec 2026. Adding one line, making one list and taking back a line just added write exactly what NoteApp writes
// (addItems, createList, removeItems, logTo), with its history line and, for family, its activity line. Nothing else in a list is ever changed.
const baseOf = (v, u, side) => { if (side === 'family') { if (!v.hid) throw new Error('This Google account is not in a family. Choose a Personal list.'); return 'households/' + v.hid; } if (side !== 'personal') throw new Error('Choose a list.'); return 'users/' + u.uid; };
async function who() { const v = await load(), u = A.user(); if (v.status !== 'ok') throw new Error('NoteApp is not connected. Sign in with Google on Connections.'); return { v, u, by: await myName(u, v.hid) }; }
async function lists() {
  const v = await load(), u = A.user(); if (v.status !== 'ok') return []; const got = await Promise.all(['family', 'personal'].filter((x) => x === 'personal' || v.hid).map(async (side) => (await X.query(baseOf(v, u, side), 'noteChecklists', [['deleted', 'EQUAL', false]])).docs.filter((x) => x.archived !== true && x.inVault !== true && x.deleted !== true).map((x) => ({ side, id: x.id, title: String(x.title || 'Untitled list'), left: int(x.uncheckedCount, 0), at: ms(x.updatedAt) }))));
  const shop = (x) => /shop|grocer|to ?buy|bibilhin|mamili|palengke/i.test(x.title); return got.flat().map((x) => ({ ...x, shop: shop(x) })).sort((a, b) => b.shop - a.shop || (a.side === 'family' ? 0 : 1) - (b.side === 'family' ? 0 : 1) || b.at - a.at);
}
const line = (name, order, u, by, now) => ({ name, checked: false, checkedByUid: null, checkedByName: null, checkedAt: null, checkedFrom: null, purchase: null, order: X.dbl(order), createdByUid: u.uid, createdByName: by, createdAt: now, updatedAt: now, deleted: false, inventoryItemId: null, inventoryReason: null, inventoryReasonBy: null, checkHistory: [], dueDate: null, assignedToUid: null, assignedToName: null, schemaVersion: 1 });
const logs = (base, L, title, text, u, by, now, side) => [X.add(`${L}/history/${X.newId()}`, { text, byUid: u.uid, byName: by, at: now }), ...(side === 'family' ? [X.add(`${base}/noteActivity/${X.newId()}`, { text, kind: 'checklist', refId: L.split('/').pop(), title, byUid: u.uid, byName: by, at: now })] : [])];
async function shopAdd({ side, id, name }) {
  const { v, u, by } = await who(), base = baseOf(v, u, side), now = new Date(), nm = String(name).trim().slice(0, 120); if (id && /\//.test(id)) throw new Error('Unknown list.');
  if (!id) { const nid = X.newId(), L = `${base}/noteChecklists/${nid}`, title = 'Shopping list', it = X.newId(); await X.commit([X.add(L, { title, scope: side, ownerUid: u.uid, ownerName: by, createdAt: now, updatedAt: now, updatedByName: by, itemCount: 1, uncheckedCount: 1, archived: false, inVault: false, deleted: false, deletedAt: null, carriedOverTo: null, copiedFromChecklistId: null, copiedFromTitle: null, source: 'note', pinned: false, sortMode: 'order', checkedMode: 'done', tab: null, favorite: false, tags: [], monthly: false, month: null, subtitle: '', schemaVersion: 1 }), X.add(`${L}/items/${it}`, line(nm, 1, u, by, now)), ...logs(base, L, title, 'created this', u, by, now, side)]); return { side, id: nid, title, item: it }; }
  const L = `${base}/noteChecklists/${id}`, [d, l] = await Promise.all([X.get(L), X.list(L + '/items')]); if (!d || d.deleted === true || d.archived === true || d.inVault === true) { const e = new Error('That list was deleted or archived in NoteApp. Choose another one.'); e.code = 'gone'; throw e; } const title = String(d.title || 'Untitled list');
  if (l.some((x) => x.deleted !== true && x.checked !== true && same(x.name, nm))) return { side, id, title, item: '', there: true }; const it = X.newId(), top = Math.max(0, ...l.map((x) => Number(x.order) || 0));
  await X.commit([X.add(`${L}/items/${it}`, line(nm, top + 1, u, by, now)), X.more(X.update(L, { updatedAt: now, updatedByName: by }), { itemCount: 1, uncheckedCount: 1 }), ...logs(base, L, title, `added ${nm}`, u, by, now, side)]); return { side, id, title, item: it };
}
async function shopUndo({ side, id, item }) {
  const { v, u, by } = await who(), base = baseOf(v, u, side), L = `${base}/noteChecklists/${id}`, P = `${L}/items/${item}`, now = new Date(), [d, x] = await Promise.all([X.get(L), X.get(P)]); if (!d || !x || x.deleted === true) return;
  await X.commit([X.update(P, { deleted: true, updatedAt: now }, { at: x._update }), X.more(X.update(L, { updatedAt: now, updatedByName: by }), { itemCount: -1, uncheckedCount: x.checked === true ? 0 : -1 }), ...logs(base, L, String(d.title || 'Untitled list'), `removed ${x.name}`, u, by, now, side)]);
}
// ---- A new reminder, exactly like ReminderRepository.create in ReminderData.kt (read 27 Dec 2026). Taking it back is NoteApp's own delete.
// NoteApp has no "kind" field on a normal reminder, so it is not written either.
async function addReminder({ title, due, repeat = 'none', side }) {
  const { v, u, by } = await who(), base = baseOf(v, u, side), now = new Date(), id = X.newId(), P = `${base}/noteReminders/${id}`, t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200), d = new Date(due); if (!t) throw new Error('Type what the reminder is.'); if (isNaN(d)) throw new Error('Choose the day and the time.'); if (!['none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly'].includes(repeat)) throw new Error('Unknown repeat.');
  const text = 'created this', w = [X.add(P, { title: t, notes: '', dueAt: d, repeat, every: 1, repeatDay: ['monthly', 'yearly'].includes(repeat) ? d.getDate() : 0, alert: 'notify', forUid: '', forName: '', linkKind: '', linkId: '', linkTitle: '', trigger: 'time', placeName: '', placeAddress: '', lat: X.dbl(0), lng: X.dbl(0), radius: 300, placeWhen: 'arrive', placeOnce: false, scope: side, ownerUid: u.uid, ownerName: by, createdAt: now, updatedAt: now, updatedByName: by, done: false, doneAt: null, doneByName: '', deleted: false, deletedAt: null, inVault: false, pinned: false, tags: [], schemaVersion: 1 }), ...remLog(base, P, id, t, text, u, by, now, side)];
  await X.commit(w); forget(); return { id, side, title: t, due: +d };
}
const remLog = (base, P, id, title, text, u, by, now, side) => [X.add(`${P}/history/${X.newId()}`, { text, byUid: u.uid, byName: by, at: now }), ...(side === 'family' ? [X.add(`${base}/noteActivity/${X.newId()}`, { text, kind: 'reminder', refId: id, title, byUid: u.uid, byName: by, at: now })] : [])];
async function dropReminder({ id, side }) { const { v, u, by } = await who(), base = baseOf(v, u, side), P = `${base}/noteReminders/${id}`, now = new Date(), r = await X.get(P); if (!r || r.deleted === true) return; await X.commit([X.update(P, { deleted: true, deletedAt: now, updatedAt: now, updatedByName: by }, { at: r._update }), ...remLog(base, P, id, String(r.title || ''), 'deleted this', u, by, now, side)]); forget(); }
module.exports = { addReminder, dropReminder, lists, shopAdd, shopUndo, load, peek, forget, items, times, repeats, addBirthday, ord, clock, from, NAME, same };
