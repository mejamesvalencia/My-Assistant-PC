// What changed between two quotes, item by item. Reading only.
const say = (i) => [i.fit ? `${i.fit}${i.by ? ' by ' + i.by : ''}` : '', i.f.Size || '', i.qty > 1 ? 'qty ' + i.qty : ''].filter(Boolean).join(', ') || i.name;
const same = (a, b) => String(a || '').toLowerCase().replace(/[^a-z0-9]+/g, '') === String(b || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const keyed = (items) => { const n = {}; return items.map((i) => { const c = i.code; n[c] = (n[c] || 0) + 1; return { ...i, key: c + (n[c] > 1 ? '#' + n[c] : '') }; }); };
const label = (i) => i.key.replace(/#(\d+)$/, ' ($1)');
// Long lists (comments, glass): only the lines that are different.
function lines(a, b) { const A = String(a || '').split('; ').filter(Boolean), B = String(b || '').split('; ').filter(Boolean), x = A.filter((l) => !B.some((m) => same(l, m))), y = B.filter((l) => !A.some((m) => same(l, m))); return x.length || y.length ? [x.join('; '), y.join('; ')] : null; }
function compare(a, b) {
  const A = keyed(a.items), B = keyed(b.items), rows = [], used = new Set(); let equal = 0; const opts = A.some((i) => Object.keys(i.opt).length) && B.some((i) => Object.keys(i.opt).length);
  const add = (item, change, before, now, field, small) => rows.push({ item, change, field: field || '', ...(small ? { small: true } : {}), before: before || '–', now: now || '–' });
  for (const k of ['FINISH', 'GLAZING', 'FRAMING']) { const v = (q) => (q.header.find((h) => h[0] === k) || [])[1] || ''; if (!same(v(a), v(b))) add('Whole quote', 'Changed', v(a), v(b), k[0] + k.slice(1).toLowerCase()); }
  for (const n of B) {
    const o = A.find((i) => i.key === n.key); if (!o) { add(label(n), 'Added', '', `${n.name}: ${say(n)}`); continue; } used.add(o.key); const c = [];
    if (!same(o.name.replace(o.code, ''), n.name.replace(n.code, ''))) c.push(['Name', o.name, n.name]);
    if (o.qty !== n.qty) c.push(['Quantity', String(o.qty), String(n.qty)]); if (o.fit !== n.fit) c.push(['Fitting', o.fit || 'Not stated', n.fit || 'Not stated']); if (o.by !== n.by) c.push(['Installed by', o.by || 'Not stated', n.by || 'Not stated']);
    for (const f of ['Size', 'Frame', 'Finish', 'Site rating']) if (!same(o.f[f], n.f[f])) c.push([f, o.f[f], n.f[f]]);
    for (const f of ['Glass', 'Comments']) { const FT = /^(brick|clad|post)\s*-?\s*(in|fit)$/i, cut = (t) => (o.fit !== n.fit && f === 'Comments' ? String(t || '').split('; ').filter((l) => !FT.test(l)).join('; ') : t), d = lines(cut(o.f[f]), cut(n.f[f])); if (d) c.push([f, ...d]); }
    if (opts) for (const f of new Set([...Object.keys(o.opt), ...Object.keys(n.opt)])) { const d = lines(o.opt[f], n.opt[f]); if (d) c.push([f, ...d, true]); }
    if (!c.length) equal++; c.forEach(([f, x, y, small]) => add(label(n), 'Changed', x, y, f, small));
  }
  for (const o of A) if (!used.has(o.key)) add(label(o), 'Removed', `${o.name}: ${say(o)}`, '');
  const short = (q) => !!q.totalItems && q.totalItems !== q.items.length;
  return { rows, equal, before: A.length, now: B.length, opts, warn: [a.aq && b.aq && a.aq.replace(/\D/g, '').replace(/^0+/, '') !== b.aq.replace(/\D/g, '').replace(/^0+/, '') ? `These are different quotes: ${a.aq} and ${b.aq}.` : '', ...[a, b].filter(short).map((q) => `Only ${q.items.length} of ${q.totalItems} items could be read in ${q.fileName}. Check it by eye.`)].filter(Boolean) };
}
module.exports = { compare };
