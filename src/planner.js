// The Calendar page: puts Google Calendar, the DGA app, bills, birthdays and holidays together. Adds new Google events, and nothing else.
const crypto = require('crypto'), G = require('./gapi'), A = require('./gauth'), C = require('./calend'), D = require('./dga'), Pap = require('./paper'), Post = require('./postbox');
const { shell } = require('electron');
const KINDS = ['ev', 'note', 'dga', 'dead', 'due', 'fup', 'bill', 'bday', 'ren', 'hol'], REM = [0, 10, 15, 60], enc = encodeURIComponent;
let env, st = null, cals = null, kept = new Map(), told = new Set(), draft = null, planUndo = null;
const state = () => { if (st) return st; const o = env.load('calendar.json', {}), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}); return (st = { off: Array.isArray(o.off) ? o.off.filter((k) => KINDS.includes(k)) : [], rem: REM.includes(o.rem) ? o.rem : 15, ws: o.ws === 1 ? 1 : 0, cals: obj(o.cals), plan: obj(o.plan) }); };
const save = () => env.save('calendar.json', st), on = () => A.api().cal;
function forget() { cals = null; kept = new Map(); draft = null; }
async function calendars(fresh) {
  if (cals && !fresh && Date.now() - cals.at < 30 * 60000) return cals.v; const v = []; let t = ''; do { const j = await G.cal('users/me/calendarList', { fields: 'nextPageToken,items(id,summary,summaryOverride,selected,primary,deleted)', maxResults: 250, pageToken: t }); v.push(...(j.items || [])); t = j.nextPageToken || ''; } while (t);
  cals = { at: Date.now(), v: v.filter((x) => !x.deleted).map((x) => ({ id: x.id, name: x.primary ? 'My calendar' : x.summaryOverride || x.summary || x.id, main: !!x.primary, def: !!(x.primary || (x.selected && !/#(holiday|weather|contacts)@/.test(x.id))) })).sort((a, b) => b.main - a.main || a.name.localeCompare(b.name)) }; return cals.v;
}
const shown = (c) => { const v = state().cals[c.id]; return typeof v === 'boolean' ? v : c.def; };
async function one(c, from, to, fresh) {
  const k = [c.id, from, to].join('|'), h = kept.get(k); if (h && !fresh && Date.now() - h.at < 5 * 60000) return h.v; const v = []; let t = '', n = 0;
  do { const j = await G.cal(`calendars/${enc(c.id)}/events`, { timeMin: C.at(from).toISOString(), timeMax: C.at(C.plus(to, 1)).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: 1000, pageToken: t }); v.push(...(j.items || [])); t = j.nextPageToken || ''; } while (t && ++n < 5);
  if (kept.size > 60) kept.clear(); kept.set(k, { at: Date.now(), v }); return v;
}
// Google events on these days. bad = calendars that did not answer.
async function google(from, to, fresh) {
  const l = (await calendars(fresh)).filter(shown), bad = [], r = await Promise.all(l.map(async (c) => { try { return C.google(await one(c, from, to, fresh), c.name); } catch (e) { if (e.code) throw e; bad.push(c.name); return []; } })), seen = new Set();
  return { items: r.flat().filter((x) => { const k = x.gid + '|' + x.d; if (x.d < from || x.d > to || seen.has(k)) return false; seen.add(k); return true; }), bad };
}
// Events of the next days for Home and The Valencia Daily. Never stops them: without an answer it is just empty.
async function soon(n = 8) {
  const t = C.iso(new Date()), off = state().off, g = async () => { if (!on() || off.includes('ev')) return []; try { return (await google(t, C.plus(t, n))).items.filter((x) => x.k === 'ev' && x.first !== false); } catch (_e) { return []; } };
  const nn = async () => { if (off.includes('note')) return []; try { return (await env.notes(t, C.plus(t, n))).filter((x) => !x.other && x.first && (!x.often || x.d === t)); } catch (_e) { return []; } }; return (await Promise.all([g(), nn()])).flat();
}
// Google events of the next 12 months, for the list of all dates.
async function year(fresh) { if (!on()) return []; const t = C.iso(new Date()); return (await google(t, C.plus(t, 365), fresh)).items; }
// Birthdays that are only in Google Calendar, for today’s paper.
async function greets() { if (!on()) return []; const t = C.iso(new Date()); try { return (await google(t, t)).items.filter((x) => x.k === 'bday'); } catch (_e) { return []; } }
async function view({ from, to, fresh }) {
  const today = C.iso(new Date()), s = state(), lock = env.locked(), warn = []; if (!C.isDay(from) || !C.isDay(to) || to < from || C.plus(from, 70) < to) throw new Error('Unknown dates.');
  const a = A.api(), parts = [[from, to]], end = C.plus(today, 8); if (!(from <= today && to >= end)) parts.push([today, end]); const inR = (x) => parts.some(([p, q]) => x.d >= p && x.d <= q) || (['dead', 'due', 'fup', 'dga'].includes(x.k) && x.d >= today && x.d <= C.plus(today, 45));
  const gg = async () => { if (lock || !a.cal) return []; try { const r = await Promise.all(parts.map(([p, q]) => google(p, q, fresh))); const bad = [...new Set(r.flatMap((x) => x.bad))]; if (bad.length) warn.push({ t: `Not read this time: ${bad.join(', ')}.` }); const got = new Map(); r.flatMap((x) => x.items).forEach((x) => got.set(x.id, x)); return [...got.values()]; } catch (e) { warn.push({ t: e.message, conn: ['calOff', 'scope', 'off'].includes(e.code) }); return []; } };
  let isDga = false; const dd = async () => { try { const x = await D.status(); if (!x.on) return []; isDga = true; const [[l, r], ev] = await Promise.all([env.both(fresh), D.events(from < today ? from : today, to > C.plus(today, 45) ? to : C.plus(today, 45))]); if (!ev) warn.push({ t: 'The events of the DGA app could not be read with your login.' }); return [...C.dga(ev || []), ...C.dues(l, r, env.breaks())]; } catch (e) { warn.push({ t: e.message }); return []; } };
  const bb = async () => { if (lock) return null; try { return await env.budget(fresh); } catch (e) { warn.push({ t: 'Bills: ' + e.message }); return null; } };
  const nn = async () => { if (lock) return []; try { const r = await Promise.all(parts.map(([p, q], i) => env.notes(p, q, fresh && !i))), m = new Map(); r.flat().forEach((x) => m.set(x.id, x)); return [...m.values()]; } catch (e) { warn.push({ t: 'NoteApp: ' + e.message }); return []; } };
  const [g, d, b, nt] = await Promise.all([gg(), dd(), bb(), nn()]), me = env.me(), items = [...g, ...nt, ...d, ...(lock ? [] : C.own(me, ...parts.reduce(([p, q], [x, y]) => [p < x ? p : x, q > y ? q : y]))), ...(lock ? [] : env.renews(from < today ? from : today, to > end ? to : end)), ...C.holidays(from < today ? from : today, to > end ? to : end)];
  let bud = null, late = []; if (b && b.status === 'ok') { const l = C.bills(b.bills, s.plan); items.push(...l); late = l.filter((x) => x.late); bud = { mode: b.mode, tick: b.can.tick && env.canAdd(), list: b.bills.filter((x) => x.due) }; }
  const names = new Set(items.filter((x) => x.who && typeof x.who === 'string').map((x) => x.d + x.who.toLowerCase().split(' ')[0])), out = items.filter((x) => inR(x) && !(x.k === 'bday' && x.gid && names.has(x.d + x.n.toLowerCase().split(/[\s’']/)[0]))), wk = Date.now() - 7 * 864e5;
  return { from, to, today, items: out, late, set: { off: s.off, rem: s.rem, ws: s.ws }, cals: !lock && a.cal && cals ? cals.v.map((c) => ({ id: c.id, name: c.name, on: shown(c) })) : [], warn, breaks: env.breaks(), lock, pics: lock ? {} : env.pics(out), google: a.cal, ready: a.ready, dga: isDga, bud, review: lock ? null : { paid: b && b.status === 'ok' ? b.bills.filter((x) => x.paidAt && x.paidAt > wk).length : null, mails: A.api().mail ? Post.doneSince(wk) : null }, undo: planUndo ? planUndo.t : '', at: Date.now() };
}
async function due({ fresh }) { if (!(await D.status()).on) return { items: [] }; return { items: C.deadlines(await env.dueRows(fresh)) }; } // reads project folders, so it comes a little later
function set({ key, value }) {
  const s = state(); if (key === 'kind' && KINDS.includes(value)) s.off = s.off.includes(value) ? s.off.filter((x) => x !== value) : [...s.off, value]; else if (key === 'rem' && REM.includes(value)) { s.rem = value; } else if (key === 'ws' && (value === 0 || value === 1)) s.ws = value;
  else if (key === 'cal' && !env.locked()) { const c = cals && cals.v.find((x) => x.id === value); if (!c) throw new Error('Unknown calendar.'); s.cals[c.id] = !shown(c); } else throw new Error('Unknown setting.'); save(); return { ok: true };
}
// Typing only prepares it. add() sends exactly what was shown, once.
async function read({ text }) {
  const r = C.read(text); if (!r) return null; if (!r.ok) return { can: false, t: r.t, s: r.s }; if (!on()) return { can: false, t: `“${r.t}”, ${C.nice(r.d)}`, s: 'Allow Google Calendar on Connections first.', conn: true };
  let c = []; if (r.h !== null) { try { c = [...(await google(r.d, r.d)).items, ...(await env.notes(r.d, r.d).catch(() => []))].filter((x) => C.isE(x) && x.h < r.e && x.e > r.h); } catch (_e) { /* it is only a hint */ } } draft = { ...r, id: 'ma' + crypto.randomBytes(12).toString('hex') };
  return { can: true, id: draft.id, d: r.d, t: `Add “${r.t}”, ${C.nice(r.d)}${r.d.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + r.d.slice(0, 4) : ''}, ${C.span(r)}?`, s: `${r.late ? 'This time has passed today. ' : ''}${c.length ? `Overlaps with ${c[0].n}. ` : ''}Goes to your Google calendar.` };
}
async function add({ id }) { if (!draft || draft.id !== id) throw new Error('Type the event again.'); const x = draft, r = await G.addEvent(C.toGoogle(x, x.id)); draft = null; kept = new Map(); return { ok: true, d: x.d, gid: r.id || x.id, link: r.htmlLink || '', t: `“${x.t}” added to Google Calendar, ${C.nice(x.d)}, ${C.span(x)}.` }; }
// From Chat: what was on the card, after James could change it. x = { t, d, h, e }, h null = all day. Add only.
async function put(x) { if (!on()) throw new Error('Allow Google Calendar on Connections first.'); const r = await G.addEvent(C.toGoogle(x, 'ma' + crypto.randomBytes(12).toString('hex'))); kept = new Map(); return { link: r.htmlLink || '', t: `“${x.t}” added to Google Calendar, ${C.nice(x.d)}, ${C.span(x)}.` }; }
async function open({ link }) { let u; try { u = new URL(String(link)); } catch (_e) { throw new Error('Unknown link.'); } if (u.protocol !== 'https:' || !/^(www|calendar)\.google\.com$/.test(u.hostname)) throw new Error('Unknown link.'); await shell.openExternal(u.href); return { ok: true }; }
const SKIP = new Set('the and for with from lunch dinner breakfast meeting meet call visit party trip going our your new day birthday sunday monday tuesday wednesday thursday friday saturday ang mga para kay ni sa ng si'.split(' '));
const bits = (s) => String(s).toLowerCase().replace(/[’']s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !SKIP.has(w));
// What helps before an event: its own details, emails with the same people or words, a birthday close to it, and the weather.
async function prep({ gid, d }) {
  const x = (await google(d, d)).items.find((v) => v.gid === gid && v.d === d); if (!x) throw new Error('This event was not found. Refresh the calendar.'); const out = [], w = bits(x.n), mails = new Set(x.who.map((p) => p.email)), first = new Set(x.who.flatMap((p) => bits(p.name.split('@')[0])));
  if (x.loc) out.push({ k: 'Where', t: x.loc }); if (x.who.length) out.push({ k: 'With', t: x.who.map((p) => p.name).slice(0, 6).join(', ') + (x.who.length > 6 ? ` and ${x.who.length - 6} more` : '') }); if (x.note) out.push({ k: 'Notes', t: x.note });
  if (A.api().mail) Post.list().map((m) => { const p = m.sent || m.draft ? m.to : [m.from], nm = p.flatMap((q) => bits(q.name.split('@')[0])), sj = bits(m.subj); return { m, n: (p.some((q) => mails.has(q.email)) ? 3 : 0) + (nm.some((q) => w.includes(q) || first.has(q)) ? 2 : 0) + sj.filter((q) => w.includes(q)).length }; }).filter((v) => v.n >= 2 || (v.n === 1 && w.length === 1)).sort((a, b) => b.n - a.n || b.m.at - a.m.at).slice(0, 3).forEach(({ m }) => out.push({ k: m.draft ? 'Draft, not sent' : m.is.includes('wait') ? 'Email, waiting for a reply' : m.is.includes('reply') ? 'Email, no reply yet' : 'Email', t: `${m.draft || m.sent ? 'To ' + (m.to[0] ? m.to[0].name : '') : m.from.name}: ${m.subj}`, mail: m.key }));
  C.own({ ...env.me(), counts: [], paydays: [] }, C.plus(d, -7), C.plus(d, 7)).filter((b) => w.includes(bits(b.who)[0]) || first.has(bits(b.who)[0]) || Math.abs(C.at(b.d) - C.at(d)) <= 2 * 864e5).forEach((b) => out.push({ k: 'Birthday', t: `${b.n}: ${b.d === d ? 'the same day' : C.nice(b.d)}` }));
  const n = Math.round((C.at(d) - C.at(C.iso(new Date()))) / 864e5); if (n >= 0 && n <= 9) { try { const s = await Pap.skyOn(d); out.push({ k: 'Weather in Bacolor', t: s.alert || s.line.charAt(0).toUpperCase() + s.line.slice(1) }); } catch (_e) { /* left out */ } } if (n > 9) out.push({ k: 'Weather', t: 'Shown from 9 days before.' }); return { items: out };
}
// Plan my day: only times for today's bills, kept on this PC. To-dos join when NoteApp is connected.
async function plan({ save: go }) {
  const today = C.iso(new Date()), b = await env.budget(), now = new Date(), l = b && b.status === 'ok' ? C.bills(b.bills, {}).filter((x) => !x.fin && (x.d === today || x.late)) : [], ev = [...(on() ? (await google(today, today)).items.filter((x) => x.k === 'ev') : []), ...(await env.notes(today, today).catch(() => [])).filter((x) => C.isE(x)), ...((await D.status()).on ? C.dga((await D.events(today, today)) || []).filter((x) => x.d === today) : [])], r = C.slots(l, ev, now.getHours() + now.getMinutes() / 60); if (!go) return { slots: r.map((x) => ({ n: x.n, h: C.hr(x.h) })), left: l.length - r.length };
  const s = state(); planUndo = { was: s.plan, t: 'Times set for today. You get a reminder at each one.' }; s.plan = { [today]: Object.fromEntries(r.map((x) => [x.id, x.h])) }; save(); return { ok: true };
}
function planBack() { if (planUndo) { state().plan = planUndo.was; planUndo = null; save(); } return { ok: true }; }
const planOk = () => { planUndo = null; return { ok: true }; };
async function tick(now = new Date()) {
  const s = state(), today = C.iso(now), h = now.getHours() + now.getMinutes() / 60, say = (k, a, b, c) => { if (told.has(k)) return; told.add(k); env.pop(a, b, c); };
  if (s.rem && on() && !s.off.includes('ev')) { try { for (const x of (await google(today, C.plus(today, 1))).items) { const m = x.start ? (x.start - now) / 60000 : -1; if (x.k === 'ev' && x.first && m > -1 && m <= s.rem) say(x.gid + x.start, x.n, `${m < 1 ? 'Now' : `In ${Math.round(m)} ${Math.round(m) === 1 ? 'minute' : 'minutes'}`}, ${C.hr(x.h)}${x.loc ? '\n' + x.loc : ''}`, `An event starts at ${C.hr(x.h)}.`); } } catch (_e) { /* tries again */ } }
  const p = s.plan[today]; if (p && !env.quiet() && Object.values(p).some((v) => h >= v && h < v + 0.5)) { const b = await env.budget().catch(() => null); if (b && b.status === 'ok') for (const [k, v] of Object.entries(p)) { const x = b.bills.find((y) => y.monthId + '|' + y.id === k); if (x && !x.paid && h >= v && h < v + 0.5) say(today + k, `Pay ${x.name}`, `Planned for ${C.hr(v)}`, 'Something you planned is due now.'); } }
}
module.exports = { put, init: (e) => { env = e; st = null; forget(); told = new Set(); planUndo = null; }, view, due, set, read, add, open, prep, plan, planBack, planOk, soon, year, greets, tick, forget, on };
