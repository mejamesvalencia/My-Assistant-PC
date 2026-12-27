// The Vault: which email, which 2nd step, where the password is kept, when it renews. It NEVER keeps a password, PIN, code, card number or recovery phrase.
// The list is encrypted by Windows (vault.bin). It opens with Windows Hello, or with its own PIN. Chat has no way in: never add one.
const crypto = require('crypto'), fs = require('fs'), path = require('path'), C = require('./calend'), P = require('./power');
const HOW = ['Email and password', 'With Google', 'Passkey', 'Email code'], PW = ['Not used', 'Google Password Manager', 'Bitwarden', 'Paper at home', 'Not saved anywhere'], TWO = ['None', 'Text message', 'Authenticator app', 'Passkey', 'Email code'], EVERY = ['once', 'month', 'year'], OPEN = { 'Google Password Manager': 'https://passwords.google.com/', Bitwarden: 'https://vault.bitwarden.com/' };
const IDLE = 5 * 60000, LEN = { n: 60, web: 120, u: 120, bk: 200, price: 40, note: 1000 };
let env, st = null, open = false, used = 0, undo = null, hello = null, tries = 0, wait = 0, asking = false, clip = '';
const hash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32);
function state() { if (st) return st; const o = env.box.get() || {}; return (st = { acc: Array.isArray(o.acc) ? o.acc : [], cal: o.cal !== false, leave: o.leave !== false, share: o.share !== false, pin: o.pin && o.pin.salt ? o.pin : null, told: o.told || {} }); }
const save = () => env.box.set(st);
// ---- What may never be kept
function bad(f) {
  const all = [f.n, f.web, f.u, f.bk, f.price, f.note].map((x) => String(x || '')), t = all.join(' \n '), out = (x) => `This looks like ${x}, so it was not saved. Take it out, then press Save.`;
  if (/(?:\d[ .-]?){13,19}/.test(t)) return out('a card number');
  if (all.some((x) => /(?:(?:^|\s)[a-z]{3,8}(?=\s|$)){12}/i.test(x.replace(/[\d.,;:)(]+/g, ' ').replace(/\s+/g, ' ')))) return 'This looks like a crypto recovery phrase, so it was not saved. Keep it on paper only.';
  if ((t.match(/\b(?=[a-z0-9-]*\d)[a-z0-9]{4,5}-[a-z0-9]{4,5}\b/gi) || []).length > 1 || (t.match(/(?<![\d+-])\d{4} ?\d{4}(?!\d)/g) || []).length > 1) return out('a list of backup codes');
  if (/\b[A-Z2-7]{16,}\b/.test(t) || /otpauth:/i.test(t)) return out('the secret key of an authenticator');
  if (/\b(pin|otp|cvv|cvc|mpin|passcode|password|pass|pw|code)\b\s*(?:is\b|ay\b|:|=|-)?\s*["“]?(?=\S*\d)\S{3,}/i.test(t) || /\b(pin|otp|cvv|cvc|mpin|passcode|password|pw)\s*[:=]\s*\S/i.test(t)) return out('a password, PIN or code');
  return '';
}
const day = (s) => C.isDay(s), site = (w) => { const s = String(w || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''); if (!s) return ''; if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s?#]*)?$/i.test(s)) throw new Error('Type the website like netflix.com.'); return s; };
function clean(f) {
  const o = {}; for (const [k, n] of Object.entries(LEN)) o[k] = String(f[k] || '').replace(k === 'note' ? /[^\S\n]+/g : /\s+/g, ' ').trim().slice(0, n); const pick = (v, l) => (l.includes(v) ? v : l[0]);
  if (!o.n) throw new Error('Type the name of the service.'); const b = bad({ ...f, ...o }); if (b) throw new Error(b); o.web = site(o.web); if (f.ren && !day(f.ren)) throw new Error('Choose the date it renews, or leave it empty.');
  return { ...o, how: pick(f.how, HOW), pw: pick(f.pw, PW), two: pick(f.two, TWO), use: f.use === 'Work' ? 'Work' : 'Personal', ren: f.ren || '', every: f.ren ? pick(f.every, EVERY) : 'once' };
}
// The next renewal from a day on. A monthly or yearly one moves by itself; one time only stays.
function nextRen(a, t) {
  if (!day(a.ren)) return ''; if (a.every === 'once' || a.ren >= t) return a.ren; const [y, m, d] = a.ren.split('-').map(Number), [ty, tm] = t.split('-').map(Number), step = a.every === 'year' ? 12 : 1; let k = a.every === 'year' ? (ty - y) * 12 : (ty - y) * 12 + tm - m; k = Math.max(0, k);
  for (;; k += step) { const last = new Date(y, m + k, 0).getDate(), x = C.iso(new Date(y, m - 1 + k, Math.min(d, last))); if (x >= t) return x; }
}
function renews(from, to) { const s = state(), out = []; if (!s.cal) return out; for (const a of s.acc) { let d = nextRen(a, from), i = 0; while (d && d <= to && i++ < 40) { if (d >= from && !env.known(a.n, d)) out.push({ id: `v${a.id}|${d}`, k: 'ren', d, n: `${a.n} renews`, p: a.n, w: 'From the Vault' }); if (a.every === 'once') break; d = nextRen(a, C.plus(d, 1)); } } return out; }
const soon = (n = 7) => { const t = C.iso(new Date()); return renews(t, C.plus(t, n)).map((x) => ({ k: 'vault', id: x.id, tag: 'Renewal', t: x.n, w: x.d === t ? 'Today' : C.nice(x.d), tone: x.d <= C.plus(t, 1) ? 'am' : '' })); };
function tick(now, at, clock) { if (env.quiet() || clock < at) return; const s = state(), t = C.iso(now); let ch = false; for (const x of renews(t, C.plus(t, 3))) { if (s.told[x.id]) continue; s.told[x.id] = t; ch = true; env.pop(`${x.n} ${x.d === t ? 'today' : 'on ' + C.nice(x.d)}`, 'Cancel it before then if you do not want it.', 'One of your accounts renews soon.'); } if (ch) { Object.keys(s.told).slice(0, -200).forEach((k) => delete s.told[k]); save(); } }
// ---- Windows Hello. The same check Windows uses for the sign-in: fingerprint, face or the Windows PIN. Asked through Windows itself, attached to this window.
const CS = "using System;using System.Runtime.InteropServices;public static class MaHello{[ComImport,Guid(\"39E050C3-4E74-441A-8DC0-B81104DF949C\"),InterfaceType(ComInterfaceType.InterfaceIsIInspectable)]interface IVerify{[return:MarshalAs(UnmanagedType.IInspectable)]object RequestVerificationForWindowAsync(IntPtr w,[MarshalAs(UnmanagedType.HString)]string m,[In]ref Guid r);}public static object Ask(object f,long w,string m){Guid g=new Guid(\"fd596ffd-2318-558f-9dbe-d21df43764a5\");return((IVerify)f).RequestVerificationForWindowAsync(new IntPtr(w),m,ref g);}}";
const line = (what) => `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Runtime.WindowsRuntime; $u=[Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]; $as=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]; function W($o,$t) { $k=$as.MakeGenericMethod($t).Invoke($null,@($o)); [void]$k.Wait(-1); $k.Result }; ${what}`;
const CHECK = line("$r=W ($u::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]); Write-Output ('MA|'+[int]$r)");
const asks = (hwnd) => line(`$t=[Windows.Security.Credentials.UI.UserConsentVerificationResult,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]; $m='Open the Vault in My Assistant'; try { Add-Type -TypeDefinition '${CS}'; $f=[System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeMarshal]::GetActivationFactory($u); $o=[MaHello]::Ask($f,${hwnd},$m) } catch { $o=$u::RequestVerificationAsync($m) }; $r=W $o $t; Write-Output ('MA|'+[int]$r)`);
const FAKE = process.env.MA_HELLO || ''; // tests only: "yes", "no" or "none"
const code = async (s, ms) => { const r = await P.ps(s, ms), m = /MA\|(\d+)/.exec(r.out); if (!m) { console.error('hello', r.err.slice(0, 400)); return -1; } return Number(m[1]); };
async function has(fresh) { if (hello !== null && !fresh) return hello; if (FAKE) return (hello = FAKE !== 'none'); if (process.platform !== 'win32') return (hello = false); return (hello = (await code(CHECK, 60000)) === 0); }
async function verify() {
  if (FAKE) { if (FAKE !== 'yes') throw new Error('It was cancelled, so the Vault stays locked.'); return; }
  const h = env.win().getNativeWindowHandle(), r = await code(asks(h.length >= 8 ? h.readBigInt64LE(0).toString() : String(h.readInt32LE(0))), 3 * 60000); if (r === 0) return;
  throw new Error(r === 6 ? 'It was cancelled, so the Vault stays locked.' : r === 5 ? 'Too many tries. Lock Windows, sign in again, then try here.' : r === 4 ? 'The fingerprint reader or camera is busy. Try again.' : r === 3 ? 'This PC’s owner turned Windows Hello off for apps.' : `Windows Hello did not answer.${state().pin ? ' Use your Vault PIN.' : ''}`);
}
function shut() { if (!open) return; open = false; undo = null; env.shield(false); env.changed(); }
function unlock() { open = true; used = Date.now(); if (state().share) env.shield(true); }
function pinTry(pin) { const p = state().pin; if (!p) throw new Error('There is no Vault PIN.'); if (Date.now() < wait) throw new Error(`Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} seconds.`); if (crypto.timingSafeEqual(hash(pin || '', p.salt), Buffer.from(p.hash, 'hex'))) { tries = 0; return; } if (++tries >= 5) { tries = 0; wait = Date.now() + 60000; } throw new Error('That PIN is not right.'); }
const setPin = (pin) => { if (!/^\d{6,12}$/.test(String(pin || ''))) throw new Error('Use 6 to 12 digits.'); const salt = crypto.randomBytes(16).toString('hex'); st.pin = { salt, hash: hash(pin, salt).toString('hex') }; };
async function view(o = {}) {
  const s = state(), h = await has(); if (!open) return { open: false, hello: h, pin: !!s.pin, empty: !s.acc.length }; const t = C.iso(new Date());
  return { open: true, hello: h, pin: !!s.pin, today: t, how: HOW, pws: PW, twos: TWO, acc: s.acc.map((a) => { const d = nextRen(a, t); return { ...a, next: d, days: d ? Math.round((C.at(d) - C.at(t)) / 864e5) : null, link: !!OPEN[a.pw] }; }).sort((a, b) => a.n.localeCompare(b.n)), cal: s.cal, leave: s.leave, share: s.share, undo: undo ? undo.t : '', ...o };
}
// ---- Backup: its own password, because the list itself opens only on this PC and this Windows account.
const seal = (o, pw) => { const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', crypto.scryptSync(pw, salt, 32, { N: 65536, maxmem: 2e8 }), iv), d = Buffer.concat([c.update(JSON.stringify(o), 'utf8'), c.final()]); return JSON.stringify({ app: 'My Assistant Vault', v: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: d.toString('base64') }); };
function unseal(text, pw) { let j; try { j = JSON.parse(text); } catch (_e) { j = null; } if (!j || j.app !== 'My Assistant Vault' || j.v !== 1) throw new Error('This is not a Vault backup.'); try { const b = (k) => Buffer.from(j[k], 'base64'), c = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(pw, b('salt'), 32, { N: 65536, maxmem: 2e8 }), b('iv')); c.setAuthTag(b('tag')); return JSON.parse(Buffer.concat([c.update(b('data')), c.final()]).toString('utf8')); } catch (_e) { throw new Error('That password does not open this backup.'); } }
async function run(a) {
  const s = state(), k = a.act; if (k === 'leave') { if (s.leave) shut(); return { ok: true }; } if (k === 'lock') { shut(); return view(); } if (k === 'again') { await has(true); return view(); } if (!k || k === 'view') return view();
  if (k === 'open') {
    if (open) return view(); if (asking) throw new Error('Windows is already asking.'); if (a.pin !== undefined) { if (s.pin) pinTry(a.pin); else if (s.acc.length) throw new Error('This Vault opens with Windows Hello.'); else { setPin(a.pin); save(); } unlock(); return view(); }
    asking = true; try { await verify(); } finally { asking = false; } unlock(); return view();
  }
  if (!open) return view(); used = Date.now(); const one = () => { const x = s.acc.find((y) => y.id === a.id); if (!x) throw new Error('This account was not found.'); return x; }, keep = (t, l) => { const was = s.acc; undo = { t, was }; s.acc = l; save(); };
  if (k === 'save') { const f = clean(a.f || {}), id = a.id ? one().id : crypto.randomUUID(); if (!a.id && s.acc.length >= 500) throw new Error('The Vault is full.'); keep('Saved.', a.id ? s.acc.map((x) => (x.id === id ? { ...f, id, at: Date.now() } : x)) : [...s.acc, { ...f, id, at: Date.now() }]); return view({ sel: id }); }
  if (k === 'drop') { const x = one(); keep(`${x.n} removed from the Vault only. The account itself is not changed.`, s.acc.filter((y) => y !== x)); return view(); }
  if (k === 'back') { if (!undo) throw new Error('There is nothing to undo.'); s.acc = undo.was; undo = null; save(); return view(); }
  if (k === 'set') { if (!['cal', 'leave', 'share'].includes(a.key)) throw new Error('Unknown setting.'); s[a.key] = !s[a.key]; save(); if (a.key === 'share') env.shield(s.share); return view(); }
  if (k === 'pin') { if (a.pin === null) { if (!(await has())) throw new Error('This PC has no Windows Hello, so the Vault needs its PIN.'); s.pin = null; } else setPin(a.pin); save(); return view({ said: a.pin === null ? 'The Vault PIN is off.' : 'The Vault PIN is saved.' }); }
  if (k === 'copy') { const t = one().u; if (!t) throw new Error('There is nothing to copy.'); env.clip.writeText(t); clip = t; setTimeout(async () => { if (clip === t && (await env.clip.readText()) === t) env.clip.clear(); }, Number(process.env.MA_CLIP) || 30000); return view({ said: 'Copied. It is cleared from the clipboard in 30 seconds.' }); }
  if (k === 'web' || k === 'where') { const x = one(), u = k === 'web' ? (x.web ? 'https://' + site(x.web) : '') : OPEN[x.pw]; if (!u) throw new Error('There is no website for this one.'); await env.go(u); return view({ said: `Opened ${k === 'web' ? x.web : x.pw} in your browser.` }); }
  if (k === 'backup') { if (String(a.pw || '').length < 8) throw new Error('Use at least 8 letters or numbers for the backup password.'); const r = await env.dialog.showSaveDialog(env.win(), { title: 'Save the Vault backup', defaultPath: path.join(env.docs(), `Vault backup ${C.iso(new Date())}.mavault`), filters: [{ name: 'Vault backup', extensions: ['mavault'] }] }); used = Date.now(); if (r.canceled) return view(); fs.writeFileSync(r.filePath, seal({ acc: s.acc }, String(a.pw))); return view({ said: 'Backup saved. Without its password, nobody can open it, not even you.' }); }
  if (k === 'restore') { if (!a.pw) throw new Error('Type the password of the backup first.'); const r = await env.dialog.showOpenDialog(env.win(), { title: 'Choose the Vault backup', filters: [{ name: 'Vault backup', extensions: ['mavault'] }], properties: ['openFile'] }); used = Date.now(); if (r.canceled) return view(); if (fs.statSync(r.filePaths[0]).size > 5e6) throw new Error('This is not a Vault backup.'); const o = unseal(fs.readFileSync(r.filePaths[0], 'utf8'), String(a.pw)), m = new Map(s.acc.map((x) => [x.id, x])); let n = 0; for (const x of Array.isArray(o.acc) ? o.acc : []) { if (!x || typeof x.id !== 'string' || (m.has(x.id) && (m.get(x.id).at || 0) >= (x.at || 0))) continue; try { m.set(x.id, { ...clean(x), id: x.id.slice(0, 40), at: Number(x.at) || 0 }); n++; } catch (_e) { /* not a line this app wrote */ } } keep(`${n} ${n === 1 ? 'account' : 'accounts'} brought back.`, [...m.values()]); return view(); }
  throw new Error('Unknown button.');
}
module.exports = { init: (e) => { env = e; st = null; open = false; hello = null; setInterval(() => { if (open && Date.now() - used > (Number(process.env.MA_VAULT_IDLE) || IDLE)) shut(); }, 1000); }, run, lock: shut, isOpen: () => open, renews, soon, tick, bad, nextRen, seal, unseal, CHECK, asks };
