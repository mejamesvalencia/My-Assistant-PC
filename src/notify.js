// Windows notifications about jobs, and the icon beside the clock.
const { Notification, Tray, Menu, nativeImage } = require('electron'), path = require('path');
let show = () => {}, quit = () => {}, tray = null; const alive = new Set();
function pop(title, body, sound) { if (!Notification.isSupported()) return false; const n = new Notification({ title, body, silent: !sound }); alive.add(n); const end = () => alive.delete(n); n.on('click', () => { end(); show(); }); n.on('close', end); n.show(); return true; }
function setTray(on) {
  if (!on) { if (tray) tray.destroy(); tray = null; return; } if (tray) return;
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'ui', 'tray.png'))); tray.setToolTip('My Assistant');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open My Assistant', click: () => show() }, { label: 'Quit', click: () => quit() }])); tray.on('click', () => show());
}
// Each job is told once. Returns what to show; Jobs keeps the marks.
function news(items, app, s, now) {
  const out = [], marks = {};
  for (const x of items) {
    if (x.check) continue; const T = x.test ? 'TEST: ' : '';
    if ((x.status === 'done' || x.status === 'failed') && !x.told) { marks[x.id] = { told: true }; const bad = x.status === 'failed' || (x.warn || []).length || x.toMove;
      if (bad ? s.chk : s.done) out.push([T + (x.status === 'failed' ? 'Job not done' : x.toMove ? 'JN added, folder not moved' : bad ? 'Job done, please check' : 'Job finished'), x.label + (x.error ? '\n' + x.error : (x.warn || [])[0] ? '\n' + x.warn[0] : '')]); }
    if (x.status === 'waiting' && !x.toldWait && now - x.at > 60000 && !(app && app.user)) { marks[x.id] = { toldWait: true }; if (s.wait) out.push(['A job is waiting', x.label + '\nOpen the DGA app and sign in.']); }
  }
  return { out, marks };
}
module.exports = { init: (a, b) => { show = a; quit = b; }, pop, setTray, news };
