// Drafting Records: works out what the official sheet is missing, from the DGA app's projects and revisions. It reads and writes nothing itself.
// Rules (James, 26 Dec 2026): from the day it is turned on; never a second row; empty cells only; a difference goes to "To check"; only "x" and "s" are ever cleared (sent to client, or cancelled).
// PROCESSED = the day the client was marked approved in the DGA app; the first week stays. Cancelled = CANCELLED there, and x and s are cleared. Each "+" change has its own row in REVISIONS.
const crypto = require('crypto'), K = require('./calc'), H = require('./home'), D = require('./dga');
const INI = { james: 'JV', louie: 'LV', maan: 'MA', jayvee: 'JG', jonel: 'JZ' }, DAY = 864e5, GRACE = 14 * DAY;
const col = (c) => [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
const ms = (t) => (t ? Date.parse(t) || 0 : 0), txt = (v) => String(v == null ? '' : v).trim(), at = (r, c) => txt(r[col(c)]), fold = (s) => txt(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Where things are in each tab. "heads" must still be there, or nothing is written (someone may have added a column).
const TAB = {
  P: { name: 'PROJECTS', first: 9, last: 'AL', skip: [], week: 'C', set: ['B', 'C', 'D', 'E', 'F'], aq: 'G', jn: 'H', desc: 'I', who: 'N', items: 'P', pages: 'Q', prod: 'R', date: 'S', time: 'T', x: 'AF', s: 'AG', sales: 'AH', sent: 'AI', proc: 'AJ', heads: [[8, 'C', /^y\/m\/w/i], [8, 'G', /^aq/i], [8, 'H', /^jn/i], [8, 'I', /^description/i], [6, 'N', /^drafter/i], [8, 'P', /^items/i], [8, 'Q', /^pages/i], [8, 'R', /^prod/i], [8, 'S', /^date/i], [8, 'T', /^time/i], [6, 'AE', /^not sent/i], [6, 'AH', /^sales review/i], [6, 'AI', /sent to client/i], [6, 'AJ', /^processed/i]] },
  R: { name: 'REVISIONS', first: 8, last: 'AC', skip: ['R', 'S', 'T', 'U', 'V'], week: 'B', set: ['A', 'B', 'C', 'D', 'E'], aq: 'F', jn: 'G', rev: 'H', desc: 'I', who: 'L', pages: 'M', date: 'N', time: 'O', x: 'W', s: 'X', sales: 'Y', sent: 'Z', heads: [[7, 'B', /^y\/m\/w/i], [7, 'F', /^aq/i], [7, 'G', /^jn/i], [7, 'H', /^rev/i], [7, 'I', /^description/i], [6, 'L', /^drafter/i], [7, 'M', /^pages/i], [7, 'N', /^date/i], [7, 'O', /^time/i], [5, 'W', /^not sent/i], [5, 'X', /^under sales/i], [5, 'Y', /^sales review/i], [5, 'Z', /sent to client/i]] },
  O: { name: 'OTHERS', first: 8, last: 'X', skip: ['R', 'S'], week: 'B', set: ['A', 'B', 'C', 'D', 'E'], aq: 'F', jn: 'G', desc: 'H', who: 'I', pages: 'J', date: 'K', time: 'L', day: 'mmmd', x: 'T', s: 'U', sales: 'V', sent: 'W', t: { desc: 'Title', sales: 'Sent Internally week', sent: 'Sent to Client / Done week' }, heads: [[7, 'B', /^y\/m\/w/i], [7, 'F', /^aq/i], [7, 'G', /^jn/i], [7, 'H', /title/i], [7, 'I', /^drafter/i], [7, 'J', /^pages/i], [7, 'K', /^date/i], [7, 'L', /^time/i], [7, 'S', /^to client/i], [5, 'V', /^sent internally/i], [5, 'W', /^sent to client/i]] },
  S: { name: 'SW OZ Steel', first: 8, last: 'Y', skip: ['S', 'T'], week: 'B', set: ['A', 'B', 'C', 'D', 'E'], aq: 'F', qn: 'G', jn: 'H', desc: 'I', items: 'J', pages: 'K', date: 'L', time: 'M', day: 'mmmd', sales: 'W', sent: 'X', t: { sales: 'Sent to Sales week' }, heads: [[7, 'B', /^y\/m\/w/i], [7, 'F', /^aq/i], [7, 'G', /^qn/i], [7, 'H', /^jn/i], [7, 'I', /^description/i], [5, 'J', /^items/i], [7, 'K', /^pages/i], [7, 'L', /^date/i], [7, 'M', /^time/i], [5, 'W', /sent to sales/i], [5, 'X', /sent to client/i]] },
};
const WEEKLY = 'Weekly Summary', PARTS = { proc: true, add: true, others: true, oz: true };
const NAME = { week: 'Week received', aq: 'AQ#', qn: 'QN', jn: 'JN', rev: 'Rev', desc: 'Description', who: 'Drafter', items: 'Items', pages: 'Pages', prod: 'Production items', sales: 'Sales Review week', sent: 'Sent to Client week', proc: 'Processed' };
const label = (k, n) => (TAB[k].t && TAB[k].t[n]) || NAME[n], short = (k, n) => label(k, n).replace(/ week$/, '');
const FMT = { month: { type: 'DATE', pattern: 'mmmyyyy' }, date: { type: 'DATE', pattern: 'mmmdd' }, time: { type: 'TIME', pattern: 'h":"mm" "am/pm' } };
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const serial = (y, m, d) => Date.UTC(y, m, d) / DAY + 25569;
const isWeek = (s) => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)20\d\d W[1-5]$/.test(s);
const weekOf = (t) => K.week(new Date(t)).name;
// A week name as a running number, to see how far apart two weeks are (roughly, 4.4 weeks a month).
const weekNo = (s) => { const m = /^([A-Z][a-z]{2})(\d{4}) W(\d)/.exec(txt(s)); return m ? Number(m[2]) * 52.2 + MON.indexOf(m[1]) * 4.35 + Number(m[3]) : null; };
// "AQ10681 CF" → number 10681, part CF. "13160 CF" the same. Quote versions (RV3, V6) are not parts.
function split(v) { const m = /\d+/.exec(txt(v)); if (!m) return { n: '', part: '' }; return { n: m[0].replace(/^0+/, ''), part: txt(v).slice(m.index + m[0].length).replace(/(RV|REV|V)\s*\d+/gi, '').replace(/[^a-z0-9]+/gi, '').toUpperCase() }; }
const revNo = (v) => { const m = /^(?:rev)?\s*0*(\d{1,3})$/i.exec(txt(v)); return m ? Number(m[1]) : null; };
function rowsOf(k, values) { const T = TAB[k]; return values.map((r, i) => ({ r, row: i + 1 })).slice(T.first - 1).map((x) => { const j = split(at(x.r, T.jn)), a = split(at(x.r, T.aq)); return { ...x, jn: j.n, aq: a.n, part: j.part || a.part, rev: T.rev ? revNo(at(x.r, T.rev)) : null, revRaw: T.rev ? at(x.r, T.rev) : '', week: weekNo(at(x.r, T.week)) }; }); }
function headsOk(k, values) { return TAB[k].heads.every(([row, c, re]) => re.test(at(values[row - 1] || [], c))); }
// The next free row: below the last row with a week, number, description or date. A stray mark further down (there is one) does not push rows away, and a row with anything in it is passed over.
function nextRow(k, values, from = 0) {
  const T = TAB[k], no = T.skip.map(col), end = col(T.last), keys = [T.week, T.aq, T.jn, T.desc, T.date]; let n = T.first - 1; values.forEach((r, i) => { if (i >= T.first - 1 && keys.some((c) => at(r, c) !== '')) n = i + 1; });
  for (n = Math.max(n + 1, from); (values[n - 1] || []).some((v, c) => c <= end && !no.includes(c) && txt(v) !== ''); n++); return n;
}
const num = (v) => (/^\d+$/.test(v) ? Number(v) : v);
const aqText = (v) => (!txt(v) ? '' : /^aq/i.test(txt(v)) ? txt(v).toUpperCase() : 'AQ' + txt(v));
function received(k, t) {
  const d = new Date(t), w = K.week(d), T = TAB[k], y = Number(w.name.slice(3, 7)), m = MON.indexOf(w.name.slice(0, 3)), o = {}, noTime = (d.getHours() === 0 && d.getMinutes() === 0) || t.length < 11 || (d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0);
  Object.assign(o, weekCells(k, w.name)); o[T.date] = { v: serial(d.getFullYear(), d.getMonth(), d.getDate()), fmt: T.day ? { type: 'DATE', pattern: T.day } : FMT.date }; if (!noTime) o[T.time] = { v: (d.getHours() * 60 + d.getMinutes()) / 1440, fmt: FMT.time }; return o;
}
function weekCells(k, name) { const y = Number(name.slice(3, 7)), m = MON.indexOf(name.slice(0, 3)), [a, b, c, d, e] = TAB[k].set; return { [a]: { v: serial(y, m, 1), fmt: FMT.month }, [b]: { v: name }, [c]: { v: y }, [d]: { v: MON[m] }, [e]: { v: name.slice(8) } }; }
const same = (a, b) => txt(a).toLowerCase() === txt(b).toLowerCase();
// Two titles that are probably the same job: one holds the other, or most of their words are the same.
function alike(a, b) { const x = fold(a), y = fold(b); if (!x || !y) return false; if (x === y || (Math.min(x.length, y.length) > 9 && (x.includes(y) || y.includes(x)))) return true; const w = (s) => [...new Set(s.split(' ').filter((t) => t.length > 2 || /\d/.test(t)))], A = w(x), B = w(y), n = A.filter((t) => B.includes(t)).length; return n >= 2 && n / Math.min(A.length, B.length) >= 0.6; }
// The DGA app also stamps "sent to client" on the open revision when a project is archived as Cancelled, Waiting or On-Hold. Nothing was sent then, so that date is not used, also not after the project is taken back (fake = the ones already seen).
// mark = keep the date and only add "stopped", for Home, Projects and Timeline: they still need the day the work ended.
function honest(projects, revisions, fake = {}, mark = false) {
  const at = new Map(), ok = new Set(), out = {}; for (const p of projects) { if (p.zone !== 'archive') continue; if (p.archive_reason === 'approved') ok.add(p.id); if (!['cancelled', 'waiting', 'on_hold'].includes(p.archive_reason) || !p.zone_changed_at) continue; for (const id of [p.id, p.partial_root]) if (id) at.set(id, [...(at.get(id) || []), ms(p.zone_changed_at)]); }
  const list = revisions.map((r) => { if (!r.sent_at) return r; const s = ms(r.sent_at); if (!(at.get(r.project_id) || []).some((t) => s - t > -10000 && s - t < 180000) && !(fake[r.id] === r.sent_at && !ok.has(r.project_id))) return r; out[r.id] = r.sent_at; return mark ? { ...r, stopped: true } : { ...r, sent_at: null }; }); return { revisions: list, fake: out };
}
// Weekly Summary counts a row only when it has a line for that week. column = its week column; the answer is what is missing for this week and the next one.
function weekly(column, now = new Date()) {
  const have = new Set(), next = new Date(now); next.setDate(next.getDate() + 7); let last = null; column.forEach((r, i) => { const w = txt((r || [])[0]); if (isWeek(w)) { have.add(w); last = { name: w, row: i + 1 }; } });
  const miss = [K.week(now).name, K.week(next).name].filter((w) => !have.has(w)); return last && miss.length ? { ...last, miss } : null;
}
const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12);

