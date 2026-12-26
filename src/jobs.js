// Hands a confirmed job to the DGA app through a private folder on this PC. The DGA app does the creating.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
let dir, file, past;
const D = (n) => path.join(dir, n);
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_e) { return d; } };
const DAY = 864e5, old = (x) => Date.now() - x.at > 30 * DAY;
// History: what was sent in the last 30 days. It stays when a line is cleared from the Jobs page.
function note(v) { if (!past) return; const h = read(past, []), at = new Map(h.map((x) => [x.id, x])); for (const x of v) if (!x.check && !old(x)) at.set(x.id, { id: x.id, at: x.at, label: x.label, kind: x.kind, status: x.status, projectId: x.projectId || (x.meta || {}).root || (at.get(x.id) || {}).projectId || null, ...(x.test ? { test: true } : {}), ...((x.warn || []).length ? { check: true } : {}) }); const n = [...at.values()].filter((x) => !old(x)).sort((a, b) => a.at - b.at); if (JSON.stringify(n) === JSON.stringify(h)) return; fs.writeFileSync(past + '.tmp', JSON.stringify(n, null, 1)); fs.renameSync(past + '.tmp', past); }
const forget = (id) => { if (past) fs.writeFileSync(past, JSON.stringify(read(past, []).filter((x) => x.id !== id), null, 1)); };
const save = (v) => { try { note(v); } catch (e) { console.error('history', e.message); } const n = v.length - 100; fs.writeFileSync(file + '.tmp', JSON.stringify(v.filter((x, i) => i >= n || toMove(x, v)), null, 1)); fs.renameSync(file + '.tmp', file); };
// A JN was added but the folder still has to move: kept in the list until it is moved or cleared.
const toMove = (x, l) => x.kind === 'jn' && !x.check && x.status === 'done' && x.jnAdded && !x.moved && !(x.meta || {}).noFolder && !l.some((y) => y.at > x.at && y.kind === 'jn' && !y.check && y.status === 'done' && y.meta.root === x.meta.root && y.meta.jn === x.meta.jn);
const clean = (n) => path.basename(String(n)).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(-150);
function send({ job, quote, email, scan, label, meta }) {
  if (job.kind === 'jn' && job.mode === 'check') dropChecks();
  const id = Date.now() + '-' + crypto.randomBytes(4).toString('hex'), tmp = D(path.join('outgoing', id)); fs.mkdirSync(tmp, { recursive: true }); fs.mkdirSync(D('inbox'), { recursive: true });
  const put = (f, name) => { if (!f) return null; const n = clean(name || f.name); fs.writeFileSync(path.join(tmp, n), f.data); return n; };
  const j = { v: 1, ...job, quote: put(quote), email: put(email), scan: scan ? put(scan, scan.name.replace(/\.pdf$/i, '') + ' (scanned).pdf') : null };
  fs.writeFileSync(path.join(tmp, 'job.json'), JSON.stringify(j)); fs.renameSync(tmp, D(path.join('inbox', id)));
  const l = read(file, []); l.push({ id, label, kind: job.kind, at: Date.now(), status: 'waiting', projectId: job.projectId || null, ...(job.test ? { test: true } : {}), ...(job.kind === 'jn' ? { check: job.mode === 'check', meta: meta || {} } : {}) }); save(l); return { ...list(), sent: id };
}
function list() {
  const l = read(file, []); let ch = false;
  for (const x of l) { if (x.status !== 'waiting' && x.status !== 'working') continue; const r = read(D(path.join('results', x.id + '.json')), null);
    if (r) { Object.assign(x, { status: r.ok ? 'done' : 'failed', log: r.log || [], warn: r.warn || [], error: r.error || '', projectId: x.projectId || r.projectId || null }, x.kind !== 'jn' ? {} : x.check ? { preview: r.preview || null } : { jnAdded: !!r.jnAdded, moved: !!r.moved }); ch = true; continue; }
    const s = fs.existsSync(D(path.join('inbox', x.id))) ? 'waiting' : 'working'; if (s !== x.status) { x.status = s; ch = true; } }
  if (ch) save(l); const a = read(D('dga-app.json'), null);
  return { items: l.map((x) => (toMove(x, l) ? { ...x, toMove: true } : x)).reverse(), jn: !!a && Array.isArray(a.features) && a.features.includes('jn'), app: a && Date.now() - a.t < 25000 ? { user: a.user, version: a.version } : null };
}
function cancel(id) { const l = read(file, []), x = l.find((y) => y.id === id); if (x && x.status === 'waiting') { try { fs.mkdirSync(D('outgoing'), { recursive: true }); fs.renameSync(D(path.join('inbox', id)), D(path.join('outgoing', id))); fs.rmSync(D(path.join('outgoing', id)), { recursive: true, force: true }); forget(id); } catch (_e) { return list(); } } save(l.filter((y) => y.id !== id || y.status === 'working')); return list(); }
// Only the newest check matters. One still waiting is taken back; one the DGA app already took is just forgotten (a check changes nothing).
function dropChecks() { for (const x of read(file, []).filter((y) => y.check && y.status === 'waiting')) cancel(x.id); save(read(file, []).filter((y) => !y.check)); }
function setMoved({ root, jn }) { save(read(file, []).map((x) => (x.kind === 'jn' && !x.check && x.meta.root === root && x.meta.jn === jn && x.status === 'done' ? { ...x, moved: true } : x))); return list(); }
// The page names a check and which folder, never a path.
function folder(id, which) { const x = read(file, []).find((y) => y.id === id), p = x && x.preview; return (p && (which === 'existing' ? p.folderExistingPath : p.folderNowPath)) || null; }
const mark = (m) => { if (Object.keys(m).length) save(read(file, []).map((x) => (m[x.id] ? { ...x, ...m[x.id] } : x))); };
const applyWaiting = () => list().items.some((x) => !x.check && x.status === 'waiting');
// A test job never waits: if the DGA app has not taken it and Test is no longer safe, it is taken back.
function takeBack(why) { for (const x of list().items.filter((y) => y.test && !y.check && y.status === 'waiting')) { try { fs.mkdirSync(D('outgoing'), { recursive: true }); fs.renameSync(D(path.join('inbox', x.id)), D(path.join('outgoing', x.id))); } catch (_e) { continue; } fs.rmSync(D(path.join('outgoing', x.id)), { recursive: true, force: true }); mark({ [x.id]: { status: 'failed', log: [], warn: [], error: why } }); } }
const lastCheck = (root, jn) => { const x = list().items.find((y) => y.check && y.status === 'done' && y.preview && y.meta.root === root && y.meta.jn === jn); return x ? x.preview : null; };
module.exports = { init: (d, f, h) => { dir = d; file = f; past = h; note(read(file, [])); }, history: () => read(past, []).filter((x) => !old(x)).reverse(), send, list, cancel, dropChecks, setMoved, folder, mark, applyWaiting, takeBack, lastCheck };
