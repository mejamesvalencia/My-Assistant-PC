// Bills and budget from James's Budget app. Read from its code on 26 Dec 2026 (Recurringrepository.kt, BudgetRepository.kt, MemberAccess.kt).
// Ticking a bill here writes exactly what the Budget app writes: the tick, the expense (by its own "Record as an expense" setting), the Bills fund and its activity line.
const X = require('./fire'), A = require('./gauth');
const RECUR = 'recurring-expenses', DAY = 86400000;
let last = null, mine = new Map();
const pad = (n) => String(n).padStart(2, '0'), key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const days = (d, now) => Math.round((day0(d) - day0(now)) / DAY);
const money = (n) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\.00$/, '');
const short = (email) => { const s = String(email).split('@')[0]; return s.charAt(0).toUpperCase() + s.slice(1); };
function period(now, reset) { const r = Math.min(28, Math.max(1, Number(reset) || 1)), s = new Date(now.getFullYear(), now.getMonth() - (now.getDate() < r ? 1 : 0), r); return { start: s, end: new Date(s.getFullYear(), s.getMonth() + 1, r) }; }
const mode = (r) => (r.budgetMode && r.budgetMode !== 'off' ? 'always' : r.recordMode || 'ask');
function forget() { last = null; mine = new Map(); }
async function load(fresh, now = new Date()) {
  const u = A.user(); if (!u) return { status: 'off' }; if (!fresh && last && last.uid === u.uid && now - last.at < 5 * 60000 && last.day === key(now) + now.getDate()) return last;
  const me = await X.get('users/' + u.uid), hid = (me && me.householdId) || ''; if (!hid) return { status: 'nobudget', email: u.email };
  const H = 'households/' + hid, [house, bs, rs, cats, months] = await Promise.all([X.get(H), X.get(H + '/settings/budget'), X.get(H + '/settings/recurring'), X.list(H + '/categories'), X.list(H + '/recurringMonths')]);
  const host = u.uid === hid || (house && house.hostUid === u.uid), acc = host ? null : (await X.get(`${H}/memberAccess/${u.uid}`)) || {}, like = host || !!acc.coHost, can = { tick: like || (!acc.viewOnly && acc.tick !== false), add: like || (!acc.viewOnly && acc.canAdd !== false) };
  const next = key(new Date(now.getFullYear(), now.getMonth() + 1, 1)), open = months.filter((m) => m.archived !== true && m.id <= next), p = period(now, bs && bs.resetDay), from = new Date(Math.min(p.start, day0(now) - 7 * DAY));
  const [items, tx] = await Promise.all([Promise.all(open.map((m) => X.list(`${H}/recurringMonths/${m.id}/items`))), X.query(H, 'transactions', [['createdAt', 'GREATER_THAN_OR_EQUAL', from]])]);
  const bills = open.flatMap((m, i) => items[i].map((b) => bill(m, b, now))), tl = tx.docs.filter((t) => !t.budgetId && t.createdAt instanceof Date), inP = tl.filter((t) => t.createdAt >= p.start && t.createdAt < p.end);
  last = { status: 'ok', uid: u.uid, email: u.email, hid, at: now.getTime(), day: key(now) + now.getDate(), can, mode: mode(rs || {}), inBudget: !!(rs && rs.budgetMode && rs.budgetMode !== 'off'), cats: cats.filter((c) => !c.budgetId).map((c) => ({ id: c.id, name: c.name || '' })), bills,
    month: months.some((m) => m.id === key(now)), total: (bs && Number(bs.totalBudget)) || 0, spent: inP.reduce((a, t) => a + (Number(t.amount) || 0), 0), period: { start: p.start.getTime(), end: p.end.getTime() }, tx: tl.map((t) => ({ id: t.id, amount: Number(t.amount) || 0, note: t.note || '', cat: t.categoryId || '', sub: t.subcategoryName || '', at: t.createdAt.getTime() })) };
  return last;
}
function bill(m, b, now) {
  const due = b.dueAt instanceof Date ? b.dueAt : null, d = due ? days(due, now) : null, old = !due && m.id < key(now), mon = String(m.label || m.id).replace(/ \d{4}$/, '');
  return { id: b.id, monthId: m.id, month: m.label || m.id, name: b.name || 'No name', sub: b.subtitle || '', amount: Number(b.amount) || 0, fixed: b.fixed !== false, needs: b.fixed === false && !(Number(b.amount) > 0), due: due ? due.getTime() : null, days: d, late: d !== null ? d < 0 : old, paid: b.checked === true, paidAt: b.checkedAt instanceof Date ? b.checkedAt.getTime() : null, by: b.checkedByEmail || '',
    when: d === null ? (old ? 'Left from ' + mon : m.id > key(now) ? 'For ' + mon : 'No set day') : d < -1 ? `${-d} days overdue` : d === -1 ? '1 day overdue' : d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : 'Due ' + due.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') };
}
const order = (a, b) => (a.due || (a.late ? 0 : Infinity)) - (b.due || (b.late ? 0 : Infinity)) || a.name.localeCompare(b.name);
const near = (b) => b.late || b.monthId <= key(new Date()) || (b.days !== null && b.days <= 14); // next month's bills show from 14 days before
const unpaid = (d) => d.bills.filter((b) => !b.paid && near(b)).sort(order);
const view = (d) => (d.status !== 'ok' ? d : { status: 'ok', email: d.email, at: d.at, can: d.can, mode: d.mode, month: d.month, cats: d.cats, total: d.total, spent: d.spent, period: d.period, unpaid: unpaid(d), paid: d.bills.filter((b) => b.paid && (b.monthId === key(new Date()) || mine.has(b.monthId + '/' + b.id))).sort((a, b) => (b.paidAt || 0) - (a.paidAt || 0)).map((b) => ({ ...b, undo: mine.has(b.monthId + '/' + b.id) })), week: { paid: d.bills.filter((b) => b.paidAt && b.paidAt > Date.now() - 7 * DAY).length, tx: d.tx.filter((t) => t.at > Date.now() - 7 * DAY).length } });
const amountOf = (v) => { const n = Math.round(Number(String(v).replace(/[₱,\s]/g, '')) * 100) / 100; if (!(n > 0) || n > 1e9) throw new Error('Type an amount above 0.'); return n; };
const log = (H, u, text, now) => X.set(`${H}/recurringActivity/${X.newId()}`, { text, byEmail: u.email, createdAt: now });
async function ready(right) { const d = await load(true), u = A.user(); if (d.status !== 'ok') throw new Error('The Budget app is not connected.'); if (!d.can[right]) throw new Error('Your access in the Budget app does not include this. Ask the host.'); return { d, u, H: 'households/' + d.hid }; }
async function pay({ monthId, id, amount, record }) {
  if (!/^\d{4}-\d\d$/.test(String(monthId)) || !id || /\//.test(id)) throw new Error('Unknown bill.'); const { d, u, H } = await ready('tick'), P = `${H}/recurringMonths/${monthId}/items/${id}`;
  const [it, m] = await Promise.all([X.get(P), X.get(`${H}/recurringMonths/${monthId}`)]); if (!it || !m) throw new Error('This bill is no longer in the checklist.'); if (it.checked === true) { last = null; throw new Error(`${it.name} was already ticked${it.checkedByEmail ? ' by ' + short(it.checkedByEmail) : ''}.`); }
  const now = new Date(), who = short(u.email), rec = d.mode === 'always' || (d.mode === 'ask' && record !== false), was = Number(it.amount) || 0, given = amount === undefined || amount === '' ? was : amountOf(amount); if (!(given > 0) && (rec || it.fixed === false)) throw new Error('Type the amount of this bill first.');
  const amt = rec || it.fixed === false ? given : was; let t = null, balance = 0;
  if (it.templateId) { const [a, f] = await Promise.all([X.get(`${H}/recurringTemplate/${it.templateId}`), X.query(H, 'billsFund', [['templateId', 'EQUAL', it.templateId]])]); t = a; balance = f.docs.reduce((x, y) => x + (Number(y.amount) || 0), 0); }
  const fund = !!(t && t.fundOn), draw = fund ? Math.max(0, Math.min(Math.max(0, balance), amt)) : 0, bk = it.templateId && id.startsWith(it.templateId + '-') ? id.slice(it.templateId.length + 1) : monthId, entry = () => ({ templateId: it.templateId, name: t.name || '', type: 'paid', amount: X.dbl(-draw), key: bk, date: now }), w = []; let txId = '';
  if (rec) {
    const c = d.cats.find((x) => x.id === it.categoryId) || (d.inBudget && d.cats.find((x) => x.id === RECUR)) || { id: '', name: '' }; txId = X.newId();
    if (fund) w.push(X.set(`${H}/billsFund/paid-${txId}`, entry()));
    w.push(X.add(`${H}/transactions/${txId}`, { amount: X.dbl(amt - draw), categoryId: c.id, categoryName: c.name, subcategoryName: c.id === (it.categoryId || '') ? it.subcategoryName || '' : '', forNames: [], note: `Recurring · ${it.name} (${m.label})${draw > 0 ? ` · ${money(draw)} from Bills fund` : ''}`, budgetId: '', budgetName: '', createdByUid: u.uid, createdByEmail: u.email, createdAt: now }));
    w.push(X.update(P, { checked: true, checkedByEmail: u.email, checkedAt: now, transactionId: txId, amount: X.dbl(amt) }, { at: it._update }), log(H, u, `${who} checked ${it.name} and recorded ${money(amt)} · ${m.label}`, now));
  } else {
    if (amt !== was) w.push(log(H, u, `Value of ${it.name} set to ${money(amt)} · ${m.label}`, now)); if (fund) w.push(X.set(`${H}/billsFund/paid-row-${monthId}-${id}`, entry()));
    w.push(X.update(P, { checked: true, checkedByEmail: u.email, checkedAt: now, ...(amt !== was ? { amount: X.dbl(amt) } : {}) }, { at: it._update }), log(H, u, `${who} checked ${it.name} · ${m.label}`, now));
  }
  await X.commit(w); mine.set(monthId + '/' + id, true); last = null; return { ok: true, text: `${it.name} marked paid in the Budget app${rec ? `, and ₱${money(amt - draw)} added as an expense` : ''}${draw > 0 ? ` (₱${money(draw)} from the Bills fund)` : ''}.` };
}
async function unpay({ monthId, id }) {
  if (!mine.has(monthId + '/' + id)) throw new Error('Only a bill ticked here just now can be undone here. Use the Budget app.'); const { u, H } = await ready('tick'), P = `${H}/recurringMonths/${monthId}/items/${id}`, [it, m] = await Promise.all([X.get(P), X.get(`${H}/recurringMonths/${monthId}`)]);
  if (!it || !m) throw new Error('This bill is no longer in the checklist.'); if (it.checked !== true) { mine.delete(monthId + '/' + id); last = null; throw new Error(`${it.name} is already unticked.`); } const now = new Date();
  const w = [X.update(P, { checked: false, checkedByEmail: '', transactionId: '' }, { drop: ['checkedAt'], at: it._update }), X.del(`${H}/billsFund/paid-row-${monthId}-${id}`)]; if (it.transactionId) w.push(X.del(`${H}/transactions/${it.transactionId}`), X.del(`${H}/billsFund/paid-${it.transactionId}`)); w.push(log(H, u, `${short(u.email)} unchecked ${it.name} · ${m.label}`, now));
  await X.commit(w); mine.delete(monthId + '/' + id); last = null; return { ok: true, text: `${it.name} is unpaid again${it.transactionId ? ', and its expense was removed' : ''}.` };
}
// The same double check as the Budget app: same amount and category on the same day asks first.
async function spend({ amount, note, cat, ago, sure }) {
  const { d, u, H } = await ready('add'), n = amountOf(amount), c = d.cats.find((x) => x.id === cat) || { id: '', name: '' }, at = new Date(Date.now() - (ago === 1 ? DAY : 0)), text = String(note || '').trim().slice(0, 200);
  if (!sure && d.tx.some((t) => Math.abs(t.amount - n) < 0.005 && t.cat === c.id && day0(new Date(t.at)).getTime() === day0(at).getTime())) return { again: true, text: `₱${money(n)} in ${c.name || 'Unallocated'} was already added that day. Add it again?` };
  const id = X.newId(); await X.commit([X.add(`${H}/transactions/${id}`, { amount: X.dbl(n), categoryId: c.id, categoryName: c.name, subcategoryName: '', forNames: [], note: text, budgetId: '', budgetName: '', createdByUid: u.uid, createdByEmail: u.email, createdAt: at })]);
  last = null; spent = id; made.add(id); return { ok: true, id, text: `₱${money(n)}${text ? ', ' + text + ',' : ''} added to the Budget app under ${c.name || 'Unallocated'}.` };
}
let spent = ''; const made = new Set(); // only what was added here since the app was opened
async function unspend(o) { const id = (o && o.id) || spent; if (!id || !made.has(id)) throw new Error('There is nothing to undo.'); const { H } = await ready('add'); await X.commit([X.del(`${H}/transactions/${id}`)]); made.delete(id); if (spent === id) spent = ''; last = null; return { ok: true, text: 'The expense was removed.' }; }
// Expenses from a day on, for questions such as "how much did I spend on food last month".
async function since(from) { const d = await load(); if (d.status !== 'ok') return null; const r = await X.query('households/' + d.hid, 'transactions', [['createdAt', 'GREATER_THAN_OR_EQUAL', from]]); return r.docs.filter((t) => !t.budgetId && t.createdAt instanceof Date).map((t) => ({ amount: Number(t.amount) || 0, note: t.note || '', cat: t.categoryId || '', catName: t.categoryName || '', sub: t.subcategoryName || '', at: t.createdAt.getTime() })); }
module.exports = { since, peek: () => (last && last.status === 'ok' ? last : null), load, view, unpaid, pay, unpay, spend, unspend, forget, period, days, money, key };
