// Drafting Records: remembers the choices, reads the sheet and the DGA app, and writes what was confirmed. One thing at a time.
const G = require('./gsheet'), Q = require('./records'), D = require('./dga'), K = require('./calc');
let load, save, env, last = null, gids = {}, chain = Promise.resolve(); const KEEP = 30 * 864e5, MANY = 15;
const DEF = { id: '', title: '', mode: 'off', since: '', nojn: [], done: {}, left: {}, allow: {}, ignore: {}, alias: {}, tests: [], log: [], seen: [], at: 0, err: '' };
const get = () => ({ ...DEF, ...load() }), put = (v) => { const s = { ...get(), ...v }; save(s); return s; };
const one = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };
const slim = ({ cells, ...x }) => x;
function view(extra) { const s = get(); return { key: !!G.email(), email: G.email(), id: !!s.id, title: s.title, mode: s.mode, since: s.since, at: s.at, err: s.err, test: env.test(), wait: last && s.mode !== 'off' ? last.wait.map(slim) : [], check: last && s.mode !== 'off' ? last.check : [], log: s.log.filter((x) => Date.now() - x.at < KEEP).slice().reverse(), left: Object.keys(s.left).length + Object.values(s.ignore).filter((x) => x === 1).length, ready: !!last, many: s.mode === 'auto' && !!last && last.wait.filter((x) => !x.young).length > MANY, ...extra }; }
async function sheet() {
  const s = get(); if (!s.id) throw new Error('Choose the sheet first.'); const a = await G.about(s.id), P = Q.TAB.P, R = Q.TAB.R; for (const T of [P, R]) if (!a.tabs[T.name]) throw new Error(`The sheet has no ${T.name} tab, so nothing is written.`);
  const [p, r] = await G.read(s.id, [`${P.name}!A1:${P.last}`, `${R.name}!A1:${R.last}`]), v = { P: p, R: r }; for (const k of ['P', 'R']) if (!Q.headsOk(k, v[k])) throw new Error(`The columns in ${Q.TAB[k].name} have moved, so nothing is written. Tell Claude, so the app can be updated.`); gids = { P: a.tabs[P.name].gid, R: a.tabs[R.name].gid }; return { v, tabs: a.tabs, title: a.title };
}
async function read() {
  await env.need(); const s = get(), tests = [...new Set([...s.tests, ...env.tests()])]; if (tests.length !== s.tests.length) put({ tests }); const [projects, revisions, sh] = await Promise.all([D.projects(true), D.revisions(true), sheet()]);
  if (!D.dated()) throw new Error('The dates could not be read from the DGA app, so nothing is written.'); last = Q.plan({ projects, revisions, sheet: sh.v, st: get() }); put({ at: Date.now(), err: '', title: sh.title }); return sh;
}
// Reads again just before writing, so a row someone typed a moment ago is seen. "picks" = null means everything that is old enough.
async function write(picks, auto) {
  if (env.test()) throw new Error('Test is on, so nothing is written to the official sheet. Turn Test off in Settings first.');
  const sh = await read(), s = get(), out = [], cells = [], next = { P: 0, R: 0 }, free = (k) => { const n = Q.nextRow(k, sh.v[k], next[k]); next[k] = n + 1; return n; }; let moved = 0; if (s.mode === 'off') throw new Error('Filling is off.');
  const list = picks ? picks.map((x) => { const it = last.wait.find((y) => y.key === x.key); if (!it || it.sig !== x.sig) { moved++; return null; } return { it, ...Q.edited(it, x.edits) }; }).filter(Boolean) : last.wait.filter((x) => !x.young).map((it) => ({ it, cells: it.cells, over: {} }));
  if (auto && list.length > MANY) return { n: 0 };
  for (const x of list) { const k = x.it.tab, T = sh.tabs[Q.TAB[k].name], row = x.it.row || free(k); if (row > T.rows) throw new Error(`${Q.TAB[k].name} has no empty rows left. Add rows at the bottom of the tab first.`); for (const [c, v] of Object.entries(x.cells)) cells.push({ gid: T.gid, row, col: Q.col(c), v: v.v, fmt: v.fmt, k }); out.push({ ...x, row, gid: T.gid }); }
  if (cells.length) {
    await G.write(s.id, cells); const t = get(), done = { ...t.done }, alias = { ...t.alias }, ignore = { ...t.ignore }, log = t.log.filter((x) => Date.now() - x.at < KEEP);
    out.forEach((x) => { if (!x.it.row) done[x.it.key] = 1; if ('jn' in x.over || 'aq' in x.over) alias[x.it.key] = { jn: Q.txt((x.cells[Q.TAB[x.it.tab].jn] || {}).v), aq: Q.txt((x.cells[Q.TAB[x.it.tab].aq] || {}).v) }; ['pages', 'sales', 'sent', 'jn', 'aq'].forEach((n) => { if (!(n in x.over)) return; const e = x.it.edit.find((y) => y.n === n); if (e && e.v) ignore[`${x.it.key}|${n}|${e.v}`] = 2; 
      }); log.push({ at: Date.now(), no: x.it.no, title: x.it.title, text: x.it.text.replace(/^(New row in \w+|Row \d+ in \w+)/, (m) => (x.it.row ? m : `${m}, row ${x.row}`)), tab: x.it.tab, row: x.row, gid: x.gid, auto: !!auto, ...(Object.keys(x.over).length ? { own: true } : {}) }); });
    put({ done, alias, ignore, log });
    // Looks at the sheet again: every cell must now hold what was written.
    const after = await read(), wrong = [...new Set(cells.filter((c) => { const v = ((after.v[c.k][c.row - 1] || [])[c.col]); return c.v === null ? Q.txt(v) !== '' : typeof c.v === 'number' ? Math.abs(Number(v) - c.v) > 1e-6 || Q.txt(v) === '' : Q.txt(v) !== Q.txt(c.v); }).map((c) => `${Q.TAB[c.k].name} row ${c.row}`))];
    if (wrong.length) throw new Error(`Written, but ${wrong.slice(0, 5).join(', ')} does not show what was written. Someone may have typed there at the same time. Please check it.`);
  }
  return { n: out.length, moved };
}
const fail = (e) => { put({ err: e.message }); return view(); };
const check = () => one(async () => { if (get().mode === 'off') return view(); try { await read(); return view(); } catch (e) { return fail(e); } });
const add = (picks) => one(async () => { try { const r = await write(picks); return view({ said: `${r.n} line${r.n === 1 ? '' : 's'} written to the sheet.${r.moved ? ` ${r.moved} changed since you looked, so ${r.moved === 1 ? 'it was' : 'they were'} not written. Check ${r.moved === 1 ? 'it' : 'them'} again.` : ''}` }); } catch (e) { return fail(e); } });
async function mode(m) {
  if (!['off', 'ask', 'auto'].includes(m)) throw new Error('Unknown choice.'); const s = get(); if (m !== 'off' && (!G.email() || !s.id)) throw new Error('Connect the sheet first.');
  if (m !== 'off' && !s.since) { await env.need(); const l = await D.projects(true); put({ since: K.iso(new Date()), nojn: l.filter((p) => !Q.txt(p.jn)).map((p) => p.id) }); } put({ mode: m, err: '' }); if (m === 'off') { last = null; return view(); } return check();
}
// Starting earlier can bring many lines at once, so it always goes back to asking first.
function since(d) { const s = get(), t = K.iso(new Date()), min = new Date(); min.setDate(min.getDate() - 60); if (!K.isDate(d) || d > t || d < K.iso(min)) throw new Error('Choose a day in the last 60 days.'); put({ since: d, mode: s.mode === 'auto' && d < s.since ? 'ask' : s.mode }); return check(); }
async function link(url) { const id = G.idOf(url); if (!id) throw new Error('This is not a Google Sheets link. Open the sheet and copy the whole address.'); const a = await G.about(id); for (const T of [Q.TAB.P, Q.TAB.R]) if (!a.tabs[T.name]) throw new Error(`“${a.title}” has no ${T.name} tab. Is it the right sheet?`); const s = get(); put({ id, title: a.title, err: '', ...(s.id && s.id !== id ? { mode: 'off', done: {}, alias: {}, left: {}, allow: {}, ignore: {}, since: '', nojn: [] } : {}) }); if (s.id !== id) last = null; return view(); }
const flag = (box, id) => { const s = get(); put({ [box]: { ...s[box], [id]: 1 } }); return check(); };
function skip({ key, sig }) { const it = last && last.wait.find((x) => x.key === key && x.sig === sig); if (!it) throw new Error('This line has changed. Press Check now.'); return flag('left', it.row ? key + '|' + sig : key); }
function solve({ id, how }) { const c = last && last.check.find((x) => x.id === id); if (!c) throw new Error('This line has changed. Press Check now.'); if (how === 'add') { if (!c.add) throw new Error('A row cannot be added for this one.'); return flag('allow', c.key); } return flag('ignore', id); }
const back = () => { put({ left: {}, ignore: Object.fromEntries(Object.entries(get().ignore).filter(([, x]) => x === 2)) }); return check(); };
const urlOf = (tab, row) => { const s = get(); if (!s.id) throw new Error('Choose the sheet first.'); const l = s.log.slice().reverse().find((x) => x.tab === tab && x.gid != null), gid = gids[tab] != null ? gids[tab] : l && l.gid; return `https://docs.google.com/spreadsheets/d/${s.id}/edit${gid != null && tab ? `#gid=${gid}${Number(row) > 0 ? `&range=A${Number(row)}` : ''}` : ''}`; };
// Every few minutes while the app is open. Automatic writes; Ask me first only tells once about new lines.
const tick = () => one(async () => {
  const s = get(); if (s.mode === 'off' || !G.email() || !s.id) return null; try { if (s.mode === 'auto' && !env.test()) await write(null, true); else await read(); } catch (e) { put({ err: e.message }); return null; }
  const t = get(), big = t.mode === 'auto' && last.wait.filter((x) => !x.young).length > MANY, keys = last.wait.map((x) => x.key + x.sig), fresh = keys.filter((k) => !t.seen.includes(k)).length; put({ seen: keys }); return fresh && (t.mode === 'ask' || big) ? last.wait.length : null;
});
module.exports = { init: (l, s, e) => { load = l; save = s; env = e; last = null; }, view, check, add, mode, since, link, skip, solve, back, urlOf, tick, sheet, key: (t) => { G.setKey(t); return view(); }, forget: () => { G.forget(); put({ mode: 'off' }); last = null; return view(); } };