// st = what is remembered: since, nojn (projects without a JN on that day), done, left, allow, ignore, alias, names (what identifies a row the app wrote), parts, fake, tests.
function plan({ projects, revisions: raw, additions, sheet, st, now = Date.now() }) {
  const { revisions, fake } = honest(projects, raw, st.fake), on = { ...PARTS, ...(st.parts || {}) }, since = ms(st.since + 'T00:00:00'), R = H.copies(revisions, projects), by = new Map(projects.map((p) => [p.id, p])), wait = [], check = [], rows = { P: rowsOf('P', sheet.P), R: rowsOf('R', sheet.R) }, used = new Set(), has = (o, k) => !!(o && Object.prototype.hasOwnProperty.call(o, k)), noJn = new Set(st.nojn || []), tests = new Set(st.tests || []);
  for (const k of ['O', 'S']) if (sheet[k]) rows[k] = rowsOf(k, sheet[k]);
  const bad = (u, why, title, text, o = {}) => { const id = u.key + '|' + why + (o.v ? '|' + o.v : ''); if (!has(st.ignore, id)) check.push({ id, key: u.key, pid: u.p.id, no: u.no, title, text, tab: u.k, row: o.row || null, add: !!o.add }); };
  const unit = (k, p, key) => { const a = (st.alias || {})[key] || {}, j = split(a.jn || p.jn), q = split(a.aq || p.aq_jn), nm = txt(p.partial_name), part = nm ? nm.replace(/[^a-z0-9]+/gi, '').toUpperCase() : j.part || q.part; return { k, p, key, jn: j.n, aq: q.n, part, nm, no: [p.jn || aqText(p.aq_jn) || 'No number', nm].filter(Boolean).join(' '), near: D.addr(p.address) || D.addr(p.builder_address) }; };
  const jnText = (u) => { const t = [txt(u.p.jn), u.nm].filter(Boolean).join(' '); return txt(u.p.jn) ? num(t) : ''; }, aqCell = (u) => (txt(u.p.aq_jn) ? [aqText(u.p.aq_jn), u.nm].filter(Boolean).join(' ') : '');
  const siblings = (p) => new Set(projects.filter((x) => x.id !== p.id && p.partial_root && (x.partial_root || x.id) === p.partial_root && x.partial_name).map((x) => x.partial_name.replace(/[^a-z0-9]+/gi, '').toUpperCase()));
  const lab = (l) => l.slice(0, 4).map((r) => r.row).join(', '), ozOnly = (p) => !!(p.is_oz && !p.is_dga), other = (p) => p.zone === 'others' || p.project_type === 'other', test = (p) => tests.has(p.id) || tests.has(p.partial_root), cancelled = (p) => p.zone === 'archive' && p.archive_reason === 'cancelled';
  // The project's own row. { row } or { none } or { why, text }.
  function findP(u) {
    const hit = rows.P.filter((r) => (u.jn && r.jn === u.jn) || (u.aq && r.aq === u.aq && !(u.jn && r.jn))), mine = hit.filter((r) => r.part === u.part), sib = siblings(u.p);
    if (mine.length === 1) return { row: mine[0] }; if (mine.length > 1) { const both = mine.filter((r) => r.jn === u.jn && r.aq === u.aq); return both.length === 1 ? { row: both[0] } : { why: 'many', text: `Rows ${lab(mine)} all have this number, so the app cannot tell which one it is.`, r: mine[0] }; }
    const more = hit.filter((r) => !sib.has(r.part)); if (more.length) return { why: 'part', text: u.part ? `This is ${u.nm || u.part} of a split project, and row ${lab(more)} has the same number without “${u.nm || u.part}”. Add “${u.nm || u.part}” after the number in that row if it is the same one.` : `Row ${lab(more)} has the same number with something added to it.`, r: more[0] };
    const clash = u.aq && u.jn ? rows.P.find((r) => r.aq === u.aq && r.jn && r.jn !== u.jn && r.part === u.part) : null; if (clash) return { why: 'clash', text: `Row ${clash.row} has the same AQ# but JN ${clash.jn}.`, r: clash };
    const addr = byAddr(rows.P, u, weekNo(weekOf(ms(got(u.p)) || now)));
    if (addr && !sib.has(addr.part)) return { why: 'address', text: `Row ${addr.row} has the same address with ${addr.jn || addr.aq ? 'another number' : 'no number'}. It may be the same project.`, r: addr }; return { none: true };
  }
  const byAddr = (list, u, rec) => u.near && list.find((r) => { if (r.week === null || Math.abs(r.week - rec) > 7) return false; const w = D.addr(at(r.r, 'I')); return w && w.no === u.near.no && (w.st === u.near.st || w.st.startsWith(u.near.st) || u.near.st.startsWith(w.st)); });
  const got = (p) => (ozOnly(p) && p.oz_received_at) || p.received_at || p.created_at;
  // Compares what is wanted with the row. Fills empty cells, and reports the rest.
  function fit(u, row, want, clear, watch) {
    const T = TAB[u.k], r = row.r, cells = {}, wk = at(r, T.week);
    for (const [c, x] of Object.entries(want)) { if (x.v === '' || x.v == null) continue; if (T.set.includes(c) && wk) continue; if (at(r, c) === '') { if ((c === T.x || c === T.s) && at(r, T.sent)) continue; if (c === T.time && at(r, T.date)) continue; cells[c] = x; } }
    let differs = false; for (const [n, w] of Object.entries(watch)) {
      const c = T[n], is = at(r, c); if (!w || !is || same(is, w) || (n === 'jn' || n === 'aq' ? split(is).n === split(w).n : false)) continue;
      if (n === 'proc' && isWeek(is) && isWeek(w)) continue; // approved again after a revision: the first week stays
      if (n === 'sent' || n === 'proc') differs = true; bad(u, n, `${label(u.k, n)} is different`, `Sheet: ${is} · DGA app: ${n === 'proc' && isWeek(w) ? 'approved ' : ''}${w}`, { row: row.row, v: txt(w) });
    }
    if (clear && !differs) for (const c of [T.x, T.s].filter(Boolean)) if (/^[xs]$/i.test(at(r, c))) cells[c] = { v: null }; return cells;
  }
  const words = (k, cells, isNew) => { const T = TAB[k], o = [], v = (n) => (T[n] && cells[T[n]] ? cells[T[n]].v : null); if (!isNew && v('jn')) o.push('fills JN ' + v('jn')); if (!isNew && v('aq')) o.push('fills ' + v('aq')); if (!isNew && v('rev')) o.push('fills ' + v('rev')); if (!isNew && v('desc')) o.push('fills the description'); if (v('who')) o.push((isNew ? '' : 'drafter ') + v('who')); if (v('items')) o.push(v('items') + ' items'); if (v('pages')) o.push(v('pages') + ' pages'); if (v('prod')) o.push(v('prod') + ' production items'); if (cells[T.week]) o.push('received ' + v('week')); for (const n of ['sales', 'sent', 'proc']) if (v(n)) o.push(`${short(k, n)}: ${v(n)}`); const put = ['x', 's'].filter((n) => v(n)), del = ['x', 's'].filter((n) => T[n] && cells[T[n]] && cells[T[n]].v === null); if (put.length) o.push('adds ' + put.join(' and ')); if (del.length) o.push('clears ' + del.join(' and ')); if (isNew && T.qn) o.push('no QN yet'); return o.join(' · '); };
  const HINT = { qn: 'Type it, like QN260521', aq: 'None', jn: 'None' };
  function push(u, title, cells, row, born) {
    if (!Object.keys(cells).length) return; const T = TAB[u.k], sig = hash([row ? 'row' : 'new', cells]); if (has(st.left, u.key) || has(st.left, u.key + '|' + sig)) return;
    const edit = Object.keys(NAME).filter((n) => T[n] && (n === 'rev' ? false : !row || (cells[T[n]] && cells[T[n]].v !== null)) && !(['sales', 'sent', 'proc'].includes(n) && !cells[T[n]])).map((n) => ({ c: T[n], n, t: label(u.k, n), v: cells[T[n]] ? txt(cells[T[n]].v) : '', p: HINT[n] || '' }));
    wait.push({ key: u.key, sig, pid: u.p.id, tab: u.k, no: u.no, title, text: (row ? `Row ${row.row}` : 'New row') + ' · ' + words(u.k, cells, !row), row: row ? row.row : null, cells, edit, young: now - born < 10 * 60000, born });
  }
  const filled = (w) => Object.fromEntries(Object.entries(w).filter(([, x]) => x.v !== '' && x.v != null)), putter = (T, w) => (n, v) => { if (T[n]) w[T[n]] = { v }; };
  const step = (sales, sent, isNew, row, eS, eC, base) => (isNew && !row ? base : eC ? 'Sent to client' : eS ? 'Sent to sales' : row && isNew ? base + ', already in the sheet' : 'Details filled in');
  const round = (p) => { const own = revisions.filter((r) => r.project_id === p.id), up = p.partial_root ? revisions.filter((r) => r.project_id === p.partial_root) : [], z = own.find((r) => r.rev_no === 0) || up.find((r) => r.rev_no === 0), later = own.some((r) => r.rev_no > 0), d = (n) => (ozOnly(p) && p['oz_' + n]) || p[n]; return { sales: (z && z.sales_at) || (later ? null : d('date_sent_to_sales')) || null, sent: (z && z.sent_at) || (z || later ? null : d('date_sent_to_client')) || null }; };
  const names = st.names || {}, know = {}; // know = rows recognised this time, remembered so that a later change of a title or description does not lose them
  const GONE = ['gone', 'Its row is not in the sheet any more', 'The app added it before. It does not add it again by itself.'];

  // Imported projects (DGA app 0.3.12, projects.imported_at) came FROM this sheet: never a new row. Only what happens from the import day on is filled in their own row.
  // The dates in the import file are older than that day, so they are not news. A part or OZ Steel project made later has no imported_at and follows the normal rules.
  const impAt = (p) => ms(p.imported_at), from = (p) => { if (!impAt(p)) return since; const d = new Date(impAt(p)); d.setHours(0, 0, 0, 0); return Math.max(since, +d); }, movedAt = (p) => (impAt(p) ? Math.max(since, impAt(p) + 10 * 60000) : since), nojn = projects.filter((p) => impAt(p) && !txt(p.jn) && !noJn.has(p.id)).map((p) => p.id); // a JN typed later is still filled
  // PROJECTS. A split project counts by its parts. OZ steel only and Others have their own tabs.
  for (const p of H.leaves(projects)) {
    if (test(p) || other(p) || ozOnly(p) || has(st.done, 'O|' + p.id)) continue; // an Others job that became a revision stays in OTHERS
    const key = 'P|' + p.id, u = unit('P', p, key), made = ms(p.created_at), rec = got(p), { sales, sent } = round(p), appr = !on.proc ? null : p.client_approved ? p.client_approved_at : p.is_oz && p.oz_client_approved ? p.oz_client_approved_at : null, gone = on.proc && cancelled(p) && !p.client_approved_at && !p.oz_client_approved_at, moved = ms(p.zone_changed_at) >= movedAt(p), imp = !!impAt(p), new0 = from(p);
    const born = !imp && made >= since, isNew = born && ms(rec) >= since - GRACE, eS = ms(sales) >= new0, eC = ms(sent) >= new0, eP = ms(appr) >= new0, eX = gone && moved, back = on.proc && p.zone !== 'archive' && moved, jnLate = !!txt(p.jn) && (isNew || noJn.has(p.id)), any = eS || eC || eP;
    if (!born && !any && !eX && !back && !jnLate) continue; if (has(st.left, key)) continue; if (p.zone === 'archive' && !sales && !sent && !has(st.done, key) && !eP && !eX) continue;
    if (!u.jn && !u.aq) { if (isNew && !gone) bad(u, 'nonum', 'No AQ# or JN yet', `${p.address || p.title || ''} waits until one is typed in the DGA app`); continue; }
    const f = findP(u), allow = has(st.allow, key), was = has(st.done, key); if (f.why && !(allow && !was)) { if (isNew || any || eX) bad(u, f.why, isNew && !gone ? 'May already be in the sheet' : 'Row not clear', f.text, { row: f.r.row, add: isNew && !gone && !was && f.why !== 'many' }); continue; }
    if (!f.row && was) { bad(u, ...GONE); continue; } if (!f.row && gone && !allow && !sales && !sent) continue; // cancelled before it had a row: nothing to mark
    if (!f.row && imp) { if (any || eX || jnLate) bad(u, 'improw', 'Its row was not found', `${p.address || ''} was imported from this sheet, so the app does not add a row. Find its row and check the AQ# or JN there.`); continue; }
    if (!f.row && !isNew && !allow) { if (born || any) bad(u, 'norow', born ? 'Received before filling was turned on' : 'No row for this project', `${p.address || ''} · ${born ? 'received ' + weekOf(rec) : eP ? 'approved ' + weekOf(appr) : eC ? 'sent to client ' + weekOf(sent) : eS ? 'sent to sales ' + weekOf(sales) : 'JN added'}. Add its row by hand, or press Add a row.`, { add: true }); continue; }
    if (f.row && back && /^cancel/i.test(at(f.row.r, TAB.P.proc))) bad(u, 'back', 'Back in work, but marked as cancelled', `Row ${f.row.row} says ${at(f.row.r, TAB.P.proc)} under PROCESSED. Clear that cell, and type x again if it is still pending.`, { row: f.row.row });
    if (f.row && !isNew && !any && !eX && !jnLate) continue;
    const full = isNew || (allow && !f.row), T = TAB.P, w = {}, put = putter(T, w); if (full) { Object.assign(w, received('P', rec)); put('desc', txt(p.address || p.builder_address || p.title)); put('items', p.item_count || ''); } if (full || !f.row) put('aq', aqCell(u)); if (full || jnLate) put('jn', (st.alias || {})[key] && f.row ? '' : jnText(u));
    if (full || eS || eC) { put('who', INI[p.assigned_drafter] || ''); put('pages', p.page_count || ''); put('prod', p.production_item_count || ''); }
    if (sales && (full || eS || eC)) put('sales', weekOf(sales)); if (sent && (full || eC)) put('sent', weekOf(sent)); if (!sent && !gone && !(f.row && back && /^cancel/i.test(at(f.row.r, T.proc))) && (full || eS)) { put('x', 'x'); if (sales) put('s', 's'); }
    const proc = appr && (full || eP) ? weekOf(appr) : gone && (full || eX) ? 'CANCELLED' : ''; if (proc) put('proc', proc);
    if (!f.row) { push(u, `New project: ${p.address || p.builder_address || p.title || ''}`, filled(w), null, made); continue; }
    const cells = fit(u, f.row, w, (!!sent && (full || eC)) || !!(gone && proc), { jn: jnLate ? txt(jnText(u)) : '', aq: isNew ? aqCell(u) : '', pages: isNew ? txt(p.page_count) : '', sales: eS ? weekOf(sales) : '', sent: eC ? weekOf(sent) : '', proc });
    push(u, gone ? 'Archived as Cancelled' : cells[T.proc] ? (cells[T.sent] ? 'Sent to client and approved' : 'Client approved') : Object.keys(cells).length === 1 && cells.H ? 'JN added' : step(sales, sent, isNew, true, eS, eC, 'New project'), cells, f.row, made);
  }

  // REVISIONS. Rev01 and up, then the "+" additional changes. The description is exactly what the drafter typed in the DGA app.
  const when = (r) => r.received_at || r.created_at, revOk = (p) => p && !test(p) && !p.partial_merged_at && !other(p) && !ozOnly(p), rvOf = (n) => 'Rev' + String(n).padStart(2, '0');
  const openR = (x) => !!(at(x.r, TAB.R.x) || at(x.r, TAB.R.s)) && !at(x.r, TAB.R.sent); // still pending in the sheet
  const revs = R.filter((r) => r.rev_no > 0 && by.has(r.project_id)).sort((a, b) => ms(when(a)) - ms(when(b)) || a.rev_no - b.rev_no), top = new Map(revisions.map((r) => [r.id, r]));
  // A "+" has its own dates only when an Admin typed them. Without them it goes out with its revision, when that was sent after the "+" was received.
  const after = (a, r, k) => a[k] || (r[k] && ms(r[k]) >= ms(when(a)) ? r[k] : null);
  const plus = (on.add && additions ? additions : []).map((a) => { const r = top.get(a.revision_id); return r && by.has(r.project_id) ? { ...a, project_id: r.project_id, rev_no: r.rev_no, up: r, sales_at: after(a, r, 'sales_at'), sent_at: after(a, r, 'sent_at') } : null; }).filter(Boolean).sort((a, b) => ms(when(a)) - ms(when(b)) || String(a.id).localeCompare(String(b.id)));
  const marks = new Map(), tight = (x) => txt(x).replace(/\s+/g, '').toLowerCase();
  for (const r of [...revs, ...plus]) {
    const p = by.get(r.project_id); if (!revOk(p) || (r.up && has(st.done, 'O|' + p.id))) continue;
    const key = (r.up ? 'A|' : 'R|') + r.id, u = unit('R', p, key), rec = when(r), made = ms(r.created_at || r.received_at), born = made >= since, isNew = born && ms(rec) >= since - GRACE, eS = ms(r.sales_at) >= since, eC = ms(r.sent_at) >= since, gone = cancelled(p) && !r.sent_at, eX = gone && ms(p.zone_changed_at) >= since;
    if ((!isNew && !eS && !eC && !eX) || has(st.left, key) || !rec) continue; const num0 = u.jn || u.aq;
    const same0 = (x) => (u.jn && x.jn === u.jn) || (u.aq && x.aq === u.aq && !(u.jn && x.jn)), hit = num0 ? rows.R.filter((x) => same0(x) && (x.part === u.part || !x.part || !u.part)) : [], what = r.up ? 'additional change' : 'revision'; let rv = rvOf(r.rev_no);
    if (r.up) {
      // Its mark in the hidden Rev# column: "Rev02 +", then "Rev02 +2" for a second one under the same revision.
      rv += ' +'; const base = rv, box = (u.jn || u.aq || p.id) + '|' + u.part, taken = marks.get(box) || marks.set(box, new Set()).get(box), is = (x) => tight(x.revRaw) === tight(rv), old = names[key] && names[key].rev;
      if (old) rv = old; else { const twin = hit.find((x) => tight(x.revRaw).startsWith(tight(base)) && !taken.has(x.revRaw) && r.description && fold(at(x.r, 'I')) === fold(r.description)); if (twin) rv = twin.revRaw; else for (let n = 2; taken.has(rv) || hit.some(is); n++) rv = base + n; } taken.add(rv);
    }
    u.no += ' ' + rv; if (!num0) { if (!gone) bad(u, 'nonum', 'No AQ# or JN yet', 'It waits until one is typed in the DGA app'); continue; }
    const wk = weekNo(weekOf(rec)), rvAll = hit.filter((x) => (r.up ? tight(x.revRaw) === tight(rv) : x.rev === r.rev_no)), imp = !r.up && !!impAt(p), rv1 = imp ? rvAll.filter((x) => x.week === null || Math.abs(x.week - wk) < 3.5 || openR(x) || [[TAB.R.sent, r.sent_at], [TAB.R.sales, r.sales_at]].some(([c, t]) => t && at(x.r, c) === weekOf(t))) : rvAll, blank = hit.filter((x) => x.rev === null && !x.revRaw && !used.has(x.row) && x.week !== null && !(r.up && r.up.description && fold(at(x.r, 'I')) === fold(r.up.description) && fold(r.up.description) !== fold(r.description))), said = r.description ? blank.filter((x) => fold(at(x.r, 'I')) === fold(r.description) && Math.abs(x.week - wk) < 3.5) : [], close = blank.filter((x) => Math.abs(x.week - wk) < 1.6), twins = [...revs, ...plus].filter((y) => y.id !== r.id && y.project_id === r.project_id && Math.abs(weekNo(weekOf(when(y))) - wk) < 1.6).length;
    const exact = rv1.length > 1 ? rv1.filter((x) => x.part === u.part) : rv1; let row = exact.length === 1 ? exact[0] : said.length === 1 ? said[0] : null; const allow = has(st.allow, key), done = has(st.done, key) || has(names, key);
    if (!row && close.length === 1 && !twins && !allow && !rv1.length && Math.abs(close[0].week - wk) < 0.5) row = close[0];
    if (gone && !row && !r.sales_at) continue; if (!row && !isNew && !eS && !eC) continue;
    if (!row && !(allow && !done)) {
      if (rv1.length > 1) { bad(u, 'many', 'Row not clear', `Rows ${lab(rv1)} all have this number and ${rv}.`, { row: rv1[0].row }); continue; }
      if (close.length) { bad(u, 'maybe', isNew ? 'May already be in the sheet' : 'Row not clear', `Row${close.length > 1 ? 's' : ''} ${lab(close)} ha${close.length > 1 ? 've' : 's'} the same number at about the same time, without a Rev. Type ${rv} in the Rev# column of the right row (it is a hidden column).`, { row: close[0].row, add: isNew && !done }); continue; }
      if (done) { bad(u, ...GONE); continue; }
      // An imported project starts again at Rev00 in the DGA app, so its next revision may be one the team already typed, under another Rev.
      if (imp) { const old = [...new Set([...hit.filter(openR), ...rvAll])].filter((x) => !used.has(x.row)); if (old.length) { bad(u, 'imprev', 'May already be in the sheet', `This project was imported, and row${old.length > 1 ? 's' : ''} ${lab(old)} in REVISIONS ${old.length > 1 ? 'have' : 'has'} the same number. If one of them is this revision, type ${rv} in the Rev# column of that row (it is a hidden column), and the app fills the rest. If not, press Add a row.`, { row: old[0].row, add: true }); continue; } }
      if (!isNew) { bad(u, 'norow', `No row for this ${what}`, `${eC ? 'Sent to client ' + weekOf(r.sent_at) : 'Sent to sales ' + weekOf(r.sales_at)}. Add its row by hand, or press Add a row.`, { add: true }); continue; }
    }
    if (row) { used.add(row.row); if (r.up && at(row.r, TAB.R.rev)) know[key] = { rev: rv }; } if (!row && !txt(r.description)) { if (now - made > 10 * 60000) bad(u, 'nodesc', `${what[0].toUpperCase() + what.slice(1)} has no description`, 'It waits until the drafter types one in the DGA app'); continue; }
    if (row && eX && [TAB.R.x, TAB.R.s].some((c) => at(row.r, c))) bad(u, 'cancel', 'Its project was cancelled', `Row ${row.row} still counts as pending. Clear x and s in that row if this ${what} is cancelled too.`, { row: row.row });
    const full = isNew || (allow && !row), T = TAB.R, w = {}, put = putter(T, w); if (full) { Object.assign(w, received('R', rec)); put('desc', txt(r.description)); put('rev', rv); if (!row) { put('jn', jnText(u)); if (!txt(p.jn)) put('aq', aqCell(u)); } } if (full || eS || eC) { put('who', txt(r.drafter) || INI[p.assigned_drafter] || ''); put('pages', r.pages || ''); }
    if (r.sales_at && (full || eS || eC)) put('sales', weekOf(r.sales_at)); if (r.sent_at && (full || eC)) put('sent', weekOf(r.sent_at)); if (!r.sent_at && !gone && (full || eS)) { put('x', 'x'); if (r.sales_at) put('s', 's'); }
    if (!row) { push(u, `${r.up ? 'Additional change' : 'Revision'}: “${txt(r.description)}”`, filled(w), null, made); continue; }
    push(u, step(r.sales_at, r.sent_at, isNew, true, eS, eC, r.up ? 'Additional change' : 'Revision'), fit(u, row, w, !!r.sent_at && (full || eC), { pages: isNew ? txt(r.pages) : '', sales: eS ? weekOf(r.sales_at) : '', sent: eC ? weekOf(r.sent_at) : '' }), row, made);
  }

  // OTHERS and SW OZ Steel. These rows often have no number, so a row is found by its title and week, and by its number when it has one.
  const titleOf = (k, p) => txt(k === 'O' ? p.title || p.address || p.builder_address : p.address || p.builder_address || p.title);
  function jobs(k, pick) {
    if (!rows[k]) return; const T = TAB[k], list = projects.filter((p) => pick(p) && !test(p) && !p.partial_merged_at).map((p) => {
      const key = k + '|' + p.id, u = unit(k, p, key), nm = names[key] || {}, titles = [titleOf(k, p), nm.desc].map(fold).filter(Boolean), weeks = [weekNo(weekOf(got(p))), weekNo(nm.week)].filter((x) => x !== null);
      u.nearW = (r, n) => r.week !== null && weeks.some((x) => Math.abs(r.week - x) < n); u.sameNo = (r) => !!((u.jn && r.jn === u.jn) || (u.aq && r.aq === u.aq)); u.clash = (r) => !!((u.jn && r.jn && r.jn !== u.jn) || (u.aq && r.aq && r.aq !== u.aq)); u.exact = rows[k].filter((r) => u.nearW(r, 1.6) && !u.clash(r) && titles.includes(fold(at(r.r, T.desc)))); return u;
    });
    const owner = new Map(); list.forEach((u) => u.exact.length === 1 && owner.set(u.exact[0].row, [...(owner.get(u.exact[0].row) || []), u.key]));
    function find(u) {
      const ex = u.exact; if (ex.length === 1) return owner.get(ex[0].row).length > 1 ? { why: 'twin', text: `Another job in the DGA app has the same title in the same week, and row ${ex[0].row} fits both. Give one of them a different title in the DGA app.`, r: ex[0] } : { row: ex[0] }; if (ex.length > 1) return { why: 'many', text: `Rows ${lab(ex)} all have this title.`, r: ex[0] };
      const free = rows[k].filter((r) => !owner.has(r.row));
      if (k === 'S') { const no = free.filter(u.sameNo), near = no.filter((r) => u.nearW(r, 3.5)); if (near.length === 1) return { row: near[0] }; if (no.length) return { why: near.length ? 'many' : 'maybe', text: `Row${no.length > 1 ? 's' : ''} ${lab(no)} ha${no.length > 1 ? 've' : 's'} the same number${near.length ? '' : ', from another time'}.`, r: no[0] }; const a = byAddr(free, u, weekNo(weekOf(got(u.p)))); return a ? { why: 'maybe', text: `Row ${a.row} has the same address from about the same time. If it is this job, type its AQ# or JN in that row, and the app fills the rest.`, r: a } : {}; }
      const m = free.filter((r) => u.nearW(r, 1.6) && !u.clash(r) && (u.sameNo(r) || alike(at(r.r, T.desc), titleOf(k, u.p)))); return m.length ? { why: 'maybe', text: `Row${m.length > 1 ? 's' : ''} ${lab(m)} ha${m.length > 1 ? 've' : 's'} almost the same title or the same number, from about the same week. If it is this job, make its title the same as in the DGA app, and the app fills the rest.`, r: m[0] } : {};
    }
    for (const u of list) {
      const p = u.p, key = u.key, made = ms(p.created_at), rec = got(p), { sales, sent } = round(p), was = has(st.done, key) || has(names, key), allow = has(st.allow, key), born = !impAt(p) && made >= since, isNew = born && (ms(rec) >= since - GRACE || was), eS = ms(sales) >= since, eC = ms(sent) >= since, gone = cancelled(p) && !sent, eX = gone && ms(p.zone_changed_at) >= since, name = titleOf(k, p), kind = k === 'O' ? 'Others' : 'OZ Steel job';
      if ((!born && !eS && !eC && !eX) || has(st.left, key)) continue; if (p.zone === 'archive' && !sales && !sent && !was && !eX) continue;
      const f = find(u); if (f.why && !(allow && !was)) { if (!gone) bad(u, f.why, isNew || born ? 'May already be in the sheet' : 'Row not clear', f.text, { row: f.r.row, add: born && !was && f.why === 'maybe' }); continue; }
      if (f.row) know[key] = { desc: at(f.row.r, T.desc), week: at(f.row.r, T.week) };
      if (!f.row && was) { bad(u, ...GONE); continue; } if (!f.row && gone) continue;
      if (!f.row && !name) { bad(u, 'notitle', k === 'O' ? 'Others job has no title' : 'OZ Steel job has no address', 'It waits until one is typed in the DGA app'); continue; }
      if (!f.row && !isNew && !allow) { bad(u, 'norow', born ? 'Received before filling was turned on' : 'No row for this job', `${name} · ${eC ? 'sent to client ' + weekOf(sent) : eS ? 'sent to sales ' + weekOf(sales) : 'received ' + weekOf(rec)}. Add its row by hand, or press Add a row.`, { add: true }); continue; }
      if (f.row && eX && T.x && [T.x, T.s].some((c) => at(f.row.r, c))) bad(u, 'cancel', 'This job was cancelled', `Row ${f.row.row} still counts as pending. Clear x and s in that row.`, { row: f.row.row });
      if (f.row && !isNew && !eS && !eC) continue;
      const full = isNew || (allow && !f.row), w = {}, put = putter(T, w), oz = (n) => (k === 'S' && p['oz_' + n]) || p[n]; if (full) { Object.assign(w, received(k, rec)); put('desc', name); put('items', oz('item_count') || ''); put('aq', aqCell(u)); put('jn', jnText(u)); } if (full || eS || eC) { put('who', INI[p.assigned_drafter] || ''); put('pages', oz('page_count') || ''); }
      if (sales && (full || eS || eC)) put('sales', weekOf(sales)); if (sent && (full || eC)) put('sent', weekOf(sent)); if (!sent && !gone && (full || eS)) { put('x', 'x'); if (sales) put('s', 's'); }
      if (!f.row) { push(u, `${k === 'O' ? 'Others' : 'New OZ Steel job'}: ${name}`, filled(w), null, made); continue; }
      push(u, step(sales, sent, isNew, true, eS, eC, kind), fit(u, f.row, w, !!sent && (full || eC), { pages: isNew ? txt(oz('page_count')) : '', sales: eS ? weekOf(sales) : '', sent: eC ? weekOf(sent) : '' }), f.row, made);
    }
  }
  if (on.others) jobs('O', (p) => other(p) && !ozOnly(p)); if (on.oz) jobs('S', ozOnly);
  wait.sort((a, b) => a.born - b.born); return { wait, check, fake, know, nojn };
}
// The person's own changes to a line. Only the boxes shown can change, and each is checked.
function edited(it, edits) {
  const T = TAB[it.tab], cells = { ...it.cells }, over = {}; for (const e of it.edit) {
    if (!edits || !(e.c in edits)) continue; const v = txt(edits[e.c]).slice(0, 500); if (v === e.v) continue; over[e.n] = v; if (e.n === 'proc' && !isWeek(v)) { if (!/^(cancelled|hold|part done)$/i.test(v)) throw new Error(`${it.no}: Processed is a week like ${K.week(new Date()).name}, or CANCELLED, HOLD or Part done.`); cells[e.c] = { v }; continue; }
    if (['week', 'sales', 'sent', 'proc'].includes(e.n)) { if (!isWeek(v)) throw new Error(`${it.no}: write the week like ${K.week(new Date()).name}.`); if (e.n === 'week') Object.assign(cells, weekCells(it.tab, v)); else cells[e.c] = { v }; continue; }
    if (['items', 'pages', 'prod'].includes(e.n) && v && !/^\d{1,5}$/.test(v)) throw new Error(`${it.no}: ${e.t} must be a number.`); if (e.n === 'jn' && v && !/^\d{4,6}\b/.test(v)) throw new Error(`${it.no}: a JN starts with its number, like 13298 or 13298 P1.`); if (e.n === 'aq' && v && !/^(AQ)?\s*\d+/i.test(v)) throw new Error(`${it.no}: write the AQ# like AQ10690.`);
    if (e.n === 'qn' && v && !/^(QN)?\s*\d{3,}/i.test(v)) throw new Error(`${it.no}: write the QN like QN260521.`);
    if (v) cells[e.c] = { v: ['items', 'pages', 'prod', 'jn'].includes(e.n) ? num(v) : v }; else delete cells[e.c];
  }
  if (!it.row && ['O', 'S'].includes(it.tab) ? !cells[T.desc] : !it.row && !cells[T.jn] && !cells[T.aq]) throw new Error(['O', 'S'].includes(it.tab) ? `${it.no}: a row needs a ${label(it.tab, 'desc').toLowerCase()}.` : `${it.no}: a row needs an AQ# or a JN.`); return { cells, over };
}
module.exports = { TAB, PARTS, WEEKLY, weekly, honest, plan, edited, headsOk, nextRow, col, at, txt, split };
