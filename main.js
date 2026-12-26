// My Assistant for PC 0.5.0: Work > Jobs, and Settings. Reads emails, quotes and JIP / QIP folder names. It never changes, moves or deletes those files.
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, clipboard, nativeTheme } = require('electron');
const fs = require('fs'), path = require('path');
const { readMail } = require('./src/mail'), { readQuote, nameInfo } = require('./src/quote'), { decide } = require('./src/queue'), F = require('./src/folders'), D = require('./src/dga'), Jobs = require('./src/jobs'), U = require('./src/update'), S = require('./src/settings'), Note = require('./src/notify');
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
  const m = readMail(data), pdfs = m.pdfs; delete m.pdfs; const all = [];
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
on('dgaStatus', () => D.status()); on('dgaSignIn', ({ email, password }) => D.signIn(String(email).trim(), String(password))); on('dgaSignOut', () => D.signOut());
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
const view = () => S.view(Jobs.list().app, D.uid());
const look = () => { nativeTheme.themeSource = S.get().look; if (win && !win.isDestroyed()) win.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0a0a0c' : '#f5f5f7'); };
const startup = () => { if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: S.get().win }); };
on('settings', view);
on('setting', ({ key, value }) => {
  if (key === 'test' && value !== S.get().test && Jobs.applyWaiting()) throw new Error('A job is still waiting for the DGA app. Let it finish, or cancel it on the Jobs page, before you turn Test on or off.');
  S.set(key, value); if (key === 'look') look(); if (key === 'win') startup(); if (key === 'tray') Note.setTray(value); if (key === 'test') Jobs.dropChecks(); return view();
});
on('folder', async ({ key, act, value }) => {
  if (!S.KEYS.includes(key)) throw new Error('Unknown folder.'); const now = S.folders()[key];
  if (act === 'open') { if (!now || !F.isDir(now)) throw new Error('This folder was not found on this PC.'); const e = await shell.openPath(now); if (e) throw new Error(e); return view(); }
  if (act === 'browse') { const r = await dialog.showOpenDialog(win, { title: 'Choose the folder', defaultPath: now || undefined, properties: ['openDirectory'] }); if (r.canceled) return view(); S.setFolder(key, r.filePaths[0]); }
  else if (act === 'paste') { const t = String(await clipboard.readText()).trim(); if (!t) throw new Error('Nothing to paste. Copy the folder path first.'); S.setFolder(key, t); }
  else S.setFolder(key, act === 'clear' ? '' : value); return view();
});
on('sample', () => { if (!Note.pop('Job finished', 'This is a sample from My Assistant.', S.get().snd)) throw new Error('Notifications are not available on this PC.'); return { ok: true }; });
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
app.on('before-quit', () => { quitting = true; try { Jobs.takeBack('Taken back: My Assistant was closed before the DGA app started it. Nothing was changed.'); } catch (_e) { /* not started yet */ } });
app.whenReady().then(() => {
  Jobs.init(path.join(app.getPath('appData'), 'MyAssistant-DGA'), store('jobs.json'));
  S.init(store('settings.json'), path.join(app.getPath('appData'), 'dga-drafting-app', 'prefs.json')); nativeTheme.themeSource = S.get().look;
  if (S.once('v050')) { startup(); Jobs.mark(Object.fromEntries(Jobs.list().items.map((x) => [x.id, { told: true, toldWait: true }]))); } // old jobs are not announced again
  win = new BrowserWindow({ width: 1280, height: 900, minWidth: 980, minHeight: 640, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0c' : '#f5f5f7', title: 'My Assistant', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e) => e.preventDefault());
  U.init(app, (s) => { if (win && !win.isDestroyed()) win.webContents.send('update', s); }, () => S.get().auto);
  Note.init(showWin, () => { quitting = true; app.quit(); }); Note.setTray(S.get().tray);
  win.on('close', (e) => { if (quitting || !S.get().tray) return; e.preventDefault(); win.hide(); if (S.once('tray')) Note.pop('My Assistant is still running', 'It stays beside the clock. Right-click its icon to quit.', false); });
  win.on('query-session-end', () => { quitting = true; }); setInterval(tick, 3000); tick();
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
});
app.on('window-all-closed', () => app.quit());
