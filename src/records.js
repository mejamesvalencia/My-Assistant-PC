// Drafting Records: works out what the official sheet is missing, from the DGA app's projects and revisions. It reads and writes nothing itself.
// Rules (James, 26 Dec 2026): from the day it is turned on; never a second row; empty cells only; a difference goes to "To check"; only "x" and "s" are ever cleared.
const crypto = require('crypto'), K = require('./calc'), H = require('./home'), D = require('./dga');
const INI = { james: 'JV', louie: 'LV', maan: 'MA', jayvee: 'JG', jonel: 'JZ' }, DAY = 864e5, GRACE = 14 * DAY;
const col = (c) => [...c].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
const ms = (t) => (t ? Date.parse(t) || 0 : 0), txt = (v) => String(v == null ? '' : v).trim(), at = (r, c) => txt(r[col(c)]), fold = (s) => txt(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Where things are in each tab. "heads" must still be there, or nothing is written (someone may have added a column).
const TAB = {
  P: { name: 'PROJECTS', first: 9, last: 'AL', skip: [], week: 'C', set: ['B', 'C', 'D', 'E', 'F'], aq: 'G', jn: 'H', desc: 'I', who: 'N', items: 'P', pages: 'Q', prod: 'R', date: 'S', time: 'T', x: 'AF', s: 'AG', sales: 'AH', sent: 'AI', heads: [[8, 'C', /^y\/m\/w/i], [8, 'G', /^aq/i], [8, 'H', /^jn/i], [8, 'I', /^description/i], [6, 'N', /^drafter/i], [8, 'P', /^items/i], [8, 'Q', /^pages/i], [8, 'R', /^prod/i], [8, 'S', /^date/i], [8, 'T', /^time/i], [6, 'AE', /^not sent/i], [6, 'AH', /^sales review/i], [6, 'AI', /sent to client/i], [6, 'AJ', /^processed/i]] },
  R: { name: 'REVISIONS', first: 8, last: 'AC', skip: ['R', 'S', 'T', 'U', 'V'], week: 'B', set: ['A', 'B', 'C', 'D', 'E'], aq: 'F', jn: 'G', rev: 'H', desc: 'I', who: 'L', pages: 'M', date: 'N', time: 'O', x: 'W', s: 'X', sales: 'Y', sent: 'Z', heads: [[7, 'B', /^y\/m\/w/i], [7, 'F', /^aq/i], [7, 'G', /^jn/i], [7, 'H', /^rev/i], [7, 'I', /^description/i], [6, 'L', /^drafter/i], [7, 'M', /^pages/i], [7, 'N', /^date/i], [7, 'O', /^time/i], [5, 'W', /^not sent/i], [5, 'X', /^under sales/i], [5, 'Y', /^sales review/i], [5, 'Z', /sent to client/i]] },
};
const NAME = { week: 'Week received', aq: 'AQ#', jn: 'JN', rev: 'Rev', desc: 'Description', who: 'Drafter', items: 'Items', pages: 'Pages', prod: 'Production items', sales: 'Sales Review week', sent: 'Sent to Client week' };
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
  Object.assign(o, weekCells(k, w.name)); o[T.date] = { v: serial(d.getFullYear(), d.getMonth(), d.getDate()), fmt: FMT.date }; if (!noTime) o[T.time] = { v: (d.getHours() * 60 + d.getMinutes()) / 1440, fmt: FMT.time }; return o;
}
function weekCells(k, name) { const y = Number(name.slice(3, 7)), m = MON.indexOf(name.slice(0, 3)), [a, b, c, d, e] = TAB[k].set; return { [a]: { v: serial(y, m, 1), fmt: FMT.month }, [b]: { v: name }, [c]: { v: y }, [d]: { v: MON[m] }, [e]: { v: name.slice(8) } }; }
const same = (a, b) => txt(a).toLowerCase() === txt(b).toLowerCase();
const hash = (o) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 12);

