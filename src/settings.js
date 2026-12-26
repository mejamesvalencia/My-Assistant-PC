// Settings, the folders in use, and the Test safety lock.
// The DGA app's settings file is only READ here. My Assistant never writes it.
const fs = require('fs'), path = require('path'), F = require('./folders'), K = require('./calc');
let file = '', prefsFile = '';
const DEF = { same: true, test: false, own: {}, look: 'dark', find: true, qip: true, note: true, win: true, tray: true, done: true, chk: true, wait: true, snd: false, auto: true, rec: true, ask: false };
const FLAGS = ['same', 'test', 'find', 'qip', 'note', 'win', 'tray', 'done', 'chk', 'wait', 'snd', 'auto', 'rec', 'ask'], KEYS = ['project', 'jip', 'qip', 'testProject', 'testJip'];
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_e) { return null; } };
let cur = null;
function get() {
  if (cur) return cur; const o = read(file) || {}, own = { ...(o.own || {}) };
  ['jip', 'qip'].forEach((k) => { if (typeof o[k] === 'string' && !own[k]) own[k] = o[k]; }); // main folders chosen in 0.4.0; "qip" is now also a switch
  let calc = K.DEF; try { calc = K.tidy(o.calc, K.DEF); } catch (_e) { /* keep the usual numbers */ } cur = { ...DEF, own, once: o.once || {}, calc }; FLAGS.forEach((k) => { if (typeof o[k] === 'boolean') cur[k] = o[k]; }); if (['dark', 'light', 'system'].includes(o.look)) cur.look = o.look;
  return cur;
}
function put(v) { cur = { ...get(), ...v }; fs.writeFileSync(file + '.tmp', JSON.stringify(cur, null, 1)); fs.renameSync(file + '.tmp', file); return cur; }
function set(key, value) { if (key === 'look' ? !['dark', 'light', 'system'].includes(value) : !FLAGS.includes(key) || typeof value !== 'boolean') throw new Error('Unknown setting.'); if (key === 'same' && !value) return put({ same: false, own: filled() }); return put({ [key]: value }); }
// Turning "Same as the DGA app" off starts from the folders in use now.
const filled = () => { const own = { ...get().own }, d = dgaFolders(); KEYS.forEach((k) => { if (!own[k] && d[k]) own[k] = d[k]; }); return own; };
function setFolder(key, p) {
  if (!KEYS.includes(key)) throw new Error('Unknown folder.'); p = String(p || '').trim().replace(/^"(.*)"$/, '$1').trim();
  if (p && (!path.isAbsolute(p) || /[\r\n]/.test(p))) throw new Error('That is not a full folder path.');
  return put({ same: false, own: { ...(get().same ? filled() : get().own), [key]: p } });
}
// What the DGA app on this PC uses (same rules as DGA app 0.3.10).
const prefs = () => read(prefsFile);
function dgaFolders() {
  const p = prefs() || {}, f = p.folders || {}, pick = (k, dk) => (f[dk] && F.isDir(f[dk]) ? f[dk] : F.findRoot(k, p.mainFolder));
  return { project: pick('project', 'dgaProject'), jip: pick('jip', 'dgaJip'), qip: pick('qip', 'dgaQip'), testProject: p.testFolder || '', testJip: p.testJipFolder || '' };
}
// A folder as the DGA app saved it ("@dgaJip\\Builder\\Job", part of a path, or another PC's path) → the folder on this PC, or null. Only for opening and reading.
function local(p) {
  if (!p) return null; const seg = String(p).split(/[\\/]+/).filter(Boolean), d = dgaFolders(), f = (prefs() || {}).folders || {}, ok = (x) => (x && F.isDir(x) ? x : null); if (seg.includes('..')) return null;
  const tok = /^@(dga|oz)(Project|Jip|Qip)$/.exec(seg[0]); if (tok) { const k = tok[2].toLowerCase(), r = (tok[1] === 'oz' && ok(f['oz' + tok[2]])) || d[k]; return r ? ok(path.join(r, ...seg.slice(1))) : null; }
  if (path.isAbsolute(String(p)) && ok(p)) return String(p); const low = seg.map((s) => s.toLowerCase());
  for (const k of ['project', 'jip', 'qip']) { const rel = F.REL[k].split(path.sep).map((s) => s.toLowerCase()), i = low.findIndex((_s, n) => rel.every((r, j) => low[n + j] === r)); if (d[k] && i >= 0) { const x = ok(path.join(d[k], ...seg.slice(i + rel.length))); if (x) return x; } } return null;
}
const setCalc = (v) => put({ calc: K.tidy(v, get().calc) });
const folders = () => { const s = get(), d = s.same ? dgaFolders() : s.own, o = {}; KEYS.forEach((k) => { o[k] = d[k] || ''; }); return o; };
// The folder a search uses. In Test, JIP is the Test JIP folder and never the official one. QIP has no test folder and is only read.
function root(kind) { const f = folders(), p = kind === 'jip' && get().test ? f.testJip : f[kind]; return p && F.isDir(p) ? p : null; }
const real = (p) => { let r = path.resolve(String(p)); try { r = fs.realpathSync.native(r); } catch (_e) { /* not on this PC */ } return process.platform === 'win32' ? r.toLowerCase() : r; };
const inside = (p, r) => { if (!p || !r) return false; const x = path.relative(real(r), real(p)); return !!x && x !== '..' && !x.startsWith('..' + path.sep) && !path.isAbsolute(x); };
const samePath = (a, b) => !!a && !!b && real(a) === real(b);
const dgaOnTest = (p) => !!(p && p.testMode && p.testFolder && F.isDir(p.testFolder));
// app = what the DGA app last said about itself; uid = the person connected here.
function lock(app, uid) {
  const p = prefs(), f = folders(), out = [], add = (ok, yes, no, bad) => { out.push({ state: ok ? 'ok' : bad || 'stop', text: ok ? yes : no }); return ok; };
  add(!!(app && uid && app.user === uid), 'The DGA app is open and signed in.', app && app.user && uid ? 'The DGA app is signed in as someone else.' : app ? 'Sign in to the DGA app, and connect it here on the Jobs page.' : 'The DGA app is not open, or its version cannot take jobs from My Assistant yet.', 'wait');
  add(dgaOnTest(p), 'The DGA app is on Test.', !p ? 'The DGA app’s settings were not found on this PC.' : p.testMode ? 'The DGA app is on Test, but its Test Project folder was not found. It would use the real folders.' : 'The DGA app is not on Test, so it would use the real folders.');
  const has = add(F.isDir(f.testProject || '') && F.isDir(f.testJip || ''), 'Both test folders were found.', !f.testProject || !f.testJip ? 'Set both test folders. Without a Test JIP folder, the DGA app would use the real JIP folder.' : 'A test folder was not found on this PC.');
  if (has) {
    if (!get().same) add(!!p && samePath(f.testProject, p.testFolder) && samePath(f.testJip, p.testJipFolder), 'Both apps use the same test folders.', 'The test folders are not the same as in the DGA app.');
    const d = dgaFolders(), off = [f.project, f.jip, f.qip, d.project, d.jip, d.qip].filter(Boolean);
    add(![f.testProject, f.testJip].some((t) => off.some((o) => samePath(t, o) || inside(t, o) || inside(o, t))), 'The test folders are separate from the official folders.', 'A test folder is inside an official folder, or an official folder is inside it. Choose a separate one.');
  }
  return { ok: out.every((c) => c.state === 'ok'), checks: out };
}
// One job's own check while Test is on. saved = the project folder as the DGA database keeps it.
const C = (ok, text) => ({ state: ok ? 'ok' : 'stop', text });
const REAL = 'This project’s folder is not inside the test folder, so it is a real project. Use a project made while Test was on.';
function jobCheck(kind, { jip, saved, folder }) {
  const f = folders();
  if (kind === 'new') return !jip ? C(true, 'No JIP folder is linked. The project folder is made inside the test folder.') : inside(jip, f.testJip) ? C(true, 'The job folder is inside the Test JIP folder.') : C(false, 'The selected job folder is not inside the Test JIP folder. Select another one, or none.');
  const p = kind === 'jn' ? folder : saved; if (!p) return C(false, 'This project has no folder in the test folder. Use a project made while Test was on.');
  return C(path.isAbsolute(String(p)) && inside(p, f.testProject), 'This project’s folder is inside the test folder.').state === 'ok' ? C(true, 'This project’s folder is inside the test folder.') : C(false, REAL);
}
function view(app, uid) {
  const s = get(), f = folders(), p = prefs(), show = {}; KEYS.forEach((k) => { show[k] = { path: f[k], state: !f[k] ? 'none' : F.isDir(f[k]) ? 'ok' : 'missing' }; });
  const { own, once, ...flags } = s; return { ...flags, folders: show, prefs: !!p, lock: lock(app, uid), clash: !s.test && dgaOnTest(p) };
}
const once = (k) => { const o = get().once; if (o[k]) return false; put({ once: { ...o, [k]: true } }); return true; };
module.exports = { init: (f, p) => { file = f; prefsFile = p; cur = null; }, get, set, setFolder, setCalc, local, folders, root, lock, jobCheck, view, once, clash: () => !get().test && dgaOnTest(prefs()), KEYS };
