// My Assistant for PC 0.14.0: Work > Home, Jobs, Projects, Timeline, Insights, Tools, Records. Personal > Home, The Valencia Daily, Mails, Money, Inventory, Interests. Both > Calendar, Chat, Vault, Connections, My PCs, Settings.
// Work reads emails, quotes and folders, and never changes, moves or deletes those files. The Personal side is in src/me.js.
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, clipboard, nativeTheme, globalShortcut, protocol } = require('electron');
const fs = require('fs'), path = require('path');
const { readMail } = require('./src/mail'), { readQuote, nameInfo } = require('./src/quote'), { decide } = require('./src/queue'), F = require('./src/folders'), D = require('./src/dga'), Jobs = require('./src/jobs'), U = require('./src/update'), S = require('./src/settings'), Note = require('./src/notify'), K = require('./src/calc'), H = require('./src/home'), T = require('./src/timeline'), I = require('./src/insights'), Pack = require('./src/pack'), { compare } = require('./src/compare'), { check: checkNote } = require('./src/note'), GS = require('./src/gsheet'), Rec = require('./src/book'), { honest } = require('./src/records'), Me = require('./src/me');
protocol.registerSchemesAsPrivileged([{ scheme: 'mailview', privileges: { standard: true, secure: true } }]); // one opened email, see src/postbox.js
let win, quitting = false; const files = new Map(); let seq = 0;
const store = (n) => path.join(app.getPath('userData'), n);
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(store(n), 'utf8')); } catch (_e) { return d; } };
function save(n, v) { const t = store(n + '.tmp'); fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, store(n)); }
const root = (k) => S.root(k);
const on = (name, fn) => ipcMain.handle(name, async (_e, a) => { try { return await fn(a || {}); } catch (e) { console.error(name, e); return { error: e.message || String(e) }; } });
async function quote(name, data, src) {
  const id = 'q' + (++seq); files.set(id, { name, data, src }); let q;
  try { q = await readQuote(data, name); } catch (_e) { q = { fileName: name, items: [], customer: [], notes: [], header: [], unread: true, ...nameInfo(name), rv: '' }; }
  const plan = decide(q.items); if (q.totalItems && q.totalItems !== q.items.length) { plan.kind = 'unknown'; plan.short = `${q.items.length} of ${q.totalItems} items read`; }
  return { ...q, id, plan, items: undefined, count: q.totalItems || q.items.length };
}
async function openFile({ file, name, bytes }) {
  const nm = name || path.basename(file || ''), ext = path.extname(nm).toLowerCase();
  if (ext === '.eml') return { error: 'This is an .eml file. In Outlook, save the email as MSG (browser: Download as MSG), then drop that file.' };
  if (ext !== '.msg' && ext !== '.pdf') return { error: 'Only Outlook .msg emails and quote PDFs can be used here.' };
  const data = bytes ? Buffer.from(bytes) : fs.readFileSync(file);
  if (ext === '.pdf') return { file: nm, mail: null, quotes: [await quote(nm, data, file)] };
  const mid = 'm' + (++seq); files.set(mid, { name: nm, data });
  const m = readMail(data), pdfs = m.pdfs; delete m.pdfs; delete m.msgs; const all = [];
  for (const p of pdfs) all.push(await quote(p.name, p.data));
  const isQ = (q) => /quote|\bAQ\s*-?\d|_AQ\d|\bQN\s*-?\d/i.test(q.fileName) || q.full;
  const quotes = all.filter(isQ).sort((a, b) => { const k = (q) => { const n = nameInfo(q.fileName); return n.date + String(n.rv + 1).padStart(3, '0'); }; return k(b).localeCompare(k(a)); });
  return { file: nm, mid, mail: m, quotes, others: all.filter((q) => !isQ(q)).map((q) => q.fileName) };
}
on('open', openFile);
on('browse', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose an Outlook email or a quote PDF', filters: [{ name: 'Outlook email or quote PDF', extensions: ['msg', 'pdf'] }], properties: ['openFile'] }); return r.canceled ? null : openFile({ file: r.filePaths[0] }); });
on('find', async ({ kind, builder, address }) => { const r = root(kind); return { root: r, ...(await F.search(r, builder, address)) }; });
on('setRoot', async ({ kind }) => { const r = await dialog.showOpenDialog(win, { title: `Choose your ${kind.toUpperCase()} main folder`, properties: ['openDirectory'] }); if (r.canceled) return null; S.setFolder(S.get().test && kind === 'jip' ? 'testJip' : kind === 'qip' ? 'qip' : 'jip', r.filePaths[0]); return { ok: true }; });
on('pickFolder', async ({ kind }) => { const r = await dialog.showOpenDialog(win, { title: 'Select this job’s folder', defaultPath: root(kind) || undefined, properties: ['openDirectory'] }); return r.canceled ? null : { path: r.filePaths[0], name: path.basename(r.filePaths[0]) }; });
on('sales', ({ folder }) => F.salesQuotes(folder));
on('readSales', ({ file }) => quote(path.basename(file), fs.readFileSync(file), file));
on('view', async ({ id, file }) => {
  let f = file; if (id) { const q = files.get(id); f = q.src; if (!f) { const d = path.join(app.getPath('temp'), 'my-assistant-quotes'); fs.mkdirSync(d, { recursive: true }); f = path.join(d, path.basename(q.name)); fs.writeFileSync(f, q.data); } }
  if (!/\.pdf$/i.test(f)) return { error: 'Only PDFs can be opened here.' }; const e = await shell.openPath(f); return e ? { error: e } : { ok: true };
});
on('pending', () => load('pending.json', []));
on('addPending', ({ rows }) => { const l = load('pending.json', []); l.push(...rows); save('pending.json', l); return l; });
on('removePending', ({ id }) => { const l = load('pending.json', []).filter((x) => x.id !== id); save('pending.json', l); return l; });
on('flipUrgent', ({ id }) => { const l = load('pending.json', []).map((x) => (x.id === id ? { ...x, urgent: !x.urgent } : x)); save('pending.json', l); return l; });
// The DGA sign-in is kept as a token encrypted by Windows. The password is never saved.
const tok = () => store('dga.bin');
D.init({ get: () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(tok()))); } catch (_e) { return null; } }, set: (v) => { try { if (v && safeStorage.isEncryptionAvailable()) fs.writeFileSync(tok(), safeStorage.encryptString(JSON.stringify(v))); else fs.rmSync(tok(), { force: true }); } catch (e) { console.error('token', e.message); } } });
on('dgaStatus', () => D.status()); on('dgaSignIn', ({ email, password }) => D.signIn(String(email).trim(), String(password))); on('dgaSignOut', () => { line = null; ins = null; dueMade.clear(); return D.signOut(); });
on('jobs', () => Jobs.list()); on('jobCancel', ({ id }) => Jobs.cancel(id));
on('jobMoved', (a) => Jobs.setMoved(a)); on('jobDropChecks', () => { Jobs.dropChecks(); return Jobs.list(); });
on('openFolder', async ({ id, which }) => { const f = Jobs.folder(id, which); if (!f || !F.isDir(f)) return { error: 'This folder is not on this PC.' }; const e = await shell.openPath(f); return e ? { error: e } : { ok: true }; });
on('update', ({ act }) => U.run(act));
// The Test safety lock. The page shows it, but this is what stops a job.
const lockNow = () => S.lock(Jobs.list().app, D.uid());
async function jobCheck(job) {
  if (job.kind !== 'jn') return S.jobCheck(job.kind, { jip: job.jip, saved: job.kind === 'new' ? null : await D.folderOf(job.projectId) });
  const p = Jobs.lastCheck(job.projectId, job.jn); if (!p) return { state: 'wait', text: 'The DGA app has not checked this project yet.' };
  if (job.expectFolder !== undefined && (job.expectFolder || null) !== (p.folderNowPath || null)) return { state: 'stop', text: 'The folder has changed since the check. Press Check again.' }; return S.jobCheck('jn', { folder: p.folderNowPath });
}
async function gate(job, uid) {
  if (!S.get().test) { if (S.clash()) throw new Error('The DGA app is on Test, but My Assistant is not. Turn Test off in the DGA app, or on here in Settings.'); return; }
  const l = S.lock(Jobs.list().app, uid), bad = [...l.checks, await jobCheck(job)].find((c) => c.state !== 'ok'); if (bad) throw new Error('Safety lock: ' + bad.text);
}
on('guard', jobCheck);
const view = () => ({ ...S.view(Jobs.list().app, D.uid()), askTaken: S.get().ask && !keyOk });
const look = () => { nativeTheme.themeSource = S.get().look; if (win && !win.isDestroyed()) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0a0a0c' : '#f5f5f7'); };
const startup = () => { if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: S.get().win }); };
on('settings', view);
on('setting', ({ key, value }) => {
  if (key === 'test' && value !== S.get().test && Jobs.applyWaiting()) throw new Error('A job is still waiting for the DGA app. Let it finish, or cancel it on the Jobs page, before you turn Test on or off.');
  S.set(key, value); if (key === 'look') look(); if (key === 'win') startup(); if (key === 'ask') setAsk(); if (key === 'tray') Note.setTray(value); if (key === 'test') Jobs.dropChecks(); return view();
});
on('folder', async ({ key, act, value }) => {
  if (!S.KEYS.includes(key)) throw new Error('Unknown folder.'); const now = S.folders()[key];
  if (act === 'open') { if (!now || !F.isDir(now)) throw new Error('This folder was not found on this PC.'); const e = await shell.openPath(now); if (e) throw new Error(e); return view(); }
  if (act === 'browse') { const r = await dialog.showOpenDialog(win, { title: 'Choose the folder', defaultPath: now || undefined, properties: ['openDirectory'] }); if (r.canceled) return view(); S.setFolder(key, r.filePaths[0]); }
  else if (act === 'paste') { const t = String(await clipboard.readText()).trim(); if (!t) throw new Error('Nothing to paste. Copy the folder path first.'); S.setFolder(key, t); }
  else S.setFolder(key, act === 'clear' ? '' : value); return view();
});
on('sample', () => { if (!Note.pop('Job finished', 'This is a sample from My Assistant.', S.get().snd)) throw new Error('Notifications are not available on this PC.'); return { ok: true }; });
// ---- Home, Projects and Tools. All of these only read.
const need = async () => { const s = await D.status(); if (!s.on) throw new Error(s.error || 'Connect the DGA app on the Jobs page first.'); };
// Archiving a job as Cancelled, Waiting or On-Hold is not sending it to the client (see honest() in src/records.js). The ones seen are remembered in unsent.json.
const both = async (fresh) => { const [l, r] = await Promise.all([D.projects(fresh), D.revisions(fresh)]), was = load('unsent.json', {}), h = honest(l, r, was, true); if (JSON.stringify(h.fake) !== JSON.stringify(was)) save('unsent.json', h.fake); return [l, h.revisions]; };
on('home', async ({ fresh }) => { await need(); const [l, r] = await both(fresh); return { ...H.home(l, r, S.get().calc.breaks), at: Date.now(), dated: D.dated() }; });
on('projects', async ({ q, fresh }) => { await need(); return H.search(await D.projects(fresh), q); });
// Work timeline. The last one built is kept for its week, range and job cards.
let line = null; const lined = () => { if (!line) throw new Error('Press Refresh to read the timeline again.'); return line; };
on('timeline', async ({ fresh }) => { await need(); const [[l, r], due] = await Promise.all([both(fresh), D.dueMoves(fresh)]); line = T.build(l, r, S.get().calc.breaks, new Date(), due || []); return { ...T.show(line), at: Date.now(), dated: D.dated(), noDue: !due }; });
on('timeSum', ({ w1, w2 }) => T.sum(lined(), w1, w2)); on('timeWhy', ({ id, n }) => T.why(lined(), id, n)); on('timeCopy', ({ w1, w2 }) => { clipboard.writeText(T.report(T.sum(lined(), w1, w2))); return { ok: true }; });
// DGA Insights. Everything is read again after a minute; the questions themselves are answered in src/insights.js.
let ins = null; const kept = () => { const o = load('insights.json', {}); return { jobs: o.jobs || {}, brief: o.brief || {}, parts: { late: true, pri: true, sales: true, next: true, load: false, ...(o.parts || {}) } }; };
async function insight(fresh) {
  await need(); const day = K.iso(new Date()), key = D.uid() + day + JSON.stringify(S.get().calc.breaks); if (!fresh && ins && ins.key === key && Date.now() - ins.at < 60000) { ins.c.notes = kept().jobs; return ins.c; }
  const [[l, r], due, act] = await Promise.all([both(fresh), D.dueMoves(fresh), D.activity(fresh)]), breaks = S.get().calc.breaks, c = I.context(T.build(l, r, breaks, new Date(), due || []), { ...act, uid: D.uid(), notes: kept().jobs, breaks }); c.noDue = !due; ins = { key, at: Date.now(), c }; return c;
}
on('insTry', async ({ fresh }) => { const c = await insight(fresh); return { tries: I.tries(c), at: ins.at, first: c.first, from: c.tl.weeks[0].from }; });
on('insAsk', async ({ q, spec }) => { const c = await insight(); if (!spec && !String(q || '').trim()) throw new Error('Type a question first.'); const s = spec && Array.isArray(spec.ids) ? spec : I.read(c, String(q).slice(0, 300)), a = I.answer(c, s); return { ...a, text: I.text(a) }; });
on('insNote', ({ key, text }) => { if (!/^[0-9a-f-]{36}\|\d{1,3}$/i.test(String(key))) throw new Error('Unknown job.'); const o = kept(), t = String(text || '').trim().slice(0, 500); if (t) o.jobs[key] = t; else delete o.jobs[key]; save('insights.json', o); return { ok: true }; });
on('brief', async ({ per, fresh }) => { const c = await insight(fresh), b = I.brief(c, per), o = kept(); return { ...b, at: ins.at, parts: o.parts, notes: o.brief[b.name] || '' }; });
on('briefSet', ({ part, value, name, notes }) => { const o = kept(); if (part) { if (!I.PARTS[part]) throw new Error('Unknown part.'); o.parts[part] = !!value; } else { const t = String(notes || '').slice(0, 4000); delete o.brief[name]; if (t.trim()) o.brief[String(name).slice(0, 40)] = t; Object.keys(o.brief).slice(0, -60).forEach((k) => delete o.brief[k]); } save('insights.json', o); return { ok: true }; });
// Shop drawing deadlines for "Coming up": only projects whose delivery date was typed here, worked out exactly like their Job Pack.
const dueMade = new Map();
async function dueRows(fresh) {
  const c = await insight(), l = load('deadlines.json', {}), today = K.iso(new Date()), out = [], seen = new Set(); if (fresh) dueMade.clear();
  for (const r of c.tl.rows) { const x = r.rounds[r.rounds.length - 1], t = l[r.root]; if (!t || !t.delivery || t.delivery < today || seen.has(r.root) || x.sent || x.hold || !x.open || seen.size >= 12) continue; seen.add(r.root); const k = r.root + JSON.stringify([t, S.get().calc]); try { if (!dueMade.has(k)) dueMade.set(k, (await packOf(r.id)).deadline); } catch (e) { console.error('deadline', e.message); continue; } const d = dueMade.get(k); if (d.ok) out.push({ id: r.id, n: null, no: r.jn || r.aq || 'No number', ad: r.address, t: `Shop drawings to submit by ${d.send}, for delivery on ${d.delivery}${d.late ? '. That date has passed' : ''}`, day: d.sendIso }); }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
on('briefDue', async ({ fresh }) => ({ rows: await dueRows(fresh) }));
// The small Ask window: off at first, opens with Ctrl + Alt + A, and stays on top.
let small = null, keyOk = true; const KEYS_ = 'Control+Alt+A';
function askWin() {
  if (small && !small.isDestroyed()) { if (small.isVisible() && small.isFocused()) { small.hide(); return; } small.show(); small.focus(); small.webContents.send('shown'); return; }
  small = new BrowserWindow({ width: 480, height: 520, minWidth: 380, minHeight: 240, alwaysOnTop: true, skipTaskbar: false, minimizable: false, maximizable: false, fullscreenable: false, title: 'Ask', autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#141418' : '#ffffff', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  small.setAlwaysOnTop(true, 'floating'); small.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); small.webContents.on('will-navigate', (e) => e.preventDefault()); small.on('closed', () => { small = null; }); small.loadFile(path.join(__dirname, 'ui', 'ask.html'));
}
function setAsk() { globalShortcut.unregister(KEYS_); keyOk = true; if (S.get().ask) keyOk = globalShortcut.register(KEYS_, askWin); else if (small && !small.isDestroyed()) small.close(); }
on('askClose', () => { if (small && !small.isDestroyed()) small.hide(); return { ok: true }; });
on('askOpen', ({ q }) => { if (small && !small.isDestroyed()) small.hide(); showWin(); Me.toWork(); if (win && !win.isDestroyed()) win.webContents.send('ask', String(q || '').slice(0, 300)); return { ok: true }; });
on('history', () => Jobs.history());
const places = async (id) => { const p = await D.full(id), m = p.partial_root && (!p.folder_path || !p.jip_path) ? await D.full(p.partial_root) : p; return { base: S.local(p.folder_path || m.folder_path), jip: S.local(p.jip_path || m.jip_path), saved: { project: !!(p.folder_path || m.folder_path), jip: !!(p.jip_path || m.jip_path) } }; };
const typed = (root) => load('deadlines.json', {})[root] || {};
on('project', async ({ id, fresh }) => { await need(); const [l, r] = await both(fresh), p = H.one(l, r, id, S.get().calc.breaks), w = await places(id); return { ...p, has: { project: !!w.base, jip: !!w.jip }, saved: w.saved }; });
on('trail', async ({ id }) => { await need(); const [l, r] = await both(), fam = H.family(l, id); if (!fam.length) throw new Error('This project was not found in the DGA app.'); const t = await D.trail(fam.map((x) => x.id)); return { items: H.history(l, r, id, t), missing: t.missing }; });
async function packOf(id) {
  await need(); const [l, r] = await both(), p = H.one(l, r, id, S.get().calc.breaks), w = await places(id), k = await Pack.build(p, w.base, w.jip), t = typed(p.root), type = t.type || k.type, delivery = t.delivery || (k.hint ? k.hint.date : ''), pages = t.pages || p.pages || '';
  return { ...k, folder: !!w.base, calc: { type, delivery, pages, measure: t.measure == null ? '' : t.measure, lead: k.lead, from: t.delivery ? 'typed' : k.hint ? 'note' : '' }, deadline: K.deadline({ type, delivery, pages, measure: t.measure, lead: k.lead }, S.get().calc) };
}
on('pack', ({ id }) => packOf(id));
on('openProject', async ({ id, which }) => { await need(); const w = await places(id), f = which === 'jip' ? w.jip : w.base; if (!f) throw new Error(w.saved[which === 'jip' ? 'jip' : 'project'] ? 'This folder was not found on this PC. Check that OneDrive is running.' : 'No folder is saved for this project in the DGA app.'); const e = await shell.openPath(f); if (e) throw new Error(e); return { ok: true }; });
on('deadline', (a) => K.deadline(a, S.get().calc));
on('saveDeadline', ({ root, delivery, pages, type, measure }) => { if (!/^[0-9a-f-]{36}$/i.test(String(root))) throw new Error('Unknown project.'); const l = load('deadlines.json', {}); l[root] = { ...(K.isDate(delivery) ? { delivery } : {}), ...(Number(pages) > 0 ? { pages: Number(pages) } : {}), ...(K.TYPES[type] ? { type } : {}), ...(measure !== '' && measure != null && Number(measure) >= 0 ? { measure: Number(measure) } : {}), at: Date.now() }; save('deadlines.json', l); return { ok: true }; });
on('calc', ({ calc }) => { S.setCalc(calc); return view(); });
on('print', () => new Promise((ok) => win.webContents.print({ printBackground: false }, (done, why) => ok(done || /cancel/i.test(why || '') ? { ok: true } : { error: 'Printing did not work: ' + why }))));
on('copy', ({ text }) => { clipboard.writeText(String(text).slice(0, 60000)); return { ok: true }; });
on('claude', async ({ text }) => { clipboard.writeText(String(text).slice(0, 60000)); await shell.openExternal('https://claude.ai/new'); return { ok: true }; });
// Quote compare
const read = new Map();
async function keepQuote(q, extra) { if (q.scanned) throw new Error(`${q.fileName} is a scan, so it cannot be compared.`); if (!q.items.length) throw new Error(`No items were found in ${q.fileName}. Is it a DGA quote?`); const id = 'c' + (++seq); if (read.size > 30) read.clear(); read.set(id, q); return { id, name: q.fileName, aq: q.aq, count: q.items.length, ...extra }; }
on('cmpFile', async ({ file, name, bytes, ask }) => { if (ask) { const r = await dialog.showOpenDialog(win, { title: 'Choose a quote PDF', filters: [{ name: 'Quote PDF', extensions: ['pdf'] }], properties: ['openFile'] }); if (r.canceled) return null; file = r.filePaths[0]; } const nm = name || path.basename(file || ''); if (!/\.pdf$/i.test(nm)) throw new Error('Only quote PDFs can be compared.'); let q; try { q = await readQuote(bytes ? Buffer.from(bytes) : fs.readFileSync(file), nm); } catch (_e) { throw new Error(`${nm} could not be read.`); } return keepQuote(q); });
on('cmpProject', async ({ id }) => {
  await need(); const [l, r] = await both(), p = H.one(l, r, id, S.get().calc.breaks), w = await places(id); if (!w.base && !w.jip) throw new Error('This project’s folders were not found on this PC, so its quotes cannot be read.'); const got = [], bad = [];
  for (const x of F.projectQuotes(w.base, w.jip, p.aq).filter((q) => !q.other && !q.variation).slice(0, 6)) { if (got.length === 2) break; try { got.push(await keepQuote(await Pack.quoteOf(x), { where: x.where })); } catch (e) { bad.push(e.message); } }
  return { a: got[1] || null, b: got[0] || null, text: (got.length === 2 ? '' : got.length ? 'Only one readable quote was found for this project. Drop the other one.' : 'No readable quote was found for this project. Drop two quotes.') + (bad.length ? ' ' + bad.join(' ') : '') };
});
on('cmpRun', async ({ a, b }) => { const x = read.get(a), y = read.get(b); if (!x || !y) throw new Error('Choose both quotes again.'); const r = compare(x, y); let match = []; if (y.aq && (await D.status()).on) { try { const k = D.dig(y.aq); match = (await D.projects()).filter((p) => D.dig(p.aq_jn) === k && p.zone !== 'archive' && !p.partial_root).map((p) => ({ id: p.id, jn: p.jn || '', aq: p.aq_jn || '', address: p.address || p.builder_address || '' })); } catch (_e) { /* the comparison still shows */ } } return { ...r, match }; });
on('note', async ({ file, name, bytes, ask }) => {
  if (ask) { const r = await dialog.showOpenDialog(win, { title: 'Choose the team note email', filters: [{ name: 'Outlook email', extensions: ['msg'] }], properties: ['openFile'] }); if (r.canceled) return null; file = r.filePaths[0]; }
  const nm = name || path.basename(file || ''); if (!/\.msg$/i.test(nm)) throw new Error(/\.eml$/i.test(nm) ? 'This is an .eml file. In Outlook, download the email as MSG.' : 'Only Outlook .msg emails can be checked here.');
  const m = readMail(bytes ? Buffer.from(bytes) : fs.readFileSync(file)), quotes = []; for (const p of m.pdfs) { if (!/quote|variation|\bAQ|_AQ|QN\d/i.test(p.name)) continue; let aq = nameInfo(p.name).aq; if (!aq) { try { aq = (await readQuote(p.data, p.name)).aq; } catch (_e) { /* named only */ } } quotes.push({ fileName: p.name, aq }); }
  let list = null, warn = ''; if ((await D.status()).on) { try { list = await D.projects(true); } catch (e) { warn = e.message; } } const r = checkNote(m, quotes, list); return { ...r, subject: m.subject, from: m.from, date: m.date, file: nm, warn };
});
// While something is being written, My PCs waits before it shuts this PC down.
let writing = 0; const hard = async (fn) => { writing++; try { return await fn(); } finally { writing--; } };
// Drafting Records. The Google key is kept encrypted by Windows, like the DGA sign-in. Everything about when and what to write is in src/book.js and src/records.js.
const gk = () => store('google.bin');
GS.init({ get: () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(gk()))); } catch (_e) { return null; } }, set: (v) => { if (!v) { fs.rmSync(gk(), { force: true }); return; } if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the key on this PC, so it was not saved.'); fs.writeFileSync(gk(), safeStorage.encryptString(JSON.stringify(v))); } });
Rec.init(() => load('records.json', {}), (v) => save('records.json', v), { need, test: () => S.get().test || S.clash(), tests: () => [...Jobs.list().items, ...Jobs.history()].filter((x) => x.test && x.kind === 'new' && x.projectId).map((x) => x.projectId) });
on('rec', () => Rec.view()); on('recCheck', () => Rec.check()); on('recForget', () => Rec.forget()); on('recBack', () => Rec.back());
on('recKey', async () => { const r = await dialog.showOpenDialog(win, { title: 'Choose the Google key file', filters: [{ name: 'Google key file', extensions: ['json'] }], properties: ['openFile'] }); if (r.canceled) return Rec.view(); if (fs.statSync(r.filePaths[0]).size > 20000) throw new Error('This is not the Google key file.'); return Rec.key(fs.readFileSync(r.filePaths[0], 'utf8')); });
on('recLink', ({ url }) => Rec.link(url)); on('recMode', ({ mode }) => Rec.mode(mode)); on('recSince', ({ day }) => Rec.since(day)); on('recPart', ({ part, on: x }) => Rec.part(part, x)); on('recSkip', (a) => Rec.skip(a)); on('recSolve', (a) => hard(() => Rec.solve(a)));
on('recAdd', ({ picks }) => { if (!Array.isArray(picks) || !picks.length || picks.length > 500) throw new Error('Nothing was chosen.'); return hard(() => Rec.add(picks)); });
on('recOpen', async ({ tab, row }) => { await shell.openExternal(Rec.urlOf(tab, row)); return { ok: true }; });
async function recTick() { try { const n = await hard(() => Rec.tick()); if (n && S.get().rec) Note.pop('Drafting Records', `${n} line${n === 1 ? ' is' : 's are'} waiting for your OK.`, S.get().snd); if (win && !win.isDestroyed()) win.webContents.send('records'); } catch (e) { console.error('records', e.message); } }
function tick() {
  try {
    if (Jobs.list().items.some((x) => x.test && !x.check && x.status === 'waiting') && !(S.get().test && lockNow().ok)) Jobs.takeBack('Taken back: the DGA app closed, or Test was turned off, before it started. Nothing was changed.');
    const l = Jobs.list(), n = Note.news(l.items, l.app, S.get(), Date.now()); Jobs.mark(n.marks); n.out.forEach(([t, b]) => Note.pop(t, b, S.get().snd));
  } catch (e) { console.error('tick', e.message); }
}
on('jobSend', async ({ job, quoteId, mailId, scanId, label, meta }) => { const s = await D.status(); if (!s.on) throw new Error('Connect the DGA app first.');
  const look = job.kind === 'jn' && job.mode === 'check'; // a check only looks, so it is always allowed
  if (!look) await gate(job, s.uid);
  return Jobs.send({ job: { ...job, user: s.uid, ...(S.get().test ? { test: true } : {}) }, quote: files.get(quoteId), email: files.get(mailId), scan: files.get(scanId), label, meta }); });
on('dgaFind', (q) => D.find(q)); on('dgaPending', ({ fresh }) => D.pending(fresh));
if (!app.requestSingleInstanceLock()) app.quit();
const showWin = () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } };
app.setAppUserModelId('com.azvalencia.myassistant.pc'); // the same as appId, or Windows hides the notifications
app.on('second-instance', showWin);
app.on('before-quit', () => { quitting = true; try { Me.bye(); } catch (_e) { /* not started yet */ } try { Jobs.takeBack('Taken back: My Assistant was closed before the DGA app started it. Nothing was changed.'); } catch (_e) { /* not started yet */ } });
app.whenReady().then(() => {
  Jobs.init(path.join(app.getPath('appData'), 'MyAssistant-DGA'), store('jobs.json'), store('history.json'));
  S.init(store('settings.json'), path.join(app.getPath('appData'), 'dga-drafting-app', 'prefs.json')); nativeTheme.themeSource = S.get().look;
  if (S.once('v050')) { startup(); Jobs.mark(Object.fromEntries(Jobs.list().items.map((x) => [x.id, { told: true, toldWait: true }]))); } // old jobs are not announced again
  Me.init({ need, insight: async (q, spec) => { const c = await insight(), a = I.answer(c, spec && Array.isArray(spec.ids) ? spec : I.read(c, String(q).slice(0, 300))); return a; }, workHome: async () => { await need(); const [l, r] = await both(); return H.home(l, r, S.get().calc.breaks); }, newJobs: async () => { const own = load('pending.json', []); try { await need(); return { own, dga: (await D.pending()).items, warn: '' }; } catch (e) { return { own, dga: [], warn: e.message }; } }, on, load, save, store, both, dueRows, breaks: () => S.get().calc.breaks, win: () => win, show: showWin, pop: (t, b) => Note.pop(t, b, S.get().snd), busy: () => writing > 0 || Jobs.list().items.some((x) => !x.check && x.status === 'working') });
  win = new BrowserWindow({ width: 1280, height: 900, minWidth: 980, minHeight: 640, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0c' : '#f5f5f7', title: 'My Assistant', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (Me.reading() && /^(https?|mailto):/i.test(url)) shell.openExternal(url).catch(() => {}); return { action: 'deny' }; }); win.webContents.on('will-navigate', (e) => e.preventDefault()); // a link clicked in an opened email goes to the browser
  U.init(app, (s) => { if (win && !win.isDestroyed()) win.webContents.send('update', s); }, () => S.get().auto);
  Note.init(showWin, () => { quitting = true; app.quit(); }); Note.setTray(S.get().tray);
  win.on('close', (e) => { if (quitting || !S.get().tray) return; e.preventDefault(); win.hide(); if (S.once('tray')) Note.pop('My Assistant is still running', 'It stays beside the clock. Right-click its icon to quit.', false); });
  win.on('closed', () => { quitting = true; if (small && !small.isDestroyed()) small.destroy(); }); setAsk(); app.on('will-quit', () => globalShortcut.unregisterAll());
  win.on('query-session-end', () => { quitting = true; }); win.on('session-end', () => Me.sessionEnd()); win.on('hide', () => Me.hidden()); win.webContents.once('did-finish-load', () => Me.start()); setInterval(tick, 3000); tick(); setTimeout(recTick, 20000); setInterval(recTick, 5 * 60000);
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
