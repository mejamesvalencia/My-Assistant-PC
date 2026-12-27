// All dates in one list: NoteApp, Google Calendar and what is typed on this PC. Only rules; nothing is read or written here.
const N = require('./noteapp'), C = require('./calend');
const own = (y, b) => C.iso(new Date(y, b.m - 1, Math.min(b.d, new Date(y, b.m, 0).getDate()))); // 29 Feb falls on 28 Feb in other years
const next = (b, t) => { const y = +t.slice(0, 4), d = own(y, b); return d >= t ? d : own(y + 1, b); }, years = (b, y) => (b.y >= 1800 && b.y < y ? y - b.y : 0);
const s = (n) => n + '’s';
function headline(b, y) { const n = years(b, y); return b.kind === 'other' ? b.name : b.kind === 'anniversary' ? `${s(b.name)} ${n ? N.ord(n) + ' ' : ''}anniversary` : n ? `${b.name} turns ${n}` : `${s(b.name)} birthday`; }
// The person's own choices, with NoteApp's birthdays added. The same name on the same date shows once, from NoteApp.
function merge(me, v) {
  const l = v && v.status === 'ok' ? v.birthdays.map((b) => ({ id: b.id, ref: 'n:' + b.id, name: b.nick || b.name, full: b.name, m: b.m, d: b.d, y: b.y, kind: b.kind, src: N.from(b.side) })) : [], mine = [];
  for (const b of me.birthdays) { const twin = l.find((x) => x.m === b.m && x.d === b.d && (N.same(x.name, b.name) || N.same(x.full, b.name))); if (twin) twin.alt = 'p:' + b.id; else mine.push({ ...b, full: b.name, y: b.y || 0, kind: b.kind || 'birthday', ref: 'p:' + b.id, src: 'This PC' }); }
  return { ...me, birthdays: [...l, ...mine], counts: me.counts.map((c) => ({ ...c, ref: 'p:' + c.id })) };
}
const today = (me, now) => { const t = C.iso(now), y = +t.slice(0, 4); return me.birthdays.filter((b) => own(y, b) === t); };
function build(me, v, google, now = new Date()) {
  const t = C.iso(now), out = [], K = { birthday: 'Birthday', anniversary: 'Anniversary', other: 'Event' };
  for (const b of me.birthdays) { const d = next(b, t), n = years(b, +d.slice(0, 4)), w = b.kind === 'other' ? 'Every year' : b.kind === 'anniversary' ? (n ? `${n} ${n === 1 ? 'year' : 'years'}` : 'Year not known') : n ? `Turns ${n}` : 'Year not known'; out.push({ ref: b.ref, alt: b.alt, k: K[b.kind], d, n: b.name, w: (b.full && b.full !== b.name ? b.full + '. ' : '') + w, s: b.src, yearly: b.kind !== 'other', mine: b.ref.startsWith('p:') ? 'rmBday' : '' }); }
  for (const c of me.counts) if (c.date >= t) out.push({ ref: c.ref, k: 'Countdown', d: c.date, n: c.name, w: '', s: 'This PC', mine: 'rmCount' });
  if (v && v.status === 'ok') for (const r of v.rems) {
    const f = +C.at(t), len = r.kind === 'event' && r.end > r.due ? r.end - r.due : 0, x = N.times(r, f - len, Infinity, 1)[0], late = x === undefined; if (late && r.kind !== 'reminder') continue; const at = late ? r.due : x, e = at + len, sd = C.iso(new Date(at)) === C.iso(new Date(e)), z = r.kind === 'schedule' && r.end ? 'Until ' + C.nice(C.iso(new Date(r.end))) : '';
    const time = r.allDay ? (len && !sd ? `Until ${C.nice(C.iso(new Date(e)))}` : 'All day') : N.clock(at) + (len ? ` to ${sd ? '' : C.nice(C.iso(new Date(e))) + ', '}${N.clock(e)}` : ''); const rp = N.repeats(r);
    const sd0 = C.iso(new Date(at)); out.push({ ref: 'n:' + r.id, k: N.NAME[r.kind], d: sd0 < t && !late ? t : sd0, n: r.t, w: [r.kind === 'schedule' ? [rp, time].filter(Boolean).join(', ') : time, r.kind === 'schedule' ? z : rp, r.loc, r.who ? 'For ' + r.who : ''].filter(Boolean).join('. '), s: N.from(r.side), late, o: r.allDay ? 0 : new Date(at).getHours() * 60 + new Date(at).getMinutes() });
  }
  const seen = new Set(), names = new Set(me.birthdays.map((b) => next(b, t) + b.name.toLowerCase().split(' ')[0])); for (const x of [...google].sort((a, b) => a.d.localeCompare(b.d) || (a.h || 0) - (b.h || 0))) {
    if (x.d < t || !x.ref || seen.has(x.ref)) continue; seen.add(x.ref); const bd = x.k === 'bday'; if (bd && names.has(x.d + x.n.toLowerCase().split(/[\s’']/)[0])) continue; out.push({ ref: x.ref, k: bd ? 'Birthday' : 'Event', d: x.d, n: x.n, w: [bd ? '' : C.span(x).replace(/^a/, 'A'), x.series && !bd ? 'Repeats' : '', x.loc].filter(Boolean).join('. '), s: 'Google', yearly: bd, o: x.h == null || bd ? 0 : x.h * 60 });
  }
  return out.sort((a, b) => !!a.late - !!b.late || a.d.localeCompare(b.d) || (a.o || 0) - (b.o || 0));
}
module.exports = { merge, build, headline, today, own, next, years };
