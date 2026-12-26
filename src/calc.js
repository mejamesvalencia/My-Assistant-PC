// Dates only: working days, the week names used in the records sheet, and the shop drawing deadline.
// Lead times are used only to estimate when to submit the shop drawings (James, 26 Dec 2026). Do not use them for anything else.
const DEF = { breaks: [{ from: '2026-12-19', to: '2027-01-05' }], brick: [6, 6], post: [8, 10], fineline: [8, 10], otiima: [16, 16], measure: 7, pages: 10, few: 5, many: 10 };
const TYPES = { brick: 'Brick-in or clad-fit', post: 'Post-fit', fineline: 'Fineline brick-in', otiima: 'Otiima by sea' };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); if (!m || m[1] < 2000 || m[1] > 2100) return false; const d = new Date(+m[1], m[2] - 1, +m[3]); return iso(d) === s; };
const at = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const off = (d, breaks) => { const s = iso(d); return breaks.some((b) => s >= b.from && s <= b.to); };
const show = (d) => d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '');
// Working days that have passed since "from" (that day itself is not counted). Weekends and the break are left out.
function workdays(from, to, breaks) {
  const d = new Date(from), end = iso(new Date(to)); if (isNaN(d)) return 0; d.setHours(12, 0, 0, 0); let n = 0;
  for (let i = 0; i < 6000 && iso(d) < end; i++) { d.setDate(d.getDate() + 1); if (d.getDay() % 6 && !off(d, breaks)) n++; } return n;
}
// A week belongs to the month its Wednesday is in: "Dec2026 W3".
function week(day) {
  const m = new Date(day); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); const w = new Date(m); w.setDate(w.getDate() + 2); const e = new Date(m); e.setDate(e.getDate() + 7);
  return { from: m, to: e, name: `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][w.getMonth()]}${w.getFullYear()} W${Math.ceil(w.getDate() / 7)}` };
}
const num = (v, a, b, d) => { const n = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(n) ? d : Math.min(b, Math.max(a, n)); };
// Counts back from the delivery date: lead time (calendar days without the break), site measure for post-fit, then the client's review.
function deadline({ delivery, pages, type, measure, lead }, c) {
  if (!TYPES[type]) type = 'brick'; const q = lead && lead[type], wk = q || c[type], post = type === 'post', known = pages !== '' && pages != null && Number(pages) > 0, pg = num(pages, 0, 5000, 0), rev = pg > c.pages ? c.many : c.few, sm = num(measure, 0, 365, c.measure);
  const range = wk[0] === wk[1] ? `${wk[0]}` : `${wk[0]} to ${wk[1]}`, base = { type, weeks: wk, fromQuote: !!q };
  const run = (w) => {
    const d = at(delivery); let sk = 0; const back = (n) => { while (n > 0) { d.setDate(d.getDate() - 1); if (off(d, c.breaks)) sk++; else n--; } };
    back(w * 7 + (post ? sm : 0)); while (!(d.getDay() % 6) || off(d, c.breaks)) d.setDate(d.getDate() - 1);
    const ap = new Date(d); let n = rev; while (n > 0) { d.setDate(d.getDate() - 1); if (d.getDay() % 6 && !off(d, c.breaks)) n--; } return { ap, se: d, sk };
  };
  const how = `${range} weeks${q ? ' (from the quote)' : ''}, counted from ${post ? 'the site measure, ' + sm + ' days after approval' : 'the approved drawings'}. ${known ? pg + ' page' + (pg === 1 ? '' : 's') : 'Pages not known'}: ${rev} working days for the client.`;
  if (!isDate(delivery)) return { ...base, ok: false, how };
  const safe = run(wk[1]), last = run(wk[0]);
  return { ...base, ok: true, send: show(safe.se), approve: show(safe.ap), sendIso: iso(safe.se), delivery: show(at(delivery)), late: iso(safe.se) < iso(new Date()), how: `${how}${safe.sk ? ` ${safe.sk} break days not counted.` : ''}${wk[0] !== wk[1] ? ` With ${wk[0]} weeks, the latest is ${show(last.se)}.` : ''}` };
}
// A delivery date written in a note ("in time for February delivery"). Only a month = its first day, the worst case.
const MON = 'january february march april may june july august september october november december'.split(' ');
function dateIn(text, ref) {
  const t = String(text || '').toLowerCase(), r = new Date(ref); r.setHours(0, 0, 0, 0); if (isNaN(r) || !/\b(deliver\w*|site|frames?|ready|need\w*|require\w*|install\w*)\b/.test(t)) return '';
  let m = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2}|\d{2})\b/.exec(t); if (m) { const s = `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return isDate(s) && at(s) >= r ? s : ''; }
  m = new RegExp(`(?:\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?\\b(${MON.join('|')})\\b(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\d))?(?:,?\\s+(20\\d{2}))?`).exec(t); if (!m || (m[2] === 'may' && !/\b(in|by|for|early|mid|late|end of|\d+(st|nd|rd|th)?)\s+may\b|\bmay\s+(20\d{2}|deliver)/.test(t))) return '';
  const day = m[1] || m[3], mo = MON.indexOf(m[2]); let y = m[4] ? +m[4] : r.getFullYear();
  if (!m[4] && new Date(y, mo, day ? +day : 28) < r) y++; const s = `${y}-${String(mo + 1).padStart(2, '0')}-${String(day || 1).padStart(2, '0')}`; return isDate(s) ? s : '';
}
// Checks what was typed in Settings. Anything not usable keeps its old value.
function tidy(v, old) {
  const o = { ...DEF, ...(old || {}) }; if (!v || typeof v !== 'object') return o; const out = { ...o };
  Object.keys(TYPES).forEach((k) => { if (Array.isArray(v[k])) { const a = num(v[k][0], 1, 104, o[k][0]), b = num(v[k][1], 1, 104, o[k][1]); out[k] = [Math.min(a, b), Math.max(a, b)]; } });
  ['measure', 'pages', 'few', 'many'].forEach((k) => { if (k in v) out[k] = num(v[k], k === 'measure' ? 0 : 1, 365, o[k]); });
  if (Array.isArray(v.breaks)) { v.breaks.forEach((b) => { if (!b || !isDate(b.from) || !isDate(b.to)) throw new Error('Choose both dates of the break.'); if (b.from > b.to) throw new Error('The break must start before it ends.'); if ((at(b.to) - at(b.from)) / 864e5 > 92) throw new Error('A break cannot be longer than 3 months.'); }); out.breaks = v.breaks.slice(0, 12).map((b) => ({ from: b.from, to: b.to })).sort((a, b) => a.from.localeCompare(b.from)); }
  return out;
}
module.exports = { DEF, TYPES, workdays, week, deadline, dateIn, tidy, isDate, iso };
