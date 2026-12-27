// The Personal side: its choices (personal.json), the PIN, the mode switch, the daily paper and the bill summary.
const path = require('path'), crypto = require('crypto'), fs = require('fs');
const A = require('./gauth'), Bud = require('./budget'), Pap = require('./paper'), R = require('./personal'), Pc = require('./pcs'), B = require('./daybook'), Post = require('./postbox'), Cal = require('./planner');
const { BrowserWindow, dialog, shell, safeStorage, nativeImage, powerMonitor, app } = require('electron');
const SEC = { bday: 'Birthdays', wea: 'Weather alert', nat: 'The Nation', wor: 'The World', ani: 'Anime World News', mar: 'Markets', cry: 'Crypto News', bud: 'Budget Snapshot', cou: 'Countdowns', quo: 'Quote', puz: 'Puzzle', wod: 'Word of the Day', hol: 'PH Holidays' };
const FLAG = { auto: false, mute: true, hide: false, daily: true, print: false, sum: true }, TIME = { from: '07:00', to: '16:00', dailyAt: '06:00', sumAt: '08:00' };
let env, cur = null, open = false, tries = 0, wait = 0, ed = null, making = null, paperErr = '', lastAuto = null, warnWin = null, warnMsg = null;
const hash = (pin, salt) => crypto.scryptSync(pin, salt, 32).toString('hex');
function get() {
  if (cur) return cur; const o = env.load('personal.json', {}), t = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d), c = { mode: o.mode === 'personal' ? 'personal' : 'work', days: Array.isArray(o.days) ? o.days.filter((x) => x >= 0 && x <= 6) : [1, 2, 3, 4, 5], printer: typeof o.printer === 'string' ? o.printer : '', busyAt: o.busyAt >= 3 && o.busyAt <= 20 ? o.busyAt : 8, paydays: Array.isArray(o.paydays) ? o.paydays : [], cur: Array.isArray(o.cur) && o.cur.length ? o.cur.filter((x) => Pap.NAMES[x]) : ['USD', 'AUD'], off: Array.isArray(o.off) ? o.off : [], budget: ['add', 'read', 'off'].includes(o.budget) ? o.budget : 'add', birthdays: Array.isArray(o.birthdays) ? o.birthdays : [], counts: Array.isArray(o.counts) ? o.counts : [], pin: o.pin && o.pin.salt ? o.pin : null, did: o.did || {} };
  Object.keys(FLAG).forEach((k) => { c[k] = typeof o[k] === 'boolean' ? o[k] : FLAG[k]; }); Object.keys(TIME).forEach((k) => { c[k] = t(o[k], TIME[k]); }); return (cur = c);
}
function put(v) { cur = { ...get(), ...v }; env.save('personal.json', cur); return cur; }
const locked = () => !!get().pin && !open, clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const working = (d = new Date()) => { const s = get(), t = clock(d); return s.days.includes(d.getDay()) && t >= s.from && t < s.to; };
const quiet = () => get().auto && get().mute && working();
const view = () => { const s = get(), base = { mode: s.mode, locked: locked(), hasPin: !!s.pin, wait: Math.max(0, Math.ceil((wait - Date.now()) / 1000)), google: A.info(), api: A.api() }; if (base.locked) return base; const { pin, did, ...rest } = s; return { ...base, ...rest, secs: SEC, names: Pap.NAMES, first: ((A.user() || {}).name || '').split(' ')[0] || '' }; };
const send = (n, v) => { const w = env.win(); if (w && !w.isDestroyed()) w.webContents.send(n, v); };
const changed = () => send('me', view());
function setMode(m) { if (m !== 'personal' && m !== 'work') throw new Error('Unknown mode.'); if (m === 'work') open = false; put({ mode: m }); }
function pinTry(pin) {
  const s = get(); if (Date.now() < wait) throw new Error(`Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} seconds.`); if (!s.pin) return true;
  if (crypto.timingSafeEqual(Buffer.from(hash(String(pin || ''), s.pin.salt), 'hex'), Buffer.from(s.pin.hash, 'hex'))) { tries = 0; open = true; return true; } if (++tries >= 5) { tries = 0; wait = Date.now() + 30000; } throw new Error('That PIN is not right.');
}
const day = (x) => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x) && !isNaN(new Date(x + 'T00:00:00'));
function change({ key, value }) {
  const s = get(), nm = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (key in FLAG && typeof value === 'boolean') put({ [key]: value }); else if (key in TIME && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) put({ [key]: value });
  else if (key === 'day' && Number.isInteger(value) && value >= 0 && value <= 6) put({ days: s.days.includes(value) ? s.days.filter((x) => x !== value) : [...s.days, value] });
  else if (key === 'sec' && SEC[value]) put({ off: s.off.includes(value) ? s.off.filter((x) => x !== value) : [...s.off, value] });
  else if (key === 'cur' && Pap.NAMES[value]) { const l = s.cur.includes(value) ? s.cur.filter((x) => x !== value) : [...s.cur, value]; if (!l.length) throw new Error('Keep at least one currency.'); if (l.length > 6) throw new Error('Choose up to 6 currencies.'); put({ cur: l }); }
  else if (key === 'budget' && ['add', 'read', 'off'].includes(value)) { put({ budget: value }); Bud.forget(); } else if (key === 'busyAt' && value >= 3 && value <= 20) put({ busyAt: Math.round(value) }); else if (key === 'printer') put({ printer: String(value).slice(0, 200) });
  else if (key === 'paydays') { const l = [...new Set(String(value).split(/[^\d]+/).filter(Boolean).map(Number))]; if (l.some((x) => x < 1 || x > 31) || l.length > 4) throw new Error('Type the days of the month, such as 15, 30.'); put({ paydays: l.sort((a, b) => a - b) }); }
  else if (key === 'addBday') { const n = nm(value.name); if (!n || !day(value.date)) throw new Error('Type a name and choose the date.'); const [, m, d] = value.date.split('-').map(Number); put({ birthdays: [...s.birthdays, { id: crypto.randomUUID(), name: n, m, d }].slice(0, 200) }); } else if (key === 'rmBday') put({ birthdays: s.birthdays.filter((x) => x.id !== value) });
  else if (key === 'addCount') { const n = nm(value.name); if (!n || !day(value.date)) throw new Error('Type a name and choose the date.'); put({ counts: [...s.counts, { id: crypto.randomUUID(), name: n, date: value.date }].slice(0, 50) }); } else if (key === 'rmCount') put({ counts: s.counts.filter((x) => x.id !== value) });
  else throw new Error('Unknown setting.'); if (key === 'auto') { lastAuto = null; autoMode(); }
}
async function budget(fresh) { if (get().budget === 'off') return { status: 'closed' }; return Bud.load(fresh); }
const soft = async (fresh) => { try { return await budget(fresh); } catch (e) { return { status: 'error', error: e.message }; } };
// ---- The paper. One edition a day is kept (edition.json); bills, dates and the budget are added when it is shown.
const edition = () => { if (!ed) ed = env.load('edition.json', null); return ed && ed.day === B.iso(new Date()) ? ed : null; };
const shrink = (b) => { const i = nativeImage.createFromBuffer(b), z = i.getSize(); if (!z.width) return ''; return 'data:image/jpeg;base64,' + (z.width > 900 ? i.resize({ width: 900, quality: 'good' }) : i).toJPEG(80).toString('base64'); };
function makePaper() { if (making) return making; making = Pap.make(new Date(), get().cur, shrink).then((e) => { ed = e; paperErr = ''; env.save('edition.json', e); return e; }).catch((e) => { paperErr = e.message; throw e; }).finally(() => { making = null; }); return making; }
async function paper() {
  const e = edition(), s = get(), now = new Date(), [d, ev] = await Promise.all([soft(), Cal.soon(1)]), ok = d.status === 'ok', ag = R.agenda(s, d, now, ev), show = Object.fromEntries(Object.keys(SEC).map((k) => [k, !s.off.includes(k)])), l = ok ? Bud.unpaid(d).filter((b) => b.late || (b.days !== null && b.days <= 7)).length : 0;
  return { e, err: paperErr, making: !!making, show, agenda: ag, busy: ag.length >= s.busyAt, bdays: R.dates(s, null, now).filter((x) => x.kind === 'bday' && x.n === 0).map((x) => x.name), counts: R.counts(s, now), budget: ok && d.total > 0 ? { spent: d.spent, total: d.total, due: l, month: new Date(d.period.start).toLocaleDateString('en-AU', { month: 'long' }) } : null, hols: B.nextHolidays(now, 3).map((h) => ({ d: new Date(h.day + 'T12:00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }), t: h.t })), hide: false };
}
// The printed page is its own hidden window, made to fit one A4 page.
async function sheet(hide, fn) {
  const w = new BrowserWindow({ show: false, width: 1000, height: 1400, webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } }); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
  try { const data = { ...(await paper()), hide: !!hide }; const ready = new Promise((ok, no) => { const t = setTimeout(() => no(new Error('The page could not be prepared.')), 20000); w.webContents.ipc.handleOnce('sheetData', () => data); w.webContents.ipc.handleOnce('sheetReady', () => { clearTimeout(t); ok(); }); }); await w.loadFile(path.join(__dirname, '..', 'ui', 'paper.html')); await ready; return await fn(w.webContents); } finally { setTimeout(() => { if (!w.isDestroyed()) w.destroy(); }, 1500); }
}
const A4 = { pageSize: 'A4', printBackground: true, margins: { marginType: 'none' } };
const print = (hide, name) => sheet(hide, (c) => new Promise((ok, no) => c.print({ ...A4, silent: !!name, ...(name ? { deviceName: name } : {}) }, (done, why) => (done || /cancel/i.test(why || '') ? ok({ ok: true }) : no(new Error('Printing did not work: ' + why))))));
const pdf = (hide) => sheet(hide, (c) => c.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }));
// ---- Every half minute: mode by work hours, the 6:00 paper, the bill summary.
function autoMode() { if (!get().auto) return; const m = working() ? 'work' : 'personal'; if (m === lastAuto) return; lastAuto = m; if (get().mode !== m) { setMode(m); changed(); } }
let paperTry = 0, sumTry = 0;
async function tick() {
  autoMode(); const s = get(), now = new Date(), t = clock(now), today = B.iso(now);
  if (s.daily && t >= s.dailyAt && !edition() && !making && Date.now() - paperTry > 15 * 60000) { paperTry = Date.now(); try { await makePaper(); send('paper'); } catch (e) { console.error('paper', e.message); } }
  if (s.daily && s.print && s.printer && edition() && t >= s.dailyAt && s.did.print !== today) { put({ did: { ...get().did, print: today } }); try { await print(s.hide, s.printer); } catch (e) { env.pop('The Valencia Daily was not printed', e.message); } }
  Post.tick().catch((e) => console.error('mails', e.message)); Cal.tick().catch((e) => console.error('calendar', e.message));
  if (s.sum && A.user() && s.budget !== 'off' && t >= s.sumAt && s.did.sum !== today && !quiet() && Date.now() - sumTry > 10 * 60000) { sumTry = Date.now(); const d = await soft(true); if (d.status === 'ok') { put({ did: { ...get().did, sum: today } }); const x = R.summary(d); if (x) env.pop(x.title, get().pin || s.hide ? 'Open My Assistant to see them.' : x.body); } }
}
function warn(v) {
  warnMsg = v; if (!v) { if (warnWin && !warnWin.isDestroyed()) warnWin.close(); warnWin = null; return; } if (warnWin && !warnWin.isDestroyed()) { warnWin.webContents.send('warn', v); return; }
  const w = (warnWin = new BrowserWindow({ width: 560, height: 230, show: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, title: 'My Assistant', autoHideMenuBar: true, backgroundColor: '#141418', webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } })); w.setAlwaysOnTop(true, 'screen-saver'); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', (e) => e.preventDefault());
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.showInactive(); }); w.on('closed', () => { if (warnWin === w) { warnWin = null; if (warnMsg && warnMsg.stopped) Pc.dismiss(); } }); w.loadFile(path.join(__dirname, '..', 'ui', 'warn.html')); // it never takes the keyboard, so typing cannot press its buttons
}
function init(e) {
  env = e; const box = (n) => ({ get: () => { try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(env.store(n)))); } catch (_e) { return null; } }, set: (v) => { if (!v) { fs.rmSync(env.store(n), { force: true }); return; } if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot encrypt the sign-in on this PC, so it was not saved.'); fs.writeFileSync(env.store(n), safeStorage.encryptString(JSON.stringify(v))); } });
  A.init(box('gsetup.bin'), box('gme.bin'), box('gapi.bin')); const { on } = env, mine = (n, fn) => on(n, async (a) => { if (locked()) throw new Error('Personal is locked.'); return fn(a); });
  // Notifications of Mails and Calendar say less when a PIN is set or amounts start hidden, because others may see the screen.
  const pop = (a, b, plain) => (get().pin || get().hide ? env.pop('My Assistant', plain) : env.pop(a, b)), shared = { load: env.load, save: env.save, pop, quiet };
  const inBudget = (m) => { const d = Bud.peek(); if (!d) return ''; const mo = B.iso(new Date(m.at)).slice(0, 7), l = R.findBills(m.from.name, d.bills.filter((b) => b.monthId >= mo)).sort((a, b) => a.monthId.localeCompare(b.monthId)), x = l[0]; return x ? (x.paid ? 'Bill, already paid in your Budget app' : 'Bill, already in your Budget app') : ''; };
  Post.init({ ...shared, box: box('mailbox.bin'), bills: () => inBudget, day: () => B.iso(new Date()), daily: () => clock(new Date()) >= get().sumAt, changed: () => send('mails') });
  Cal.init({ ...shared, locked, both: env.both, dueRows: env.dueRows, breaks: env.breaks, budget, canAdd: () => get().budget === 'add', me: get });
  const apiOut = () => { A.disallow(); Post.forget(); Cal.forget(); };
  mine('apiIn', async () => { await A.allow((u) => shell.openExternal(u)); Post.forget(); Cal.forget(); env.show(); Post.check().catch(() => {}).finally(() => send('mails')); return view(); }); mine('apiOut', () => { apiOut(); return view(); });
  mine('mails', () => Post.view()); mine('mailCheck', async () => { await Post.check(); return Post.view(); }); mine('mailAct', (a) => Post.act(a)); mine('mailUndo', () => Post.back()); mine('mailSet', (a) => Post.set(a)); mine('mailTab', (a) => Post.tab(a)); mine('mailTabDel', (a) => Post.drop(a)); mine('mailRead', (a) => Post.read(a)); mine('mailFile', (a) => Post.attach(a)); mine('mailWeb', (a) => Post.web(a));
  on('cal', (a) => Cal.view(a)); on('calDue', (a) => Cal.due(a)); on('calSet', (a) => Cal.set(a)); mine('calRead', (a) => Cal.read(a)); mine('calAdd', (a) => Cal.add(a)); mine('calOpen', (a) => Cal.open(a)); mine('calPrep', (a) => Cal.prep(a)); mine('calPlan', (a) => Cal.plan(a)); mine('calPlanBack', () => Cal.planBack()); mine('calPlanOk', () => Cal.planOk());
  on('me', () => view()); on('meMode', ({ mode }) => { setMode(mode); return view(); }); on('meUnlock', ({ pin }) => { pinTry(pin); return view(); });
  on('meForgot', async () => { await Pc.off(); A.signOut(); Bud.forget(); apiOut(); put({ pin: null }); open = false; return view(); }); // forgetting the PIN also ends the Google sign-in, so nobody gets in this way
  mine('mePin', ({ pin }) => { if (pin === null) { put({ pin: null }); return view(); } if (!/^\d{4,8}$/.test(String(pin || ''))) throw new Error('Use 4 to 8 digits.'); const salt = crypto.randomBytes(16).toString('hex'); put({ pin: { salt, hash: hash(String(pin), salt) } }); open = true; return view(); });
  mine('meSet', (a) => { change(a); return view(); });
  on('gFile', async () => { const r = await dialog.showOpenDialog(env.win(), { title: 'Choose the file', filters: [{ name: 'JSON file', extensions: ['json'] }], properties: ['openFile'] }); if (r.canceled) return view(); if (fs.statSync(r.filePaths[0]).size > 200000) throw new Error('This is not the file from Google.'); A.addFile(fs.readFileSync(r.filePaths[0], 'utf8'), app.getPath('home')); return view(); });
  mine('gIn', async () => { await A.signIn((u) => shell.openExternal(u)); Bud.forget(); env.show(); return view(); }); on('gStop', () => { A.cancel(); return view(); }); mine('gOut', async () => { await Pc.off(); A.signOut(); Bud.forget(); return view(); });
  mine('meHome', async ({ fresh }) => { const s = get(), now = new Date(), [d, ev] = await Promise.all([soft(fresh), Cal.soon().then((l) => l.filter((x) => x.h == null || x.d > B.iso(now) || x.e > now.getHours() + now.getMinutes() / 60))]), e = edition(), ml = Post.on() ? Post.view().list.filter((x) => ['Needs reply', 'Waiting'].includes(x.tag) || (x.vip && /question/.test(x.why))) : null; return { mails: ml, budget: d.status === 'ok' ? Bud.view(d) : d, week: R.week(s, d, now, ev), plan: R.plan(s, d, now), dates: R.dates(s, null, now, ev).filter((x) => (['bday', 'count'].includes(x.kind) && x.n <= 7) || (x.kind === 'ev' && x.n <= 1)).map((x) => ({ kind: x.kind, t: x.t, n: x.n, when: x.n === 0 ? 'Today' : x.n === 1 ? 'Tomorrow' : R.nice(x.at) })), paper: e && [e.weather && e.weather.alert, e.top && e.top.t, !(e.weather && e.weather.alert) && e.weather && e.weather.line + '.'].filter(Boolean).slice(0, 2), at: Date.now() }; });
  mine('meRead', async ({ text }) => {
    const d = await soft(), first = /^\s*\d{1,2}(st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(text), r = first ? null : R.read(text, d); if (r && r.kind !== 'none') return r;
    const e = await Cal.read({ text }); return e && (e.can || e.conn) ? { kind: 'event', ...e } : r || R.read(text, d); // a line with a day in it is an event
  });
  const add = (fn) => (a) => { const b = get().budget; if (b !== 'add') throw new Error(b === 'read' ? 'The Budget app is set to Read only on Connections.' : 'The Budget app is turned off on Connections.'); return fn(a); };
  mine('billPay', add((a) => Bud.pay(a))); mine('billUndo', add((a) => Bud.unpay(a))); mine('spend', add((a) => Bud.spend(a))); mine('unspend', add(() => Bud.unspend()));
  mine('rates', async ({ fresh }) => ({ rows: await Pap.rates(get().cur, new Date(), fresh) }));
  mine('paper', () => paper()); mine('paperMake', async () => { await makePaper(); return paper(); }); mine('paperPrint', async ({ hide }) => { if (!edition()) throw new Error('Today’s paper is not made yet.'); return print(hide); });
  mine('paperPdf', async ({ hide }) => { if (!edition()) throw new Error('Today’s paper is not made yet.'); const r = await dialog.showSaveDialog(env.win(), { title: 'Save The Valencia Daily', defaultPath: path.join(app.getPath('documents'), `The Valencia Daily ${B.iso(new Date())}.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] }); if (r.canceled) return { ok: true }; fs.writeFileSync(r.filePath, await pdf(hide)); return { ok: true, text: 'Saved.' }; });
  mine('paperOpen', async ({ url }) => { const e = edition(), l = e ? [e.top, ...e.nation, ...e.world, ...e.anime, ...e.cards, ...e.crypto].filter(Boolean).map((x) => x.u) : []; if (!url || !l.includes(url)) throw new Error('Unknown link.'); await shell.openExternal(url); return { ok: true }; });
  mine('printers', async () => { const l = await env.win().webContents.getPrintersAsync(); return { list: l.map((p) => ({ name: p.name, label: p.displayName || p.name })) }; });
  Pc.init({ load: () => env.load('pcs.json', null), save: (v) => env.save('pcs.json', v), version: app.getVersion(), busy: env.busy, pids: () => app.getAppMetrics().map((m) => m.pid), warn, tell: (a, b) => env.pop(a, b), changed: () => send('pcs') });
  on('pcs', async ({ fresh }) => { if (fresh) await Pc.load(); return Pc.view(); }); on('pcAsk', (a) => Pc.ask(a)); on('pcUnsend', () => Pc.unsend()); on('pcSet', (a) => Pc.choose(a)); on('pcStop', async () => { await Pc.cancelHere(); return Pc.view(); }); on('pcNow', () => { Pc.now(); return Pc.view(); }); on('pcAgain', () => { Pc.again(); return Pc.view(); }); on('pcClose', () => { Pc.dismiss(); return Pc.view(); }); on('warnGet', () => warnMsg || {});
}
function start() { const run = () => tick().catch((e) => console.error('personal', e.message)); run(); setInterval(run, 30000); Pc.begin().catch(() => {}); setInterval(() => Pc.look(), 15000); Pc.look(); powerMonitor.on('resume', () => setTimeout(() => Pc.look(), 5000)); }
module.exports = { init, start, reading: () => Post.reading(), hidden: () => { if (get().pin) { open = false; changed(); } }, sessionEnd: () => Pc.sessionEnd(), bye: () => Pc.bye(), toWork: () => { if (get().mode !== 'work') { setMode('work'); changed(); } } };
