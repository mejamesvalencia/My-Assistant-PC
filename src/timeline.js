// Work timeline: which jobs were drafted in any week, and why a job took long. Only works out what is shown; it reads nothing itself.
// Positions are counted in weekdays (Mon-Fri) from Monday 3 Jan 2000, so week n starts at n * 5. The break stays on the chart but is never counted.
const K = require('./calc'), H = require('./home');
const M0 = Date.UTC(2000, 0, 3), LONG = 15, QUICK = 7, BEFORE = 3;
const ok = (t) => !!t && !isNaN(new Date(t)) && new Date(t).getFullYear() > 2000, ms = (t) => +new Date(t);
// A day's place on the chart. edge: 0 = start of the day, 0.5 = middle, 1 = end. A weekend is the line between Friday and Monday.
function pos(t, edge = 0) { const d = new Date(t), n = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - M0) / 864e5), w = Math.floor(n / 7), k = n - w * 7; return k > 4 ? w * 5 + 5 : w * 5 + k + edge; }
const monday = (w) => { const d = new Date(M0 + w * 7 * 864e5); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
const weekOf = (t) => { const d = new Date(t); return Math.floor(Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - M0) / 864e5) / 7); };
// The start of working day number n after "from".
function dayNo(from, n, breaks) { const d = new Date(from); d.setHours(12, 0, 0, 0); let c = 0; for (let i = 0; i < 6000 && c < n; i++) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 && !breaks.some((b) => K.iso(d) >= b.from && K.iso(d) <= b.to)) c++; } return pos(d, 0); }
const bands = (breaks) => breaks.map((b) => [pos(b.from + 'T12:00:00', 0), pos(b.to + 'T12:00:00', 1)]).filter(([a, b]) => b > a);
function cut(segs, bs) { let out = segs.filter((s) => s.b > s.a); for (const [x, y] of bs) out = out.flatMap((s) => (s.b <= x || s.a >= y ? [s] : [{ ...s, b: x }, { ...s, a: y }].filter((z) => z.b > z.a))); return out; }

