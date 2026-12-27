// The Invest tab: what is held, price alerts and the delisting watch. Keys are kept encrypted by Windows (coinkeys.bin); choices in invest.json.
const crypto = require('crypto'), Q = require('./coins'), C = require('./calend');
const HALF = 30 * 60000; let env, st = null, got = {}, px = null, nw = null, busy = null, at = 0, pxErr = '';
const peso = (n) => '₱' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n < 10 ? 2 : 0, maximumFractionDigits: n < 1 ? 6 : n < 1000 ? 2 : 0 });
const state = () => { if (st) return st; const o = env.load('invest.json', {}), arr = (v) => (Array.isArray(v) ? v : []), obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}); return (st = { hand: arr(o.hand), move: { on: o.move ? o.move.on !== false : true, pct: o.move && o.move.pct >= 1 ? o.move.pct : 5 }, goals: arr(o.goals), pick: obj(o.pick), told: obj(o.told), seen: arr(o.seen), watch: o.watch !== false }); };
const save = () => env.save('invest.json', st), keys = () => env.box.get() || {}, sym = (s) => String(s || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20), amount = (v) => { const n = Number(String(v).replace(/[₱,\s]/g, '')); if (!(n > 0) || n > 1e15) throw new Error('Type an amount above 0.'); return n; };
function rows() { const k = keys(), l = []; for (const ex of Object.keys(Q.EX)) if (k[ex] && got[ex] && got[ex].l) for (const x of got[ex].l) l.push({ id: ex + '|' + x.c, c: x.c, n: x.n, w: Q.EX[ex], ex }); for (const x of state().hand) l.push({ id: x.id, c: x.c, n: x.n, w: x.w, hand: true, ex: Object.keys(Q.EX).find((e) => Q.EX[e] === x.w) || '' }); return l; }
const any = () => Object.keys(keys()).length > 0 || state().hand.length > 0;
async function refresh(force) {
  if (busy) return busy; if (!any() && !state().goals.length) return; if (!force && Date.now() - at < 5 * 60000) return;
  busy = (async () => {
    const k = keys(); await Promise.all(Object.keys(Q.EX).map(async (ex) => { if (!k[ex]) { delete got[ex]; return; } try { got[ex] = { l: await Q.READ[ex](k[ex]), at: Date.now() }; } catch (e) { got[ex] = { ...(got[ex] || {}), err: e.message }; } }));
    try { px = await Q.prices([...rows().map((r) => r.c), ...state().goals.map((g) => g.c)], state().pick); pxErr = ''; } catch (e) { pxErr = e.message; } at = Date.now();
  })(); try { await busy; } finally { busy = null; }
}
async function watch(force) { if (!state().watch || !any()) { nw = null; return; } if (!force && nw && Date.now() - nw.at < HALF) return; const held = {}; rows().forEach((r) => { if (r.ex) (held[r.ex] = held[r.ex] || []).push(r.c); }); nw = { ...(await Q.news(keys(), held, C.iso(new Date()))), at: Date.now() }; }
function view() {
  const k = keys(), s = state(), l = rows().map((r) => { const p = px && px[r.c]; return { ...r, name: p ? p.name : '', now: p ? p.php * r.n : null, m: p ? p.m : null, d: p ? p.d : null, cost: p ? p.php : null, odd: r.c !== 'PHP' && (!p || p.cap < 3e11),  out: nw ? nw.hits.find((h) => h.c === r.c && h.ex === r.w && !h.part) || null : null }; }).sort((a, b) => (b.now || 0) - (a.now || 0)), big = l.filter((r) => r.now === null || r.now >= 50 || r.hand || r.out);
  return { rows: big, small: { n: l.length - big.length, sum: l.filter((r) => !big.includes(r)).reduce((a, r) => a + r.now, 0) }, total: l.reduce((a, r) => a + (r.now || 0), 0), none: l.filter((r) => r.now === null).map((r) => r.c), conn: Object.entries(Q.EX).map(([ex, name]) => ({ ex, name, on: !!k[ex], note: k[ex] ? k[ex].note : '', err: (got[ex] && got[ex].err) || '', end: k[ex] ? '…' + String(k[ex].key).slice(-4) : '' })), move: s.move, goals: s.goals.map((g) => ({ ...g, now: px && px[g.c] ? px[g.c].php : null })), watch: s.watch, news: nw, places: Q.HAND, at, err: pxErr, any: any() };
}
async function open({ fresh }) { await refresh(!!fresh || !at); await watch(!!fresh).catch(() => {}); return view(); }
async function connect({ ex, key, secret, pass }) {
  if (!Q.EX[ex]) throw new Error('Unknown exchange.'); const k = { key: String(key || '').trim(), secret: String(secret || '').trim(), pass: String(pass || '').trim() }; if (!k.key || !k.secret || (ex === 'kucoin' && !k.pass)) throw new Error(`Paste the key and the secret${ex === 'kucoin' ? ', and type the passphrase' : ''}.`); if (/[^\x21-\x7e]/.test(k.key + k.secret)) throw new Error('The key has a space or a strange letter in it. Copy it again.');
  k.note = await Q.CHECK[ex](k); const l = await Q.READ[ex](k); env.box.set({ ...keys(), [ex]: k }); got[ex] = { l, at: Date.now() }; await refresh(true); await watch(true).catch(() => {}); return view();
}
function disconnect({ ex }) { const k = keys(); delete k[ex]; env.box.set(Object.keys(k).length ? k : null); delete got[ex]; return view(); }
async function set({ act, id, c, n, w, over, php, pct, on }) {
  const s = state(), coin = sym(c); if (act === 'hand') { if (!coin) throw new Error('Type the short name of the coin, such as BTC.'); if (!Q.HAND.includes(w)) throw new Error('Choose where you keep it.'); const v = amount(n), i = s.hand.findIndex((x) => x.id === id); if (i >= 0) s.hand[i] = { ...s.hand[i], c: coin, n: v, w }; else s.hand.push({ id: crypto.randomUUID(), c: coin, n: v, w }); s.hand = s.hand.slice(-100); }
  else if (act === 'handDel') s.hand = s.hand.filter((x) => x.id !== id); else if (act === 'move') { if (typeof on === 'boolean') s.move.on = on; if (pct !== undefined) { const v = Number(pct); if (!(v >= 1 && v <= 90)) throw new Error('Choose between 1 and 90 percent.'); s.move.pct = v; } }
  else if (act === 'goal') { if (!coin) throw new Error('Type the short name of the coin, such as BTC.'); s.goals = [...s.goals, { id: crypto.randomUUID(), c: coin, over: over !== false, php: amount(php), on: true }].slice(-30); } else if (act === 'goalOn') { const g = s.goals.find((x) => x.id === id); if (g) { g.on = !g.on; delete g.hit; } } else if (act === 'goalDel') s.goals = s.goals.filter((x) => x.id !== id);
  else if (act === 'watch') { s.watch = !!on; nw = null; } else if (act === 'pick') { if (!coin || !/^[a-z0-9._-]{1,100}$/i.test(String(id))) throw new Error('Unknown coin.'); s.pick[coin] = id; } else throw new Error('Unknown setting.');
  save(); if (['hand', 'goal', 'pick'].includes(act)) await refresh(true); if (act === 'watch' || act === 'hand') await watch(true).catch(() => {}); return view();
}
const same = ({ c }) => Q.same(sym(c));
const openable = (u) => !!nw && [...nw.latest, ...nw.hits].some((x) => x.u && x.u === u);
// Every 30 minutes. A coin is told once a day, a target once, a delisting once.
let last = 0; async function tick(now = new Date()) {
  if (Date.now() - last < HALF || env.quiet() || (!any() && !state().goals.length)) return; last = Date.now(); await refresh(true); await watch(true).catch(() => {}); const s = state(), t = C.iso(now); let ch = false;
  if (nw) for (const h of nw.hits) if (!s.seen.includes(h.k)) { s.seen = [...s.seen, h.k].slice(-200); ch = true; env.pop(h.part ? `${h.ex} ends some ${h.c} pairs` : `${h.ex} will delist ${h.c}`, h.part ? `${h.pairs.slice(0, 4).join(', ')}${h.d ? ' on ' + C.nice(h.d) : ''}. The coin itself stays.` : `${h.d ? 'On ' + C.nice(h.d) + '. ' : ''}You hold it there. Open Money › Invest.`, 'A delisting notice about a coin you hold.'); }
  if (px && !pxErr) {
    if (s.move.on) { const l = [...new Set(rows().map((r) => r.c))].filter((c) => px[c] && px[c].d !== null && Math.abs(px[c].d) >= s.move.pct && s.told[c] !== t && rows().filter((r) => r.c === c).reduce((a, r) => a + r.n * px[c].php, 0) >= 50); if (l.length) { l.forEach((c) => { s.told[c] = t; }); ch = true; env.pop(l.length === 1 ? `${px[l[0]].name} moved ${Math.abs(px[l[0]].d).toFixed(1)}% in a day` : `${l.length} of your coins moved a lot`, l.slice(0, 5).map((c) => `${px[c].name} ${px[c].d > 0 ? 'up' : 'down'} ${Math.abs(px[c].d).toFixed(1)}%, ${peso(px[c].php)}`).join('\n'), 'A coin you hold moved a lot today.'); } }
    for (const g of s.goals) { const p = px[g.c]; if (g.on && p && (g.over ? p.php >= g.php : p.php <= g.php)) { g.on = false; g.hit = t; ch = true; env.pop(`${p.name} is ${g.over ? 'at or above' : 'at or below'} ${peso(g.php)}`, `Now ${peso(p.php)}. This alert is off now.`, 'One of your price alerts was reached.'); } }
  } if (ch) save(); env.changed();
}
const alarms = () => (nw ? nw.hits.filter((h) => !h.part) : []);
module.exports = { init: (e) => { env = e; st = null; got = {}; px = nw = null; at = last = 0; }, open, view, connect, disconnect, set, same, openable, tick, alarms };
