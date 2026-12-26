// Update button: looks at the releases in James's own GitHub repo (installers only; set in package.json > build > publish).
// Nothing is downloaded or installed until the button is pressed. No key is needed or kept: the repo is public.
let up = null, send = () => {}, auto = () => true, s = { state: 'idle', version: '', checked: 0 };
const set = (v) => { s = { version: s.version, checked: s.checked, ...v }; send(s); return s; };
function why(e) {
  const c = String((e && e.code) || ''), m = String((e && e.message) || e);
  if (/ERR_UPDATER_(LATEST_VERSION|CHANNEL_FILE|NO_PUBLISHED)/.test(c) || /\b404\b|No published versions/i.test(m)) return 'No update files found on GitHub yet.';
  if (/ERR_(INTERNET|NAME_NOT|NETWORK|CONNECTION|TIMED)|ENOTFOUND|ECONN|ETIMEDOUT/.test(m + c)) return 'Could not reach GitHub. Check your internet connection.';
  if (/checksum|sha512/i.test(m + c)) return 'The download was damaged. Try again.';
  return 'Update failed: ' + m.split('\n')[0].slice(0, 140);
}
function init(app, fn, wants) {
  send = fn; auto = wants; s.version = app.getVersion(); const test = !app.isPackaged && !!process.env.MA_UPDATE_TEST; if (!app.isPackaged && !test) return;
  const E = require('electron-updater'); up = test ? new E.NsisUpdater() : E.autoUpdater; up.autoDownload = false; up.autoInstallOnAppQuit = true; up.logger = null;
  if (test) up.forceDevUpdateConfig = true;
  up.on('download-progress', (p) => set({ state: 'downloading', next: s.next, pct: Math.floor(p.percent) }));
  up.on('update-downloaded', (i) => set({ state: 'ready', next: i.version })); up.on('error', () => {}); // shown by run()
  const look = () => { if (auto()) run('check', true); }; setTimeout(look, 4000); setInterval(look, 4 * 3600 * 1000);
}
async function run(act, quiet) {
  if (!act) return s;
  if (!up) return set({ state: 'error', text: 'Updates work in the installed app only.' });
  if (act === 'install') { if (s.state === 'ready') setImmediate(() => up.quitAndInstall(true, true)); return s; }
  if (s.state === 'checking' || s.state === 'downloading' || s.state === 'ready') return s;
  const next = s.next;
  try {
    if (act === 'download' && s.state === 'available') { set({ state: 'downloading', next, pct: 0 }); await up.downloadUpdate(); return s; }
    if (quiet && s.state === 'available') return s;
    if (!quiet) set({ state: 'checking' });
    const r = await up.checkForUpdates(); s.checked = Date.now(); if (r && r.isUpdateAvailable) return set({ state: 'available', next: r.updateInfo.version }); return set(quiet ? { ...s } : { state: 'latest' });
  } catch (e) { console.error('update', e && e.message); return quiet ? s : set({ state: 'error', text: why(e) }); }
}
module.exports = { init, run };
