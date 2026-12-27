// Rules for the Inventory page: search, pantry, renewals, seasonal swap, sizes. No AI, nothing is read or written here.
// Days are text like 2026-12-27. "st" is what this PC remembers (inventory.json).
const { plus, iso } = require('./calend');
const gap = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nice = (d) => { const [, m, x] = d.split('-').map(Number); return `${x} ${MN[m - 1].slice(0, 3)}`; }, long = (d) => `${nice(d)} ${d.slice(0, 4)}`, near = (d, t) => (gap(t, d) === 0 ? 'today' : gap(t, d) === 1 ? 'tomorrow' : gap(t, d) === -1 ? 'yesterday' : gap(t, d) > 300 || gap(t, d) < -60 ? long(d) : nice(d));
const months = (d, n) => { const [y, m, x] = d.split('-').map(Number), z = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(x, z))).toISOString().slice(0, 10); };
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// ---- Where is it?
const DROP = new Set('where is are the my our a an of i did put keep can you find show ang yung iyong mga si sa ko namin natin ba po na nasaan nasan asan saan hanapin please pls it'.split(' '));
const SAME = { gatas: 'milk', payong: 'umbrella', bigas: 'rice', kotse: 'car', sasakyan: 'car', sapatos: 'shoes', damit: 'clothes', gamot: 'medicine', susi: 'key', gunting: 'scissors', martilyo: 'hammer', libro: 'book', pasko: 'christmas', parol: 'lantern', telebisyon: 'tv', television: 'tv', cellphone: 'phone', bag: 'bag', itlog: 'egg', kape: 'coffee', asukal: 'sugar', asin: 'salt', mantika: 'oil', toyo: 'soy', suka: 'vinegar', orcr: 'or/cr', licence: 'license', lisensya: 'license', pasaporte: 'passport', seguro: 'insurance' };
const words = (s) => plain(s).replace(/\bo\.?r\.?\s*[/&-]?\s*c\.?r\b\.?/g, 'or/cr').replace(/[^a-z0-9ñ/]+/g, ' ').split(' ').map((w) => w.replace(/^\/+|\/+$/g, '')).filter((w) => w && !DROP.has(w)).map((w) => SAME[w] || w);
const root = (w) => (w.length > 3 ? w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1') : w), hit = (a, b) => root(a) === root(b) || (a.length > 2 && b.startsWith(a)) || (b.length > 3 && a.startsWith(b) && b.length >= a.length - 2);
function find(items, q, max = 8) {
  const w = words(q); if (!w.length) return []; const out = [];
  for (const x of items) { const t = words(x.title), g = words(x.tags.join(' ')), r = words([x.details, x.notes, x.place, x.scan].join(' ')); let s = 0, all = true; for (const k of w) { const v = t.some((y) => hit(k, y)) ? 6 : g.some((y) => hit(k, y)) ? 4 : r.some((y) => hit(k, y)) ? 1 : 0; if (!v) { all = false; break; } s += v; } if (all) out.push({ x, s: s - Math.min(2, t.length / 10) }); }
  return out.sort((a, b) => b.s - a.s || a.x.title.localeCompare(b.x.title)).slice(0, max).map((o) => o.x);
}
const place = (x) => (x.place ? x.place.replace(/ › /g, ', ') : 'No place set') + (x.pocket ? `, pocket ${x.pocket}` : '');
const state = (x) => [x.missing ? 'Marked missing' : '', x.lent ? `Lent to ${x.lent}` : '', x.who ? `${x.who} has it` : ''].filter(Boolean).join('. ');
// ---- Pantry
const FOOD = new Set(['pantry']), qty = (x) => `${Number.isInteger(x.qty) ? x.qty : Math.round(x.qty * 100) / 100}`;
const useBy = (x, o) => { const d = o && o.days ? plus(o.at, o.days) : ''; return d && x.exp ? (d < x.exp ? d : x.exp) : d || x.exp; };
function pantry(items, st, t, low) {
  return items.filter((x) => FOOD.has(x.cat) || st.open[x.id] || (x.cat === 'consumables' && (low(x) || x.need || (x.exp && gap(t, x.exp) <= 60)))).map((x) => {
    const o = st.open[x.id], by = o ? useBy(x, o) : x.exp, n = by ? gap(t, by) : null, l = low(x) || x.need, left = o ? `${qty(x)} unopened` : low(x) ? `Low, ${qty(x)} ${x.unit} left` : x.need ? 'On To buy in the Inventory App' : `${qty(x)} ${x.unit}`;
    return { id: x.id, n: x.title, open: !!o, qty: x.qty, by, days: n, low: l, ask: !!o && !o.days && !x.exp, tone: n !== null && n < 0 ? 're' : n !== null && n <= 1 ? 'am' : l ? 're' : 'mut', w: [o ? `Opened ${near(o.at, t)}` : '', by ? (n < 0 ? `${o ? 'Use-by' : 'Expiry'} date was ${near(by, t)}` : `${o ? 'use by' : 'Use by'} ${near(by, t)}`) : ''].filter(Boolean).join(', ') + (o || by ? '. ' : '') + left, was: st.days[x.id] || (/\bmilk\b|gatas/i.test(x.title) ? 5 : ''), list: st.listed[x.id] || null };
  }).sort((a, b) => (a.days === null ? 9999 : a.days) - (b.days === null ? 9999 : b.days) || b.low - a.low || a.n.localeCompare(b.n));
}
// ---- Renewals
const KINDS = { passport: ['Passport', 270], licence: ['Driver’s licence', 60], insurance: ['Insurance', 30], lto: ['Car registration', 30], other: ['Something else', 30] };
const kindOf = (s) => (/passport|pasaporte/i.test(s) ? 'passport' : /licen[cs]e|lisensya/i.test(s) ? 'licence' : /insurance|seguro/i.test(s) ? 'insurance' : /\bor\s*\/?\s*cr\b|registration|lto\b/i.test(s) ? 'lto' : 'other');
const PAPER = /passport|licen[cs]e|insurance|registration|permit|\bvisa\b|\bid\b|certificate|clearance|contract|membership|subscription/i;
// LTO: the last digit of the plate is the month (1 = January ... 0 = October), the one before it is the week.
function lto(plate, t, done) {
  const d = String(plate).replace(/\D/g, ''); if (d.length < 2) return null; const m = Number(d.slice(-1)) || 10, k = Number(d.slice(-2, -1)), i = k === 0 ? 3 : k <= 3 ? 0 : k <= 6 ? 1 : k <= 8 ? 2 : 3;
  for (let y = Number(t.slice(0, 4)); ; y++) { const p = `${y}-${String(m).padStart(2, '0')}-`, a = p + ['01', '08', '15', '22'][i], b = i === 3 ? `${p}${new Date(Date.UTC(y, m, 0)).getUTCDate()}` : p + ['07', '14', '21'][i]; if (b >= t && y !== done) return { from: a, to: b, first: p + '01', y, w: `${['1st', '2nd', '3rd', 'Last'][i]} week of ${MN[m - 1]}${y !== Number(t.slice(0, 4)) ? ' ' + y : ''}` }; }
}
function renewals(items, st, t) {
  const out = [], where = (k) => { const l = k === 'lto' ? find(items, 'or/cr', 1) : k === 'other' ? [] : find(items, KINDS[k][0].replace(/^Driver’s /, ''), 1); return l[0] ? `${l[0].title}: ${place(l[0])}` : ''; };
  const add = (o) => out.push({ ...o, days: gap(t, o.d), start: o.start || (o.lead % 30 === 0 && o.lead >= 60 ? months(o.d, -o.lead / 30) : plus(o.d, -o.lead)) });
  for (const x of items) if (x.exp && !FOOD.has(x.cat) && x.cat !== 'consumables' && (x.cat === 'documents' || PAPER.test(x.title))) { const k = kindOf(x.title); add({ id: 'i:' + x.id, n: x.title, k, d: x.exp, w: MN[Number(x.exp.slice(5, 7)) - 1] + ' ' + x.exp.slice(0, 4), lead: st.lead[k], where: x.place ? place(x) : '', own: false }); }
  for (const r of st.renew) { if (r.k === 'lto') { const l = lto(r.plate, t, r.done); if (l) add({ id: 'r:' + r.id, n: r.n, k: 'lto', d: l.to, w: l.w, lead: 0, start: l.first, week: l.from, plate: r.plate, where: where('lto'), own: true }); } else add({ id: 'r:' + r.id, n: r.n, k: r.k, d: r.d, w: MN[Number(r.d.slice(5, 7)) - 1] + ' ' + r.d.slice(0, 4), lead: st.lead[r.k], where: where(r.k), own: true }); }
  return out.map((r) => ({ ...r, now: r.start <= t, full: long(r.d), rem: r.days < 0 ? `${r.k === 'lto' ? 'The week has passed' : 'Expired'} ${long(r.d)}` : r.start <= t ? (r.week ? (t < r.week ? `This month, from ${nice(r.week)}` : `This week, until ${nice(r.d)}`) : `${r.days === 0 ? 'Today' : `${r.days} ${r.days === 1 ? 'day' : 'days'} left`}`) : `${near(r.start, t)}${r.week ? `, then ${nice(r.week)}` : `, ${r.lead % 30 === 0 && r.lead >= 90 ? r.lead / 30 + ' months' : r.lead + ' days'} before`}` })).sort((a, b) => a.d.localeCompare(b.d));
}
// One notification per step, also when the PC was off on that day: the start, then 30, 7 and 1 day before (LTO: the month, then the week).
function steps(r, t) { const l = (r.week ? [r.start, r.week, plus(r.d, -1)] : [r.start, ...[30, 7, 1].map((n) => plus(r.d, -n)).filter((d) => d > r.start), r.d]).filter((d) => d <= t); return l.length ? `${r.id}|${r.d}|${l[l.length - 1]}` : ''; }
// ---- Seasonal swap
const SWAPS = [['decorout', 'Christmas decor out', '09-01', 'christmas'], ['decorin', 'Christmas decor away', '01-07', 'christmas'], ['summer', 'Summer clothes out, rainy clothes away', '03-01', 'summer rainy'], ['rainy', 'Rainy clothes out, summer clothes away', '06-01', 'rainy summer'], ['school', 'School things ready', '06-01', 'school']];
const SEASON = { christmas: /christmas|xmas|\bpasko|parol/i, summer: /summer|swim|beach/i, rainy: /rainy|raincoat|\brain\b|kapote/i, school: /school|uniform/i };
function tagged(items, places, s) { const m = new Map(), re = SEASON[s]; for (const x of items) { if (!re.test([x.title, ...x.tags, x.place, x.ex.season || ''].join(' '))) continue; const p = x.place || 'No place set'; m.set(p, (m.get(p) || 0) + 1); } for (const p of places) if (re.test(p.name) && !m.has(p.path)) m.set(p.path, 0); return [...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, n]) => p.replace(/ › /g, ', ') + (n ? ` (${n} ${n === 1 ? 'item' : 'items'})` : '')); }
function swaps(items, places, st, t) {
  const y = Number(t.slice(0, 4)); return SWAPS.map(([id, n, md0, s]) => {
    const o = st.swaps[id] || {}, md = o.md || md0; if (o.off) return { id, n, off: true, md }; let d = '';
    for (const yy of [y - 1, y, y + 1]) { const c = `${yy}-${md}`; if (gap(c, t) <= 30 && !(o.done && o.done >= c)) { d = c; break; } } if (!d) d = `${y + 2}-${md}`;
    const show = o.snooze && o.snooze > d && gap(d, o.snooze) < 60 ? o.snooze : d; return { id, n, md, d, show, day: near(show, t), now: gap(t, show) <= 0, soon: gap(t, show) <= 14, snoozed: show !== d, where: s.split(' ').flatMap((k, i, l) => { const w = tagged(items, places, k); return w.length ? [(l.length > 1 ? (i ? 'Away: ' : 'Out: ') : '') + w.join('; ')] : []; }) };
  }).sort((a, b) => !!a.off - !!b.off || String(a.show).localeCompare(String(b.show)));
}
// ---- Children and sizes. A size is compared only with a size of the same kind: 10 with 6-7Y, but never 10 with M.
const LET = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
function size(s) { const t = String(s || '').toUpperCase().replace(/\s+/g, ''); let m; if (LET.includes(t)) return ['l', LET.indexOf(t)]; if ((m = /^(\d{1,2})(?:-(\d{1,2}))?M(?:OS?|ONTHS?)?$/.exec(t))) return ['n', Number(m[2] || m[1]) / 12]; if ((m = /^(?:EU|US|UK)?(\d{1,2}(?:\.5)?)(?:-(\d{1,2}))?(?:Y|T|YRS?|C)?$/.exec(t))) return ['n', Number(m[2] || m[1])]; return null; }
const PART = [['shoe', /shoe|sneaker|sandal|slipper|boot|tsinelas|sapatos/i], ['bottom', /pants?\b|short|jean|skirt|legging|bottom|trouser|pajama bottom/i], ['top', /shirt|top\b|blouse|dress|jacket|sweater|hoodie|polo|sando|onesie|romper|uniform|coat/i]];
const partOf = (x) => { const s = [x.ex.type || '', x.title, ...x.tags].join(' '); const p = PART.find(([, re]) => re.test(s)); return p ? p[0] : 'top'; };
const sizeOf = (x) => { if (size(x.ex.size)) return x.ex.size; for (const s of [x.title, x.details, ...x.tags]) { const m = /\bsize\s*:?\s*([\w.-]+)/i.exec(s) || /\b(\d{1,2}(?:-\d{1,2})?\s?(?:Y|T|M))\b/.exec(s); if (m && size(m[1])) return m[1]; } return ''; };
function outgrown(items, kids, st) {
  const cl = items.filter((x) => /^clothes/.test(x.cat)).map((x) => ({ x, p: partOf(x), z: sizeOf(x) })).filter((c) => c.z), has = (c, k) => { const n = words(k.name); return n.length && n.every((w) => words([c.x.title, ...c.x.tags, c.x.details, c.x.notes, c.x.who].join(' ')).includes(w)); };
  return kids.map((k) => { const l = cl.filter((c) => { const a = size(c.z), b = size(k[c.p]); return has(c, k) && a && b && a[0] === b[0] && a[1] < b[1]; }), key = `${k.id}|${k.top}|${k.bottom}|${k.shoe}`; if (!l.length || st.kept[k.id] === key) return null;
    const fits = kids.filter((o) => o.id !== k.id).map((o) => ({ id: o.id, name: o.name, n: l.filter((c) => { const a = size(c.z), b = size(o[c.p]); return a && b && a[0] === b[0] && a[1] >= b[1]; }).length })).filter((o) => o.n); return { kid: k.id, key, name: k.name, items: l.map((c) => ({ n: c.x.title, z: c.z })), where: [...new Set(l.map((c) => place(c.x)))].slice(0, 3), fits }; }).filter(Boolean);
}
// ---- Warranty
const claims = (items, t) => items.filter((x) => x.wEnd || x.tracker === 'warranties' || Object.keys(x.ex).some((k) => /^w[A-Z]/.test(k) && x.ex[k])).map((x) => ({ id: x.id, n: x.title, d: x.wEnd, w: !x.wEnd ? 'No end date' : gap(t, x.wEnd) < 0 ? `Ended ${long(x.wEnd)}` : `Ends ${long(x.wEnd)}, ${gap(t, x.wEnd)} days left`, over: !!x.wEnd && x.wEnd < t })).sort((a, b) => a.over - b.over || String(a.d || '9').localeCompare(String(b.d || '9')));
// ---- Typed lines. "opened a milk", "naubos na ang gatas", "where is my umbrella", "nasaan ang payong"
function read(text, items, st, low) {
  const s = plain(text).trim().replace(/[?!.]+$/, ''); let m;
  if ((m = /^(?:where(?:'s| is| are)?|nasaan|nasan|asan|saan|find|hanapin)\b\s*(.+)$/.exec(s))) { const l = find(items, m[1], 5); return { kind: 'where', q: m[1], l }; }
  const op = /^(?:i\s+|we\s+)?(?:just\s+)?(?:opened|binuksan(?: ko| namin)?|nagbukas(?: ako| kami)?)(?:\s+(?:na|ng|ang|yung|a|an|one|the|new|another|isang|up))*\s+(.+)$/.exec(s), en = /^(?:i\s+|we\s+)?(?:just\s+)?(?:finished|used up|ubos na|naubos(?: na)?|inubos(?: ko| namin)?)(?:\s+(?:na|ng|ang|yung|a|an|the|our|my))*\s+(.+)$/.exec(s) || /^(.+?)\s+(?:is\s+)?(?:finished|ubos na|naubos na|naubos)$/.exec(s), g = op || en; if (!g) return null;
  const all = find(items, g[1], 6), eat = all.filter((x) => FOOD.has(x.cat) || x.cat === 'consumables' || st.open[x.id]), l = eat.length ? eat : all; if (!l.length) return { kind: 'none', t: `“${g[1]}” was not found in your Inventory App.`, s: 'Add it there first, then type this again.' }; return { kind: 'stock', act: op ? 'open' : 'finish', l: l.map((x) => ({ id: x.id, n: x.title, qty: x.qty, unit: x.unit, open: !!st.open[x.id], place: place(x), was: st.days[x.id] || (/\bmilk\b/i.test(x.title) ? 5 : ''), exp: x.exp, low: low(x) })) };
}
const SHOP = /\b(shopping|grocer(?:y|ies)|groceries|mamimili|mamili|palengke|supermarket|puregold|landers|s&r)\b/i;
module.exports = { find, place, state, pantry, useBy, renewals, steps, lto, swaps, SWAPS, outgrown, size, claims, read, KINDS, SHOP, gap, near, long, nice, months, iso, plus, words };
