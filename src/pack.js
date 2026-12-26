// Job Pack: read fresh each time from the project's own folder (newest quote, emails, Instruction notes). Nothing is stored or changed.
const fs = require('fs'), F = require('./folders'), K = require('./calc'), { readMail } = require('./mail'), { readQuote } = require('./quote'), { decide } = require('./queue');
const seen = new Map(); // read once per file version
async function cached(f, fn) { const s = fs.statSync(f), k = `${f}|${s.mtimeMs}|${s.size}`; if (seen.has(k)) return seen.get(k); const v = await fn(await fs.promises.readFile(f)); if (seen.size > 40) seen.clear(); seen.set(k, v); return v; }
const quoteOf = (x) => cached(x.path, (b) => readQuote(b, x.name));
const key = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 90);
async function notesOf(base, warn) {
  const files = F.instructions(base), notes = [], had = new Set(), subjects = [], add = (n) => { const k = key(n.t); if (k.length < 5 || had.has(k)) return; had.add(k); notes.push(n); };
  for (const x of files.filter((f) => /\.txt$/i.test(f.name)).slice(0, 12)) {
    let t = ''; try { t = fs.readFileSync(x.path, 'utf8').slice(0, 40000); } catch (_e) { warn.push(`${x.name} could not be read.`); continue; } const L = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const mine = L.filter((l) => /^- .+\[.+\]$/.test(l)); if (mine.length) subjects.push(key(L[0]));
    (mine.length ? mine : L.slice(0, 25)).forEach((l) => { const m = /^- (Deadline|Open question|Change|Instruction|Quote): (.*) \[(.+)\]$/.exec(l); add(m ? { k: m[1], t: m[2], src: `${m[3]} (${x.rev})` } : { k: /\?|\bTBC\b|to be confirmed/i.test(l) ? 'Open question' : 'Instruction', t: l.slice(0, 300), src: `${x.name}, ${x.rev}` }); });
  }
  for (const x of files.filter((f) => /\.msg$/i.test(f.name)).slice(0, 6)) {
    let m; try { m = await cached(x.path, (b) => { const r = readMail(b); return { subject: r.subject, date: r.date, notes: r.notes }; }); } catch (_e) { warn.push(`${x.name} could not be read.`); continue; }
    if (subjects.includes(key(m.subject))) continue; // its notes were already chosen when the job was created
    m.notes.forEach((n) => add({ ...n, src: `${n.src} (${x.rev})` }));
  }
  return notes;
}
// Which lead time applies: brick-in and clad-fit items are needed first, so they decide when there are any.
function typeOf(items) { const b = items.filter((i) => i.fit === 'Brick-In' || i.fit === 'Clad-fit'), l = b.length ? b : items; if (l.some((i) => /otiima/i.test(i.frame))) return 'otiima'; if (!b.length) return items.some((i) => i.fit === 'Post-Fit') ? 'post' : 'brick'; return b.some((i) => /fineline/i.test(i.frame)) ? 'fineline' : 'brick'; }
async function build(p, base, jip) {
  const warn = [], list = F.projectQuotes(base, jip, p.aq), mine = list.filter((q) => !q.other && !q.variation); let q = null, src = null;
  for (const x of mine.slice(0, 3)) { try { const r = await quoteOf(x); if (!r.scanned) { q = r; src = x; break; } warn.push(`${x.name} is a scan, so an older quote was read.`); } catch (_e) { warn.push(`${x.name} could not be read.`); } }
  if (!q && warn.length) warn.push('No readable quote was found.'); if (q && q.totalItems && q.totalItems !== q.items.length) warn.push(`Only ${q.items.length} of ${q.totalItems} items could be read. Check the quote.`);
  const items = q ? q.items : [], notes = await notesOf(base, warn), had = new Set(notes.map((n) => key(n.t))); if (q) q.notes.forEach((n) => { if (!had.has(key(n.t))) notes.push(n); });
  const group = (f) => { const l = items.filter((i) => (i.fit || 'Fit not stated') === f); return l.length ? [{ fit: f, items: l.map((i) => i.code).join(', '), qty: l.reduce((s, i) => s + i.qty, 0), by: [...new Set(l.map((i) => i.by || 'not stated'))].join(' and ') }] : []; };
  const fits = new Set(items.map((i) => i.fit)), hint = notes.filter((n) => n.k === 'Deadline').map((n) => ({ d: K.dateIn(n.t, p.received || Date.now()), n })).find((x) => x.d);
  return { quote: src && { name: src.name, path: src.path, where: src.where, rv: q.rv }, quotes: list.length, groups: ['Brick-In', 'Clad-fit', 'Post-Fit', 'Fit not stated'].flatMap(group), partial: (fits.has('Brick-In') || fits.has('Clad-fit')) && fits.has('Post-Fit'), oz: decide(items).oz, read: !!q, open: notes.filter((n) => n.k === 'Open question'), notes: notes.filter((n) => n.k !== 'Open question'), type: q ? typeOf(items) : 'brick', lead: q ? q.lead : {}, hint: hint ? { date: hint.d, note: hint.n.t, src: hint.n.src } : null, warn };
}
module.exports = { build, quoteOf };
