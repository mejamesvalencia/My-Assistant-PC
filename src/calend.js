// Calendar rules: what a typed event means, what is on each day, overlaps, Plan my day. No AI; nothing is read or written here.
const B = require('./daybook'), H = require('./home');
const DAY = 86400000, iso = B.iso, at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }, plus = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], isDay = (s) => /^\d{4}-\d\d-\d\d$/.test(String(s || '')) && iso(at(s)) === s;
const hr = (h) => { const t = Math.round(h * 60), x = Math.floor(t / 60) % 24, m = t % 60; return (x % 12 || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (x < 12 ? ' AM' : ' PM'); };
const nice = (s) => at(s).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', ''), long = (t) => new Date(t).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
// ---- Typing: "lunch with Kai saturday 12pm", "gupit bukas 3pm", "meeting 9 jan 2-3:30pm", "dentista sa lunes alas tres ng hapon"
const DAYS = ['sunday|sun|linggo', 'monday|mon|lunes', 'tuesday|tues|tue|martes', 'wednesday|wed|miyerkules|miyerkoles', 'thursday|thurs|thu|huwebes', 'friday|fri|biyernes', 'saturday|sat|sabado'], TAG = ['una', 'dos', 'tres', 'kwatro', 'singko', 'sais', 'siyete', 'otso', 'nuwebe', 'diyes', 'onse', 'dose'];
function read(text, now = new Date()) {
  let t = ' ' + String(text || '').replace(/\s+/g, ' ').trim().slice(0, 200) + ' ', d = null, h = null, e = null; const today = iso(now), no = (a, s) => ({ ok: false, t: a, s }); if (!t.trim()) return null;
  const take = (re) => { const m = re.exec(t); if (m) t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length); return m; }; let m;
  take(/^\s*(?:please\s+)?(?:add|schedule|put|remind me(?: to| about)?|ipaalala(?: mo)?(?: sa akin)?(?: na| ang)?|paalala(?: sa)?)\s/i);
  // time first, so "9 jan 3pm" and "jan 9 at 3" do not mix
  const AP = '(am|pm|a\\.m\\.|p\\.m\\.|(?:ng |sa )?(?:umaga|tanghali|hapon|gabi))', to24 = (x, mi, ap) => { x = Number(x); mi = Number(mi || 0) / 60; if (!ap) return x + mi; const a = ap.toLowerCase(), am = /^a|umaga/.test(a); if (x > 12) return x + mi; return (x % 12) + (am || (/gabi/.test(a) && x === 12) ? 0 : 12) + mi; };
  if ((m = take(new RegExp(`\\s(?:from |between |at |ng |mula )?(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)?\\s?(?:-|–|to|until|till|and|hanggang)\\s?(\\d{1,2})(?::([0-5]\\d))?\\s?${AP}(?=[\\s,.])`, 'i'))) && +m[1] <= 24 && +m[4] <= 24) { e = to24(m[4], m[5], m[6]); h = m[3] ? to24(m[1], m[2], m[3]) : to24(m[1], m[2], m[6]); if (!m[3] && h >= e) h -= 12; if (h < 0) h += 24; }
  else if ((m = take(new RegExp(`\\s(?:at |@ ?|by |around |ng |mga )?(\\d{1,2})(?::([0-5]\\d))?\\s?${AP}(?=[\\s,.])`, 'i')))) h = +m[1] <= 24 && +m[1] > 0 ? to24(m[1], m[2], m[3]) : null;
  else if ((m = take(new RegExp(`\\s(?:sa |ng |mga )?alas[- ]?(${TAG.join('|')})(\\s?y ?medya)?(?:\\s${AP})?(?=[\\s,.])`, 'i')))) { const x = TAG.indexOf(m[1].toLowerCase()) + 1; if (!m[3]) return no('Umaga, hapon o gabi?', `Add it after the time, such as “alas ${m[1]} ng hapon”.`); h = to24(x, m[2] ? 30 : 0, m[3]); }
  else if ((m = take(/\s(?:at |@ ?)?([01]?\d|2[0-3]):([0-5]\d)(?=[\s,.])/i))) { if (+m[1] > 0 && +m[1] < 13 && m[1].length === 1) return no('AM or PM?', `Add it after the time, such as “${m[1]}:${m[2]} pm”.`); h = to24(m[1], m[2]); }
  else if ((m = take(/\s(?:at |sa |ng )?(noon|midday|tanghali|midnight)(?=[\s,.])/i))) h = /midnight/i.test(m[1]) ? 0 : 12;
  if ((m = /\sat (\d{1,2})(?=[\s,.])(?!\s?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))/i.exec(t)) && h === null && +m[1] > 0 && +m[1] <= 12) return no('AM or PM?', `Add it after the time, such as “${m[1]} pm”.`);
  if ((m = take(/\sfor (\d+(?:\.\d+)?|an?|half an) (hours?|hrs?|minutes?|mins?)(?=[\s,.])/i)) && h !== null && e === null) { const n = /half/i.test(m[1]) ? 0.5 : /^an?$/i.test(m[1]) ? 1 : Number(m[1]); e = h + (/^m/i.test(m[2]) ? n / 60 : n); }
  if (take(/\s(?:the )?day after tomorrow(?=[\s,.])|\ssa makalawa(?=[\s,.])/i)) d = plus(today, 2); else if (take(/\s(?:today|tonight|ngayon|ngayong (?:araw|gabi)|mamaya(?:ng (?:hapon|gabi))?)(?=[\s,.])/i)) d = today; else if (take(/\s(?:tomorrow|tmrw?|bukas)(?=[\s,.])/i)) d = plus(today, 1);
  else if ((m = take(/\s(?:in (\d{1,3}) days|pagkatapos ng (\d{1,3}) araw)(?=[\s,.])/i))) d = plus(today, Number(m[1] || m[2]));
  else {
    const mo = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\\.?', a = take(new RegExp(`\\s(?:on |sa |ng )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${mo}(?:,? (20\\d\\d))?(?=[\\s,.])`, 'i')), b = a ? null : take(new RegExp(`\\s(?:on |sa )?${mo} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (20\\d\\d))?(?=[\\s,.])`, 'i')), x = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : null;
    if (x) { const n = MON.indexOf(x[1].toLowerCase()), mk = (y) => { const q = new Date(y, n, +x[0]); return q.getMonth() === n ? iso(q) : ''; }; d = mk(Number(x[2]) || now.getFullYear()); if (!x[2] && d && d < today) d = mk(now.getFullYear() + 1); if (!d) return no('That date does not exist.', 'Check the day and the month.'); }
    else for (let i = 0; i < 7 && !d; i++) if ((m = take(new RegExp(`\\s(?:on |sa |this |ngayong )?(next |sa susunod na )?(?:${DAYS[i]})(?=[\\s,.])`, 'i')))) { d = plus(today, (i - now.getDay() + 7) % 7 || 7); if (m[1]) { const mon = plus(today, 7 - ((now.getDay() + 6) % 7)); if (d < mon) d = plus(d, 7); } }
    if ((m = /\s(\d{1,2}\/\d{1,2})(?:\/\d+)?(?=[\s,.])/.exec(t)) && !d) return no('Which day?', `“${m[1]}” can be read in two ways. Type the month in letters, such as “9 jan”.`);
  }
  t = t.replace(/\s+/g, ' ').trim().replace(/^(?:sa|on|at|ng|for|ang|may)\s+/i, '').replace(/[\s,.\-–]+$/, '').replace(/\s+(?:at|on|sa|ng|from|this|next)$/i, '').trim();
  if (!d && h !== null) return no('Which day?', 'Add a day, such as “saturday”, “bukas” or “9 jan”.'); if (!d) return no('Which day?', 'Add a day and what it is, such as “lunch with Kai saturday 12pm”.'); if (!t) return no('What is it?', 'Add a few words, such as “lunch with Kai”.');
  t = t.charAt(0).toUpperCase() + t.slice(1); if (h !== null && (e === null || e <= h)) e = e !== null && e <= h ? e + 24 : h + 1; if (h !== null && h >= 24) h -= 24;
  if (h !== null && d === today && h < now.getHours() + now.getMinutes() / 60 - 0.01) return { ok: true, t, d, h, e, late: true }; return { ok: true, t, d, h, e };
}
const span = (x) => (x.h == null ? 'all day' : `${hr(x.h)} to ${hr(x.e)}${x.e > 24 ? ' the next day' : ''}`);
// What Google Calendar gets. Times are sent with this PC's own offset.
function toGoogle(x, id) {
  const stamp = (h) => { const d = at(x.d); d.setMinutes(Math.round(h * 60)); const o = -d.getTimezoneOffset(), p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0'); return `${iso(d)}T${p(d.getHours())}:${p(d.getMinutes())}:00${o < 0 ? '-' : '+'}${p(o / 60)}:${p(o % 60)}`; };
  return { id, summary: x.t, ...(x.h == null ? { start: { date: x.d }, end: { date: plus(x.d, 1) } } : { start: { dateTime: stamp(x.h) }, end: { dateTime: stamp(x.e) } }) };
}
// ---- What is on each day. Each item: id, k (kind), d (day), h and e (hours, for a time), n (name), p (short name), w (where from).
const spread = (a, b) => { const out = []; for (let d = a; d <= b && out.length < 100; d = plus(d, 1)) out.push(d); return out; };
function google(list, cal) {
  const out = []; for (const v of list) {
    if (!v || v.status === 'cancelled' || v.eventType === 'workingLocation' || !v.start || (v.attendees || []).some((a) => a.self && a.responseStatus === 'declined')) continue; const n = String(v.summary || 'No title').trim(), bday = v.eventType === 'birthday', base = { k: bday ? 'bday' : 'ev', n, w: `Google, ${cal}${v.location ? '. ' + v.location : ''}`, gid: v.id, ref: 'g:' + (v.recurringEventId || v.id), series: !!v.recurringEventId, link: v.htmlLink || '', loc: v.location || '', note: String(v.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400), who: (v.attendees || []).filter((a) => !a.self && !a.resource).map((a) => ({ name: a.displayName || a.email, email: String(a.email || '').toLowerCase() })).slice(0, 12), ask: (v.attendees || []).some((a) => a.self && a.responseStatus === 'needsAction') };
    if (v.start.date) { const l = spread(v.start.date, plus(v.end && v.end.date > v.start.date ? v.end.date : plus(v.start.date, 1), -1)); l.forEach((d) => out.push({ ...base, id: `g${v.id}|${d}`, d, ...(l.length > 1 ? { w: `${base.w}. ${nice(l[0])} to ${nice(l[l.length - 1])}` } : {}) })); continue; }
    const s = new Date(v.start.dateTime), f = new Date((v.end && v.end.dateTime) || +s + 1800000); if (isNaN(s)) continue; const hh = (x) => x.getHours() + x.getMinutes() / 60, last = iso(new Date(Math.max(+s, +f - 1)));
    spread(iso(s), last).forEach((d) => out.push({ ...base, id: `g${v.id}|${d}`, d, h: d === iso(s) ? hh(s) : 0, e: d === iso(f) ? hh(f) : 24, start: +s, first: d === iso(s) }));
  } return out;
}
const T5 = (s) => { const m = /^(\d\d):(\d\d)/.exec(String(s || '')); return m ? +m[1] + m[2] / 60 : null; };
function dga(rows) {
  return rows.flatMap((v) => { const a = String(v.event_date || '').slice(0, 10), z = String(v.end_date || '').slice(0, 10); if (!isDay(a)) return []; const l = spread(a, isDay(z) && z > a ? z : a), h = T5(v.event_time), e = T5(v.end_time), rem = v.kind === 'reminder', w = `DGA app, ${v.owner_id ? (rem ? 'your own reminder' : 'only you') : 'whole team'}${v.recurrence_label ? '. ' + v.recurrence_label : ''}${l.length > 1 ? `. ${nice(l[0])} to ${nice(l[l.length - 1])}` : ''}`;
    return l.map((d, i) => ({ id: `d${v.id}|${d}`, k: 'dga', d, n: String(v.title || 'No title'), w, rem, ...(h === null || (l.length > 1 && i) ? {} : { h, ...(l.length > 1 ? {} : e !== null && e > h ? { e } : {}) }) })); });
}
// The DGA app keeps one date per project. In drafting it is the due date; with sales or the client it is the follow-up.
function dues(list, revs, breaks, now = new Date()) {
  const R = H.copies(revs, list), out = new Map(); for (const p of H.leaves(list)) {
    const d = String(p.due_date || '').slice(0, 10); if (!isDay(d) || p.zone === 'archive') continue; const r = H.round(p, R, now, breaks), f = H.face(p), k = r.state === 'sales' || r.state === 'client' ? 'fup' : 'due', no = f.jn || f.aq || 'No number', key = [f.jn || f.aq || f.id, f.address, d, k].join('|'), tm = T5(p.due_time);
    if (out.has(key)) { const o = out.get(key); if (f.part && !o.parts.includes(f.part)) { o.parts.push(f.part); o.n = `${no} ${o.parts.join(', ')}, ${f.address}`; } continue; }
    const s = { pending: 'Not started yet', draft: 'Being drafted', final: 'In finalization', hold: 'On hold', sales: 'With sales' + (r.sales ? ' since ' + long(r.sales) : ''), client: 'With the client' + (r.sent ? ' since ' + long(r.sent) : '') }[r.state] || '';
    out.set(key, { id: `p${k}${f.id}`, pid: f.id, k, d, parts: f.part ? [f.part] : [], n: `${no}${f.part ? ' ' + f.part : ''}, ${f.address}`, p: no, w: `${k === 'fup' ? 'Follow up' : 'Due'}${tm !== null ? ' by ' + hr(tm) : ''}. ${s}` });
  } return [...out.values()];
}
const deadlines = (rows) => rows.map((x) => ({ id: 'x' + x.id, pid: x.id, k: 'dead', d: x.day, n: `${x.no}, ${x.ad}`, p: x.no, w: x.t }));
function own(me, from, to) {
  const out = [], put = (x) => { if (x.d >= from && x.d <= to) out.push(x); }; for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) for (const b of me.birthdays) { const D = require('./dates'), d = D.own(y, b); put({ id: `b${b.id}${y}`, ref: b.ref, k: 'bday', d, n: D.headline(b, y), p: b.name, w: b.src, ...(b.kind === 'birthday' ? { who: b.name } : { tag: b.kind === 'other' ? 'Date' : 'Anniversary' }) }); }
  me.counts.forEach((x) => put({ id: 'c' + x.id, ref: x.ref, k: 'bday', d: x.date, n: x.name, w: 'Your countdowns', tag: 'Date' })); if (!me.paydays.length) return out;
  for (let m = at(from.slice(0, 8) + '01'); iso(m) <= to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) { const end = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(); new Set(me.paydays.map((p) => Math.min(p, end))).forEach((p) => { const d = iso(new Date(m.getFullYear(), m.getMonth(), p)); put({ id: 'y' + d, k: 'bill', d, n: 'Payday', w: 'From Settings', pay: true }); }); } return out;
}
const holidays = (from, to) => { const out = []; for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) out.push(...B.holidays(y)); return out.filter((h) => h.day >= from && h.day <= to).map((h) => ({ id: 'h' + h.day + h.t, k: 'hol', d: h.day, n: h.t, w: 'Philippines' })); };
const bills = (list, plan) => list.filter((b) => b.due).map((b) => { const id = b.monthId + '|' + b.id, h = b.paid ? null : (plan[iso(new Date())] || {})[id]; return { id: 'l' + id, bid: id, k: 'bill', d: iso(new Date(b.due)), n: b.name + (b.amount ? ', ₱' + Number(b.amount).toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''), p: b.name, w: 'Budget app' + (b.needs ? '. No amount yet' : ''), fin: b.paid, late: !b.paid && b.late, ...(h != null ? { plan: h } : {}) }; });
const isE = (x) => ['ev', 'dga', 'note'].includes(x.k) && x.h != null && x.e != null;
const clash = (l) => { const e = l.filter(isE).sort((a, b) => a.h - b.h); for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) if (e[j].h < e[i].e && e[i].h < e[j].e) return [e[i], e[j]]; return null; };
// Half an hour for each thing, starting now, kept half an hour away from events, and never after 9 PM.
function slots(todo, events, now) { let cur = Math.ceil((now + 0.01) * 2) / 2; cur = Math.max(cur, 7); const ev = events.filter((v) => v.h != null).map((v) => ({ h: v.h, e: v.e || v.h + 0.5 })).sort((a, b) => a.h - b.h), out = []; for (const x of todo) { for (const v of ev) if (cur < v.e + 0.5 && cur + 0.5 > v.h - 0.5) cur = Math.ceil((v.e + 0.5) * 2) / 2; if (cur + 0.5 > 21) break; out.push({ id: x.bid, n: x.n, h: cur }); cur += 0.5; } return out; }
module.exports = { read, span, toGoogle, google, dga, dues, deadlines, own, holidays, bills, clash, slots, hr, nice, plus, iso, at, isDay, isE };
