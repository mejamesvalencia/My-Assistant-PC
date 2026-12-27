// Rules of the Personal side: what a typed line means, today's list, the payday plan. No AI, nothing is written here.
const B = require('./daybook'), Dt = require('./dates'), DAY = 86400000;
const peso = (n) => '₱' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 });
const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()), nice = (d, w) => new Date(d).toLocaleDateString('en-AU', { weekday: w || 'short', day: 'numeric', month: 'short' }).replace(',', '');
const STOP = new Set(['the', 'a', 'my', 'bill', 'bills', 'na', 'ang', 'ng', 'sa', 'ko', 'for', 'on', 'already', 'today', 'payment', 'of', 'yung', 'si', 'at', 'and', 'yesterday', 'kahapon', 'kanina', 'bayad', 'php', 'pesos', 'peso']);
const ALIAS = { kuryente: 'electric', electricity: 'electric', meralco: 'electric', tubig: 'water', wifi: 'internet', net: 'internet', upa: 'rent', renta: 'rent', gatas: 'milk', load: 'mobile' };
const parts = (s) => String(s).toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => ALIAS[w] || w);
function amountIn(s) { const m = /(?:₱|php|p(?=\d))?\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(k\b)?/i.exec(s); if (!m) return null; return { n: Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1), rest: (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() }; }
function findBills(q, bills) { const w = parts(q); if (!w.length) return []; const sc = bills.map((b) => { const n = [...parts(b.name), ...parts(b.sub)]; return { b, s: w.filter((x) => n.some((y) => y === x || (x.length > 3 && y.startsWith(x)) || (y.length > 3 && x.startsWith(y)))).length }; }).filter((x) => x.s), top = Math.max(0, ...sc.map((x) => x.s)); return sc.filter((x) => x.s === top).map((x) => x.b); }
// The category used last for the same words, or a category with that name. James can change it before adding.
function guess(note, d) { const w = parts(note); if (!w.length) return ''; const hit = (s) => { const n = parts(s); return w.some((x) => n.includes(x)); }, t = [...(d.tx || [])].sort((a, b) => b.at - a.at).find((x) => x.cat && !/^Recurring ·/.test(x.note) && hit(x.note)); if (t && d.cats.some((c) => c.id === t.cat)) return t.cat; const c = d.cats.find((x) => hit(x.name)); return c ? c.id : ''; }
function read(text, d) {
  const raw = String(text || '').trim().slice(0, 300), s = raw.toLowerCase(), no = (t, x) => ({ kind: 'none', t, s: x }); if (!s) return null;
  if (/^(remind me|ipaalala|paalala)/.test(s) || /\b(shopping|grocery|mamimili|mag-?grocery)\b/.test(s) && !/\d/.test(s)) return no('Reminders go to NoteApp, which is not connected yet.', 'That comes in a later version. Bills and expenses work now.');
  if (/\b(opened|open|binuksan|finished|naubos|ubos)\b/.test(s) && !/\d{2}/.test(s)) return no('Items go to the Inventory App, which is not connected yet.', 'That comes in a later version. Bills and expenses work now.');
  if (!d || d.status !== 'ok') return no('The Budget app is not connected yet.', 'Sign in with Google on Connections first.');
  const paid = /^(?:i\s+|i've\s+)?(?:just\s+)?(?:paid|bayad na(?: ang)?|nabayaran(?: ko)?(?: na)?(?: ang)?|binayaran(?: ko)?(?: na)?(?: ang)?|nagbayad(?: ako)?(?: na)?(?: ng| sa)?)\b\s*(.*)$/.exec(s) || /^(.*?)\s+(?:is\s+)?(?:paid|bayad na)$/.exec(s), a = amountIn(raw);
  if (paid) {
    const l = d.bills.filter((b) => !b.paid), q = paid[1], pa = amountIn(q), m = findBills(pa ? pa.rest : q, l).sort((x, y) => (x.due || Infinity) - (y.due || Infinity));
    if (m.length) { const names = [...new Set(m.map((b) => b.name))]; if (names.length > 1) return { kind: 'which', t: 'Which bill did you pay?', s: '', l: m.slice(0, 6).map((b) => ({ id: b.id, monthId: b.monthId, name: b.name, when: b.when })), amount: pa ? pa.n : null }; return { kind: 'bill', bill: m[0], amount: pa ? pa.n : m[0].amount || '' }; }
    const done = findBills(pa ? pa.rest : q, d.bills.filter((b) => b.paid)); if (done.length) return no(`${done[0].name} is already ticked.`, done[0].month);
    if (!pa) return no('I could not find that bill.', l.length ? 'Unpaid: ' + [...new Set(l.map((b) => b.name))].slice(0, 8).join(', ') + '.' : 'There are no unpaid bills in your Budget app.');
  }
  const sp = /^(?:i\s+)?(?:spent|paid|bought|gumastos(?: ako)?(?: ng)?|bumili(?: ako)?(?: ng)?|gastos|nagbayad(?: ako)?(?: ng)?)\b\s*(.*)$/i.exec(raw), body = sp ? sp[1] : raw, am = amountIn(body);
  if (am && am.n > 0 && (sp || /^\s*(₱|php|p)?\s*[\d,.]+k?\s+\S/i.test(raw))) {
    const ago = /\b(yesterday|kahapon)\b/i.test(body) ? 1 : 0, note = am.rest.replace(/\b(yesterday|kahapon|today|kanina|ngayon)\b/gi, ' ').replace(/^\s*(pesos?|php)\b/i, '').replace(/\b(pesos?|php)\s*$/i, '').replace(/\s+/g, ' ').trim().replace(/^(on|for|sa|ng|para sa|at)\s+/i, '').replace(/\s+(for|worth|on|ng)$/i, '').replace(/^the\s+/i, '').trim();
    return { kind: 'spend', amount: Math.round(am.n * 100) / 100, note: note.charAt(0).toUpperCase() + note.slice(1), ago, cat: guess(note, d) };
  }
  return no('I did not understand that.', 'Try “spent 450 on lunch”, “paid water bill” or “lunch with Kai saturday 12pm”.');
}
const hr = (h) => { const t = Math.round(h * 60), x = Math.floor(t / 60) % 24, m = t % 60; return (x % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (x < 12 ? ' AM' : ' PM'); };
const inDays = (iso, now) => Math.round((new Date(iso + 'T00:00:00') - day0(now)) / DAY);
function nextBirthday(b, now) { for (const y of [now.getFullYear(), now.getFullYear() + 1]) { const n = new Date(y, b.m, 0).getDate(), x = new Date(y, b.m - 1, Math.min(b.d, n)); if (x >= day0(now)) return x; } return null; }
// Everything with a date, for Today's Agenda and Next 7 days.
function dates(me, d, now, ev) {
  const out = (ev || []).map((x) => ({ kind: 'ev', at: x.start || +new Date(x.d + 'T00:00:00'), n: inDays(x.d, now), t: x.n + (x.h != null ? ', ' + hr(x.h) : ''), tag: x.tag || 'Event', ref: x.ref, name: x.n })).filter((x) => x.n >= 0); for (const b of me.birthdays) { const x = nextBirthday(b, now); if (x) out.push({ kind: 'bday', at: +x, n: Math.round((x - day0(now)) / DAY), t: Dt.headline(b, x.getFullYear()), name: b.name, tag: b.kind === 'other' ? 'Date' : b.kind === 'anniversary' ? 'Anniversary' : 'Birthday' }); }
  for (const c of me.counts) { const n = inDays(c.date, now); if (n >= 0) out.push({ kind: 'count', at: +new Date(c.date + 'T00:00:00'), n, t: c.name }); }
  for (const h of B.nextHolidays(now, 6)) { const n = inDays(h.day, now); out.push({ kind: 'hol', at: +new Date(h.day + 'T00:00:00'), n, t: h.t }); }
  if (d && d.status === 'ok') for (const b of d.bills) if (!b.paid && (b.late || (b.days !== null && b.days >= 0))) out.push({ kind: 'bill', at: b.due || 0, n: b.late ? -1 : b.days, late: b.late, t: b.name, b });
  const p = payday(me.paydays, now); if (p) out.push({ kind: 'pay', at: +p, n: Math.round((p - day0(now)) / DAY), t: 'Payday' }); return out.sort((a, b) => a.at - b.at);
}
function agenda(me, d, now, ev) { return dates(me, d, now, ev).filter((x) => x.n <= 0 && x.kind !== 'hol').map((x) => (x.kind === 'bday' && x.tag !== 'Date' ? `Greet ${x.name}` : x.kind === 'bill' ? `Pay ${x.t}${x.late ? `, ${x.b.when.toLowerCase()}` : ', due today'}` : x.t)); }
function week(me, d, now, ev) { const m = new Map(); for (const x of dates(me, d, now, ev)) { if (x.n < 0 || x.n > 7) continue; const k = x.n; if (!m.has(k)) m.set(k, []); m.get(k).push(x.kind === 'bill' ? `${x.t} due` : x.t); } return [...m].sort((a, b) => a[0] - b[0]).map(([n, l]) => ({ d: n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : nice(+day0(now) + n * DAY + 3600000), t: l.join('. ') })); }
function payday(l, now) { if (!l || !l.length) return null; const c = []; for (const k of [0, 1]) for (const p of l) { const n = new Date(now.getFullYear(), now.getMonth() + k + 1, 0).getDate(); c.push(new Date(now.getFullYear(), now.getMonth() + k, Math.min(p, n))); } return c.filter((x) => x >= day0(now)).sort((a, b) => a - b)[0] || null; }
function plan(me, d, now) {
  if (!me.paydays.length) return { none: true, t: 'Set your paydays in Settings to see this.' }; let p = payday(me.paydays, now); const today = +p === +day0(now), a = today ? 'Today is payday. ' : '';
  if (today) p = payday(me.paydays, new Date(+p + DAY + 3600000)); if (!d || d.status !== 'ok') return { t: `${a}Next payday is ${nice(p, 'long')}.` };
  const l = d.bills.filter((b) => !b.paid && (b.late || (b.due && b.due < +p) || (!b.due && b.monthId === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`))), sum = l.reduce((x, b) => x + b.amount, 0), q = l.filter((b) => !b.amount).length, after = d.bills.filter((b) => !b.paid && b.due && b.due >= +p).sort((x, y) => x.due - y.due)[0];
  return { t: `${a}Next payday is ${nice(p, 'long')}. ` + (l.length ? `Set aside ${peso(sum)} for the ${l.length === 1 ? 'bill' : l.length + ' bills'} before then${q ? `, plus ${q} with no amount yet` : ''}.` : 'All bills before then are paid.') + (after ? ` After it: ${after.name}${after.amount ? ', ' + peso(after.amount) : ''}, on ${nice(after.due)}.` : '') };
}
const counts = (me, now) => me.counts.map((c) => ({ name: c.name, n: inDays(c.date, now) })).filter((c) => c.n >= 0).sort((a, b) => a.n - b.n).slice(0, 5);
// One summary a day, Personal only.
function summary(d) { const l = d.bills.filter((b) => !b.paid && (b.late || (b.days !== null && b.days <= 3))), late = l.filter((b) => b.late), soon = l.filter((b) => !b.late); if (!l.length) return null; const f = (x) => x.slice(0, 3).map((b) => b.name).join(', ') + (x.length > 3 ? ` and ${x.length - 3} more` : ''); return { title: `${l.length} ${l.length === 1 ? 'bill needs' : 'bills need'} you`, body: [late.length ? 'Overdue: ' + f(late) : '', soon.length ? 'Due in 3 days: ' + f(soon) : ''].filter(Boolean).join('\n') }; }
module.exports = { findBills, read, agenda, week, plan, payday, counts, summary, dates, guess, peso, nice, amountIn };