// st = what is remembered: since, nojn (projects without a JN on that day), done, left, allow, ignore, alias, tests.
function plan({ projects, revisions, sheet, st, now = Date.now() }) {
  const since = ms(st.since + 'T00:00:00'), R = H.copies(revisions, projects), by = new Map(projects.map((p) => [p.id, p])), wait = [], check = [], rows = { P: rowsOf('P', sheet.P), R: rowsOf('R', sheet.R) }, used = new Set(), has = (o, k) => !!(o && Object.prototype.hasOwnProperty.call(o, k)), noJn = new Set(st.nojn || []), tests = new Set(st.tests || []);
  const bad = (u, why, title, text, o = {}) => { const id = u.key + '|' + why + (o.v ? '|' + o.v : ''); if (!has(st.ignore, id)) check.push({ id, key: u.key, pid: u.p.id, no: u.no, title, text, tab: u.k, row: o.row || null, add: !!o.add }); };
  const unit = (k, p, key) => { const a = (st.alias || {})[key] || {}, j = split(a.jn || p.jn), q = split(a.aq || p.aq_jn), nm = txt(p.partial_name), part = nm ? nm.replace(/[^a-z0-9]+/gi, '').toUpperCase() : j.part || q.part; return { k, p, key, jn: j.n, aq: q.n, part, nm, no: [p.jn || aqText(p.aq_jn) || 'No number', nm].filter(Boolean).join(' '), near: D.addr(p.address) || D.addr(p.builder_address) }; };
  const jnText = (u) => { const t = [txt(u.p.jn), u.nm].filter(Boolean).join(' '); return txt(u.p.jn) ? num(t) : ''; }, aqCell = (u) => (txt(u.p.aq_jn) ? [aqText(u.p.aq_jn), u.nm].filter(Boolean).join(' ') : '');
  const siblings = (p) => new Set(projects.filter((x) => x.id !== p.id && p.partial_root && (x.partial_root || x.id) === p.partial_root && x.partial_name).map((x) => x.partial_name.replace(/[^a-z0-9]+/gi, '').toUpperCase()));
  const lab = (l) => l.slice(0, 4).map((r) => r.row).join(', ');
  // The project's own row. { row } or { none } or { why, text }.
  function findP(u) {
    const hit = rows.P.filter((r) => (u.jn && r.jn === u.jn) || (u.aq && r.aq === u.aq && !(u.jn && r.jn))), mine = hit.filter((r) => r.part === u.part), sib = siblings(u.p);
    if (mine.length === 1) return { row: mine[0] }; if (mine.length > 1) { const both = mine.filter((r) => r.jn === u.jn && r.aq === u.aq); return both.length === 1 ? { row: both[0] } : { why: 'many', text: `Rows ${lab(mine)} all have this number, so the app cannot tell which one it is.`, r: mine[0] }; }
    const other = hit.filter((r) => !sib.has(r.part)); if (other.length) return { why: 'part', text: u.part ? `This is ${u.nm || u.part} of a split project, and row ${lab(other)} has the same number without “${u.nm || u.part}”. Add “${u.nm || u.part}” after the number in that row if it is the same one.` : `Row ${lab(other)} has the same number with something added to it.`, r: other[0] };
    const clash = u.aq && u.jn ? rows.P.find((r) => r.aq === u.aq && r.jn && r.jn !== u.jn && r.part === u.part) : null; if (clash) return { why: 'clash', text: `Row ${clash.row} has the same AQ# but JN ${clash.jn}.`, r: clash };
    const rec = weekNo(weekOf(ms(got(u.p)) || now)), addr = u.near && rows.P.find((r) => { if (r.week === null || Math.abs(r.week - rec) > 7) return false; const w = D.addr(at(r.r, 'I')); return w && w.no === u.near.no && (w.st === u.near.st || w.st.startsWith(u.near.st) || u.near.st.startsWith(w.st)); });
    if (addr && !sib.has(addr.part)) return { why: 'address', text: `Row ${addr.row} has the same address with ${addr.jn || addr.aq ? 'another number' : 'no number'}. It may be the same project.`, r: addr }; return { none: true };
  }
  const got = (p) => p.received_at || p.created_at;
  // Compares what is wanted with the row. Fills empty cells, and reports the rest.
  function fit(u, row, want, clear, watch) {
    const T = TAB[u.k], r = row.r, cells = {}, wk = at(r, T.week);
    for (const [c, x] of Object.entries(want)) { if (x.v === '' || x.v == null) continue; if (T.set.includes(c) && wk) continue; if (at(r, c) === '') { if ((c === T.x || c === T.s) && at(r, T.sent)) continue; if (c === T.time && at(r, T.date)) continue; cells[c] = x; } }
    let differs = false; for (const [n, w] of Object.entries(watch)) { const c = T[n], is = at(r, c); if (!w || !is || same(is, w) || (n === 'jn' || n === 'aq' ? split(is).n === split(w).n : false)) continue; if (n === 'sent') differs = true; bad(u, n, `${NAME[n]} is different`, `Sheet: ${is} · DGA app: ${w}`, { row: row.row, v: txt(w) }); }
    if (clear && !differs) for (const c of [T.x, T.s]) if (/^[xs]$/i.test(at(r, c))) cells[c] = { v: null }; return cells;
  }
  const words = (k, cells, isNew) => { const T = TAB[k], o = [], v = (n) => (cells[T[n]] ? cells[T[n]].v : null); if (!isNew && v('jn')) o.push('fills JN ' + v('jn')); if (!isNew && v('aq')) o.push('fills ' + v('aq')); if (!isNew && v('rev')) o.push('fills ' + v('rev')); if (!isNew && v('desc')) o.push('fills the description'); if (v('who')) o.push((isNew ? '' : 'drafter ') + v('who')); if (v('items')) o.push(v('items') + ' items'); if (v('pages')) o.push(v('pages') + ' pages'); if (v('prod')) o.push(v('prod') + ' production items'); if (cells[T.week]) o.push('received ' + v('week')); if (v('sales')) o.push('Sales Review: ' + v('sales')); if (v('sent')) o.push('Sent to Client: ' + v('sent')); const put = ['x', 's'].filter((n) => v(n)), del = ['x', 's'].filter((n) => cells[T[n]] && cells[T[n]].v === null); if (put.length) o.push('adds ' + put.join(' and ')); if (del.length) o.push('clears ' + del.join(' and ')); return o.join(' · '); };
  function push(u, title, cells, row, born) {
    if (!Object.keys(cells).length) return; const T = TAB[u.k], sig = hash([row ? 'row' : 'new', cells]); if (has(st.left, u.key) || has(st.left, u.key + '|' + sig)) return;
    const edit = Object.keys(NAME).filter((n) => T[n] && (n === 'rev' ? false : !row || (cells[T[n]] && cells[T[n]].v !== null)) && !((n === 'sales' || n === 'sent') && !cells[T[n]])).map((n) => ({ c: T[n], n, t: NAME[n], v: cells[T[n]] ? txt(cells[T[n]].v) : '' }));
    wait.push({ key: u.key, sig, pid: u.p.id, tab: u.k, no: u.no, title, text: (row ? `Row ${row.row} in ${T.name}` : `New row in ${T.name}`) + ' · ' + words(u.k, cells, !row), row: row ? row.row : null, cells, edit, young: now - born < 10 * 60000, born });
  }
  const step = (sales, sent, isNew, row, eS, eC, base) => (isNew && !row ? base : eC ? 'Sent to client' : eS ? 'Sent to sales' : row && isNew ? base + ', already in the sheet' : 'Details filled in');

  // PROJECTS. A split project counts by its parts. OZ steel only and Others have their own tabs, which are not filled yet.
  for (const p of H.leaves(projects)) {
    if (tests.has(p.id) || tests.has(p.partial_root) || p.zone === 'others' || p.project_type === 'other' || (p.is_oz && !p.is_dga)) continue;
    const key = 'P|' + p.id, u = unit('P', p, key), made = ms(p.created_at), rec = got(p), own = revisions.filter((r) => r.project_id === p.id), up = p.partial_root ? revisions.filter((r) => r.project_id === p.partial_root) : [], z = own.find((r) => r.rev_no === 0) || up.find((r) => r.rev_no === 0), later = own.some((r) => r.rev_no > 0);
    const sales = (z && z.sales_at) || (later ? null : p.date_sent_to_sales) || null, sent = (z && z.sent_at) || (z || later ? null : p.date_sent_to_client) || null, born = made >= since, isNew = born && ms(rec) >= since - GRACE, eS = ms(sales) >= since, eC = ms(sent) >= since, jnLate = !!txt(p.jn) && (isNew || noJn.has(p.id));
    if (!born && !eS && !eC && !jnLate) continue; if (has(st.left, key)) continue; if (p.zone === 'archive' && !sales && !sent && !has(st.done, key)) continue;
    if (!u.jn && !u.aq) { if (isNew) bad(u, 'nonum', 'No AQ# or JN yet', `${p.address || p.title || ''} waits until one is typed in the DGA app`); continue; }
    const f = findP(u), allow = has(st.allow, key); if (f.why && !(allow && !has(st.done, key))) { if (isNew || eS || eC) bad(u, f.why, isNew ? 'May already be in the sheet' : 'Row not clear', f.text, { row: f.r.row, add: isNew && !has(st.done, key) && f.why !== 'many' }); continue; }
    if (!f.row && has(st.done, key)) { bad(u, 'gone', 'Its row is not in the sheet any more', 'The app added it before. It does not add it again by itself.', { add: false }); continue; }
    if (!f.row && !isNew && !allow) { if (born || eS || eC) bad(u, 'norow', born ? 'Received before filling was turned on' : 'No row for this project', `${p.address || ''} · ${born ? 'received ' + weekOf(rec) : eC ? 'sent to client ' + weekOf(sent) : eS ? 'sent to sales ' + weekOf(sales) : 'JN added'}. Add its row by hand, or press Add a row.`, { add: true }); continue; }
    if (f.row && !isNew && !eS && !eC && !jnLate) continue;
    const full = isNew || (allow && !f.row), T = TAB.P, w = {}, put = (n, v) => { w[T[n]] = { v }; }; if (full) { Object.assign(w, received('P', rec)); put('desc', txt(p.address || p.builder_address || p.title)); put('items', p.item_count || ''); } if (full || !f.row) put('aq', aqCell(u)); if (full || jnLate) put('jn', (st.alias || {})[key] && f.row ? '' : jnText(u));
    if (full || eS || eC) { put('who', INI[p.assigned_drafter] || ''); put('pages', p.page_count || ''); put('prod', p.production_item_count || ''); }
    if (sales && (full || eS || eC)) put('sales', weekOf(sales)); if (sent && (full || eC)) put('sent', weekOf(sent)); if (!sent && (full || eS)) { put('x', 'x'); if (sales) put('s', 's'); }
    if (!f.row) { push(u, `New project: ${p.address || p.builder_address || p.title || ''}`, Object.fromEntries(Object.entries(w).filter(([, x]) => x.v !== '')), null, made); continue; }
    const cells = fit(u, f.row, w, !!sent && (full || eC), { jn: jnLate ? txt(jnText(u)) : '', aq: isNew ? aqCell(u) : '', pages: isNew ? txt(p.page_count) : '', sales: eS ? weekOf(sales) : '', sent: eC ? weekOf(sent) : '' });
    push(u, Object.keys(cells).length === 1 && cells.H ? 'JN added' : step(sales, sent, isNew, true, eS, eC, 'New project'), cells, f.row, made);
  }

  // REVISIONS. Rev01 and up; the description is exactly what the drafter typed in the DGA app.
  const revs = R.filter((r) => r.rev_no > 0 && by.has(r.project_id)).sort((a, b) => ms(a.received_at || a.created_at) - ms(b.received_at || b.created_at) || a.rev_no - b.rev_no);
  for (const r of revs) {
    const p = by.get(r.project_id); if (tests.has(p.id) || tests.has(p.partial_root) || p.partial_merged_at || p.zone === 'others' || p.project_type === 'other' || (p.is_oz && !p.is_dga)) continue;
    const key = 'R|' + r.id, u = unit('R', p, key), rv = 'Rev' + String(r.rev_no).padStart(2, '0'), rec = r.received_at || r.created_at, made = ms(r.created_at || r.received_at), born = made >= since, isNew = born && ms(rec) >= since - GRACE, eS = ms(r.sales_at) >= since, eC = ms(r.sent_at) >= since; u.no += ' ' + rv;
    if ((!isNew && !eS && !eC) || has(st.left, key) || !rec) continue; if (!u.jn && !u.aq) { bad(u, 'nonum', 'No AQ# or JN yet', 'It waits until one is typed in the DGA app'); continue; }
    const wk = weekNo(weekOf(rec)), hit = rows.R.filter((x) => ((u.jn && x.jn === u.jn) || (u.aq && x.aq === u.aq && !(u.jn && x.jn))) && (x.part === u.part || !x.part || !u.part)), rv1 = hit.filter((x) => x.rev === r.rev_no), blank = hit.filter((x) => x.rev === null && !x.revRaw && !used.has(x.row) && x.week !== null), said = r.description ? blank.filter((x) => fold(at(x.r, 'I')) === fold(r.description) && Math.abs(x.week - wk) < 3.5) : [], close = blank.filter((x) => Math.abs(x.week - wk) < 1.6), twins = revs.filter((y) => y.id !== r.id && y.project_id === r.project_id && Math.abs(weekNo(weekOf(y.received_at || y.created_at)) - wk) < 1.6).length;
    const exact = rv1.length > 1 ? rv1.filter((x) => x.part === u.part) : rv1; let row = exact.length === 1 ? exact[0] : said.length === 1 ? said[0] : null; const allow = has(st.allow, key), done = has(st.done, key);
    if (!row && close.length === 1 && !twins && !allow && !rv1.length && Math.abs(close[0].week - wk) < 0.5) row = close[0];
    if (!row && !(allow && !done)) {
      if (rv1.length > 1) { bad(u, 'many', 'Row not clear', `Rows ${lab(rv1)} all have this number and ${rv}.`, { row: rv1[0].row }); continue; }
      if (close.length) { bad(u, 'maybe', isNew ? 'May already be in the sheet' : 'Row not clear', `Row${close.length > 1 ? 's' : ''} ${lab(close)} ha${close.length > 1 ? 've' : 's'} the same number at about the same time, without a Rev. Type ${rv} in the Rev# column of the right row (it is a hidden column).`, { row: close[0].row, add: isNew && !done }); continue; }
      if (done) { bad(u, 'gone', 'Its row is not in the sheet any more', 'The app added it before. It does not add it again by itself.'); continue; }
      if (!isNew) { bad(u, 'norow', 'No row for this revision', `${eC ? 'Sent to client ' + weekOf(r.sent_at) : 'Sent to sales ' + weekOf(r.sales_at)}. Add its row by hand, or press Add a row.`, { add: true }); continue; }
    }
    if (row) used.add(row.row); if (!row && !txt(r.description)) { bad(u, 'nodesc', 'Revision has no description', 'It waits until the drafter types one in the DGA app'); continue; }
    const full = isNew || (allow && !row), T = TAB.R, w = {}, put = (n, v) => { w[T[n]] = { v }; }; if (full) { Object.assign(w, received('R', rec)); put('desc', txt(r.description)); put('rev', rv); if (!row) { put('jn', jnText(u)); if (!txt(p.jn)) put('aq', aqCell(u)); } } if (full || eS || eC) { put('who', txt(r.drafter) || INI[p.assigned_drafter] || ''); put('pages', r.pages || ''); }
    if (r.sales_at && (full || eS || eC)) put('sales', weekOf(r.sales_at)); if (r.sent_at && (full || eC)) put('sent', weekOf(r.sent_at)); if (!r.sent_at && (full || eS)) { put('x', 'x'); if (r.sales_at) put('s', 's'); }
    if (!row) { push(u, `Revision: “${txt(r.description)}”`, Object.fromEntries(Object.entries(w).filter(([, x]) => x.v !== '')), null, made); continue; }
    push(u, step(r.sales_at, r.sent_at, isNew, true, eS, eC, 'Revision'), fit(u, row, w, !!r.sent_at && (full || eC), { pages: isNew ? txt(r.pages) : '', sales: eS ? weekOf(r.sales_at) : '', sent: eC ? weekOf(r.sent_at) : '' }), row, made);
  }
  wait.sort((a, b) => a.born - b.born); return { wait, check };
}
// The person's own changes to a line. Only the boxes shown can change, and each is checked.
function edited(it, edits) {
  const T = TAB[it.tab], cells = { ...it.cells }, over = {}; for (const e of it.edit) {
    if (!edits || !(e.c in edits)) continue; const v = txt(edits[e.c]).slice(0, 500); if (v === e.v) continue; over[e.n] = v; if (e.n === 'week' || e.n === 'sales' || e.n === 'sent') { if (!isWeek(v)) throw new Error(`${it.no}: write the week like ${K.week(new Date()).name}.`); if (e.n === 'week') Object.assign(cells, weekCells(it.tab, v)); else cells[e.c] = { v }; continue; }
    if (['items', 'pages', 'prod'].includes(e.n) && v && !/^\d{1,5}$/.test(v)) throw new Error(`${it.no}: ${e.t} must be a number.`); if (e.n === 'jn' && v && !/^\d{4,6}\b/.test(v)) throw new Error(`${it.no}: a JN starts with its number, like 13298 or 13298 P1.`); if (e.n === 'aq' && v && !/^(AQ)?\s*\d+/i.test(v)) throw new Error(`${it.no}: write the AQ# like AQ10690.`);
    if (v) cells[e.c] = { v: ['items', 'pages', 'prod', 'jn'].includes(e.n) ? num(v) : v }; else delete cells[e.c];
  }
  if (!it.row && !cells[T.jn] && !cells[T.aq]) throw new Error(`${it.no}: a row needs an AQ# or a JN.`); return { cells, over };
}
module.exports = { TAB, plan, edited, headsOk, nextRow, col, at, txt, split };