// Every time a job was in work: Rev00, then each revision. gap = a date is missing in the DGA app, so its length is not known.
function rounds(p, own, up, R, now, breaks, bs) {
  const both = (k) => (p.is_oz && !p.is_dga ? p['oz_' + k] || p[k] : p[k] || p['oz_' + k]), have = new Set(own.map((r) => r.rev_no)), revs = [...own, ...up.filter((r) => !have.has(r.rev_no))].sort((a, b) => a.rev_no - b.rev_no);
  const first = both('received_at') || p.created_at, raw = revs.map((r) => ({ rev: r.rev_no, pid: r.project_id, what: r.description || '', from: r.rev_no === 0 ? first : r.received_at, sales: r.sales_at || (r.rev_no === 0 ? both('date_sent_to_sales') : null), sent: r.stopped ? null : r.sent_at || null, halt: r.stopped ? r.sent_at : null }));
  if (!raw.length || raw[0].rev !== 0) raw.unshift({ rev: 0, pid: p.id, what: '', from: first, sales: both('date_sent_to_sales') || null, sent: null });
  if (!raw[0].sent) { const c = both('date_sent_to_client'), next = raw[1] && raw[1].from; if (ok(c) && ms(c) >= ms(raw[0].from) && (!raw[1] || (ok(next) && ms(c) <= ms(next)))) raw[0].sent = c; }
  // Dates that came with the import and are only estimated (est_dates). Someone typed the real day = it is not the same day any more.
  const E = p.est_dates || {}, est = (k, v) => !!(E[k] && ok(v) && new Date(v).toISOString().slice(0, 10) === String(E[k]).slice(0, 10)); if (p.est_dates) raw[0].est = { rec: est('rec', raw[0].from), sal: est('sal', raw[0].sales), cli: est('cli', raw[0].sent) };
  const cur = H.round(p, R, now, breaks), last = raw[raw.length - 1]; if ((last.sent || last.halt) && !cur.sent && ok(cur.from) && ms(cur.from) > ms(last.sent || last.halt) && ['draft', 'pending'].includes(cur.state)) raw.push({ rev: last.rev, pid: p.id, what: '', from: cur.from, sales: null, sent: null, again: true });
  return raw.filter((x) => ok(x.from)).map((x, i, all) => {
    const o = { ...x, sales: ok(x.sales) ? x.sales : null, sent: ok(x.sent) ? x.sent : null, gap: false, open: false, hold: false, state: '' };
    if ((o.sales && ms(o.sales) < ms(o.from) - 864e5) || (o.sent && ms(o.sent) < ms(o.from) - 864e5)) { o.from = o.sales && (!o.sent || ms(o.sales) < ms(o.sent)) ? o.sales : o.sent; o.gap = true; }
    if (o.sales && o.sent && ms(o.sales) > ms(o.sent)) o.sales = o.sent;
    let end = o.sent; if (!o.sent) {
      const st = i === all.length - 1 ? cur.state : 'closed'; o.state = st;
      if (ok(x.halt)) { o.hold = true; end = x.halt; if (o.sales && ms(end) < ms(o.sales)) end = o.sales; } // archived without sending: the bar ends that day
      else if (['draft', 'pending', 'sales'].includes(st)) { if (st === 'sales' && !o.sales) o.gap = true; else { o.open = true; end = now; } }
      else if (st === 'hold') { o.hold = true; end = ok(p.zone_changed_at) && ms(p.zone_changed_at) > ms(o.from) ? p.zone_changed_at : now; if (o.sales && ms(end) < ms(o.sales)) end = o.sales; }
      else { o.gap = true; end = o.sales; }
    }
    const stop = o.sales || end; o.stop = stop ? new Date(stop).toISOString() : null; const a = pos(o.from, 0);
    if (!stop || (o.gap && !o.sales && !o.sent)) { o.gap = true; o.days = null; o.stop = null; return { ...o, key: `${o.pid}|${o.rev}|${i}`, a, d: a, z: a + 1, segs: [{ a, b: a + 1, k: 'q' }], pause: [] }; }
    const d = pos(stop, o.sales ? 0.5 : 1), z = o.sales && end && ms(end) >= ms(o.sales) ? Math.max(d, pos(end, 1)) : Math.max(d, a + 0.5); o.days = o.gap && ms(o.from) >= ms(stop) ? null : K.workdays(o.from, stop, breaks); o.late = o.days > LONG;
    const l = o.late ? Math.min(d, dayNo(o.from, LONG + 1, breaks)) : d, segs = cut([{ a, b: l, k: 'd' }, { a: l, b: d, k: 'l' }, { a: d, b: z, k: 's' }], bs);
    if (!segs.length) segs.push(...cut([{ a, b: a + 0.5, k: o.sales ? 's' : 'd' }], bs)); // received and sent in the break: nothing to draw
    return { ...o, key: `${o.pid}|${o.rev}|${i}`, a, d, z, segs, pause: bs.filter(([x]) => a < x && z > x).map(([x]) => x) };
  });
}
const other = (p) => p.zone === 'others' || p.project_type === 'other';
function build(list, revs, breaks, now = new Date(), moved = []) {
  const R = H.copies(revs, list), of = new Map(), bs = bands(breaks), due = new Map(); R.forEach((r) => { if (!of.has(r.project_id)) of.set(r.project_id, []); of.get(r.project_id).push(r); });
  const by = new Map(list.map((p) => [p.id, p])); moved.forEach((m) => { const p = by.get(m.project_id); if (!p || !ok(m.changed_at)) return; const k = p.partial_root || p.id; if (!due.has(k)) due.set(k, []); due.get(k).push({ at: m.changed_at, text: m.details || '', by: m.changed_by_name || '' }); });
  const rows = H.leaves(list).map((p) => { const own = of.get(p.id) || [], up = (p.partial_root && of.get(p.partial_root)) || [], f = H.face(p); return { ...f, status: H.status(p), urgent: !!(p.active_channel === 'oz' ? p.oz_is_urgent : p.is_urgent), level: p.level || 0, other: other(p), due: due.get(f.root) || [], rounds: rounds(p, own, up, [...own, ...up], now, breaks, bs) }; }).filter((r) => r.rounds.length);
  const zero = []; rows.forEach((r) => r.rounds.forEach((x) => { x.pri = false; x.ahead = []; if (x.rev === 0 && !x.again && !x.gap && !r.other) zero.push({ r, x }); }));
  // Prioritized: reached sales before a project received at least 3 working days earlier, after 7 working days of drafting or less. New projects only.
  for (const j of zero) { if (!j.x.sales || j.x.days > QUICK) continue; const S = pos(j.x.sales, 0), seen = new Set(); for (const k of zero) { if (k.r.root === j.r.root || seen.has(k.r.root) || k.x.a > j.x.a - BEFORE || pos(k.x.stop, 0) <= S || K.workdays(k.x.from, j.x.from, breaks) < BEFORE) continue; seen.add(k.r.root); j.x.ahead.push(k.r); } j.x.pri = j.x.ahead.length > 0; }
  rows.sort((a, b) => a.rounds[0].a - b.rounds[0].a || ms(a.rounds[0].from) - ms(b.rounds[0].from));
  const nowW = weekOf(now), all = rows.flatMap((r) => r.rounds), first = Math.max(nowW - 260, Math.min(nowW - 52, ...rows.map((r) => weekOf(r.rounds[0].from)))), weeks = [];
  for (let w = first; w <= nowW + 2; w++) { const m = monday(w), k = K.week(m), f = new Date(m); f.setDate(f.getDate() + 4); weeks.push({ w, name: k.name, from: K.iso(m), to: K.iso(f) }); }
  const sold = all.map((x) => x.sales).filter(Boolean).map(ms); return { list, R, breaks, rows, weeks, now, today: pos(now, 1), nowW, bands: bs, since: sold.length ? K.iso(new Date(Math.min(...sold))) : '', gaps: new Set(all.filter((x) => x.gap).map((x) => x.key)).size };
}
const label = (r) => [r.jn || r.aq || 'No number', r.part].filter(Boolean).join(' '), rv = (n) => 'Rev' + String(n).padStart(2, '0'), ref = (r, x) => ({ id: r.id, n: r.rounds.indexOf(x), jn: label(r) + (x.rev ? ' ' + rv(x.rev) : ''), address: r.address });
// What the page needs to draw. The sums are asked for separately.
const show = (T) => ({ weeks: T.weeks, today: T.today, nowW: T.nowW, bands: T.bands, since: T.since, gaps: T.gaps, rows: T.rows.map((r) => ({ id: r.id, root: r.root, jn: r.jn, aq: r.aq, part: r.part, address: r.address, builder: r.builder, urgent: r.urgent, level: r.level, due: r.due.map((d) => pos(d.at, 0.5)), rounds: r.rounds.map((x) => ({ rev: x.rev, a: x.a, z: x.z, segs: x.segs, pri: x.pri, late: !!x.late, gap: x.gap, open: x.open, hold: x.hold, halt: !!x.halt, sent: !!x.sent, pause: x.pause, days: x.days, est: !!(x.est && (x.est.rec || x.est.sal || (x.est.cli && !x.sales))) })) })) });
const uniq = (l) => { const s = new Set(); return l.filter(({ x }) => !s.has(x.key) && s.add(x.key)); };
const each = (T, f) => uniq(T.rows.flatMap((r) => r.rounds.filter((x) => f(x, r)).map((x) => ({ r, x }))));
const drawn = (x, a, b, k) => x.segs.some((s) => k.includes(s.k) && s.a < b && s.b > a), drafted = (T, w) => new Set(each(T, (x) => drawn(x, w * 5, w * 5 + 5, 'dl')).map(({ r }) => r.root)).size;
const avg = (l) => (l.length ? Math.round(l.reduce((s, { x }) => s + x.days, 0) / l.length * 10) / 10 : null);
// Totals for the weeks w1 to w2. Received and sent are counted exactly like "This week" on Home.
function sum(T, w1, w2) {
  if (!Number.isInteger(w1) || !Number.isInteger(w2) || w2 < w1 || w2 - w1 > 600) throw new Error('Choose the weeks again.');
  const A = monday(w1), B = monday(w2 + 1), a = w1 * 5, b = w2 * 5 + 5, one = w1 === w2, inR = (t) => t && ms(t) >= +A && ms(t) < +B, c = H.counts(T.list, T.R, A, B), name = (w) => K.week(monday(w)).name, day = (d, y) => new Date(d).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
  const fri = new Date(B); fri.setDate(fri.getDate() - 3); const span = `${day(A, A.getFullYear() !== fri.getFullYear())} to ${day(fri, true)}`, done = each(T, (x) => inR(x.sales) && x.days != null && !x.gap);
  const pri = each(T, (x) => x.pri && (one ? drawn(x, a, b, 'dls') : inR(x.sales))).map(({ r, x }) => ({ ...ref(r, x), ahead: x.ahead.map(label) })), late = each(T, (x) => x.late && drawn(x, a, b, 'l')).map(({ r, x }) => ({ ...ref(r, x), days: x.days, open: x.open && !x.sales }));
  let busy = null; if (!one) for (let w = w1; w <= Math.min(w2, T.nowW); w++) { const n = drafted(T, w); if (n && (!busy || n > busy.n)) busy = { w, n, name: name(w) }; }
  return { w1, w2, title: one ? name(w1) : `${name(w1)} to ${name(w2)}`, span, ...c, drafting: new Set(each(T, (x) => drawn(x, a, b, 'dl')).map(({ r }) => r.root)).size, pri, late, busy, avgNew: avg(done.filter(({ x }) => !x.rev)), avgRev: avg(done.filter(({ x }) => x.rev)), off: T.bands.some(([x, y]) => x < b && y > a) };
}
function report(s) {
  const j = (x) => `${x.jn}${x.address ? ' ' + x.address : ''}`, wd = (n) => `${n} working days`;
  return [`Drafting, ${s.title} (${s.span})`, '', `Received: ${s.received} project${s.received === 1 ? '' : 's'}${s.revisions ? ` and ${s.revisions} revision${s.revisions === 1 ? '' : 's'}` : ''}`, `Being drafted: ${s.drafting}`, `Sent to sales: ${s.sales}`, `Sent to client: ${s.client}`, ...(s.w1 === s.w2 ? [] : [s.avgNew != null ? `Average drafting time, new projects: ${wd(s.avgNew)}` : '', s.avgRev != null ? `Average drafting time, revisions: ${wd(s.avgRev)}` : '', s.busy ? `Busiest week: ${s.busy.name}, ${s.busy.n} jobs being drafted` : ''].filter(Boolean)),
    '', 'Prioritized:', ...(s.pri.length ? s.pri.map((x) => `- ${j(x)} (ahead of ${x.ahead.join(', ')})`) : ['- None']), '', 'Over 15 working days in drafting:', ...(s.late.length ? s.late.map((x) => `- ${j(x)}: ${wd(x.days)}${x.open ? ' so far' : ''}`) : ['- None']), ...(s.off ? ['', 'The Dec–Jan break is not counted.'] : [])].join('\n');
}
// One job, one round: what else was going on while it was drafted.
function why(T, id, n) {
  const r = T.rows.find((x) => x.id === id); if (!r) throw new Error('This job is not on the timeline any more. Press Refresh.'); if (!r.rounds[n]) n = pick(r); const x = r.rounds[n], out = { id, n, jn: label(r), address: r.address, status: r.status, urgent: r.urgent, level: r.level, est: x.est, rev: x.rev, what: x.what, late: !!x.late, gap: x.gap, open: x.open, hold: x.hold, halt: !!x.halt, back: x.open && !!x.sales && x.state !== 'sales', from: x.from, sales: x.sales, sent: x.sent, stop: x.stop, days: x.days, revs: r.rounds.map((y, i) => ({ n: i, name: rv(y.rev) + (y.again ? ' again' : ''), late: !!y.late })) };
  if (x.stop == null) return { ...out, others: null, ahead: [], revisions: [], due: [], paused: false };
  const f = ms(x.from), e = ms(x.stop), not = (y) => y.root !== r.root, stop = (y) => (y.stop ? ms(y.stop) : 0);
  out.others = new Set(each(T, (y, q) => not(q) && !y.gap && ms(y.from) <= f && stop(y) > f).map(({ r: q }) => q.root)).size;
  out.ahead = each(T, (y, q) => not(q) && y.pri && ms(y.from) > f && ms(y.sales) < e).map(({ r: q, x: y }) => ({ ...ref(q, y), days: y.days }));
  out.revisions = each(T, (y, q) => not(q) && y.rev > 0 && !y.gap && y.sales && ms(y.from) > f && ms(y.sales) < e).map(({ r: q, x: y }) => ref(q, y));
  out.due = r.due.filter((d) => ms(d.at) >= f && ms(d.at) <= ms(x.sent || T.now)).sort((a, b) => ms(a.at) - ms(b.at)); out.paused = T.bands.some(([p, q]) => x.a < q && x.d > p); return out;
}
// The round to show first: the last one over 15 days, or else the newest.
function pick(r) { for (let i = r.rounds.length - 1; i >= 0; i--) if (r.rounds[i].late) return i; return r.rounds.length - 1; }
module.exports = { each, drawn, build, show, sum, report, why, pos, weekOf, monday };
