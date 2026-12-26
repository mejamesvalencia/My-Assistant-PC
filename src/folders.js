// Same search as the DGA app's JIP Folder button: Builder + Address, then Address only, then the closest options.
const fs = require('fs'), path = require('path'), os = require('os');
const { nameInfo } = require('./quote');
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_e) { return false; } };
const REL = { project: path.join('DGA SHARE - 4. DRAFTING', '01. DGA Shop Drawings'), jip: 'DGA SHARE - 3. JOBS IN PROGRESS', qip: 'DGA SHARE - 2. QUOTES IN PROGRESS' };
const auto = {}; // kept for a minute, so the disk is not searched again and again
function findRoot(kind, main) { const k = kind + '|' + (main || ''), c = auto[k]; if (c && Date.now() - c.t < 60000 && (!c.v || isDir(c.v))) return c.v; const v = lookRoot(kind, main); auto[k] = { t: Date.now(), v }; return v; }
function lookRoot(kind, main) {
  const roots = [], add = (p) => { if (p && isDir(p) && !roots.includes(p)) roots.push(p); }, home = os.homedir();
  add(main); [process.env.OneDriveCommercial, process.env.OneDrive].forEach(add);
  [home, path.join(home, 'DGA Windows')].forEach((h) => { add(h); try { fs.readdirSync(h, { withFileTypes: true }).forEach((d) => { if (d.isDirectory() && /^(OneDrive|DGA)/i.test(d.name)) add(path.join(h, d.name)); }); } catch (_e) { /* ignore */ } });
  for (const r of roots) {
    if (isDir(path.join(r, REL[kind]))) return path.join(r, REL[kind]);
    try { const hit = fs.readdirSync(r, { withFileTypes: true }).filter((d) => d.isDirectory() && !/^[.$]/.test(d.name)).slice(0, 200).map((d) => path.join(r, d.name, REL[kind])).find(isDir); if (hit) return hit; } catch (_e) { /* ignore */ }
  }
  return null;
}
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
const AB = [['street', 'st'], ['road', 'rd'], ['avenue', 'ave'], ['drive', 'dr'], ['place', 'pl'], ['court', 'ct'], ['crescent', 'cres'], ['terrace', 'tce'], ['parade', 'pde'], ['highway', 'hwy'], ['lane', 'ln'], ['close', 'cl']];
const abbr = (s) => AB.reduce((t, [a, b]) => t.replace(new RegExp('\\b' + a + '\\b', 'gi'), b), String(s || ''));
function ratio(pat, text) {
  pat = norm(pat); text = norm(text); const m = pat.length; if (!m || !text.length) return 1;
  let prev = Array.from({ length: m + 1 }, (_x, i) => i), best = prev[m];
  for (let j = 1; j <= text.length; j++) { const cur = [0]; for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i - 1] + (pat[i - 1] === text[j - 1] ? 0 : 1), prev[i] + 1, cur[i - 1] + 1); if (cur[m] < best) best = cur[m]; prev = cur; }
  return best / m;
}
async function listDirs(root) {
  const kids = async (d) => { try { return (await fs.promises.readdir(d, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch (_e) { return []; } };
  const out = await kids(root), first = out.slice();
  for (let i = 0; i < first.length && out.length < 4000; i += 20) (await Promise.all(first.slice(i, i + 20).map(kids))).forEach((k) => out.push(...k));
  return out;
}
async function search(root, builder, address) {
  if (!root || !isDir(root)) return { missing: true, items: [], tier: 0 };
  builder = String(builder || '').trim(); address = String(address || '').trim();
  if (!builder && !address) return { items: [], tier: 0 };
  const rows = (await listDirs(root)).map((d) => { const nm = path.basename(d); return { path: d, name: nm, rb: builder ? ratio(builder, nm) : 1, ra: address ? Math.min(ratio(address, nm), ratio(abbr(address), abbr(nm))) : 1 }; });
  const T = 0.2; let tier = 3, hits = [];
  if (builder && address) { hits = rows.filter((r) => r.rb <= T && r.ra <= T); if (hits.length) tier = 1; }
  if (!hits.length && address) { hits = rows.filter((r) => r.ra <= T); if (hits.length) tier = 2; }
  const score = (r) => (tier === 2 ? r.ra : builder && address ? (r.rb + r.ra) / 2 : address ? r.ra : r.rb);
  if (!hits.length) hits = rows.filter((r) => score(r) <= 0.6);
  hits.sort((a, b) => score(a) - score(b) || a.path.length - b.path.length);
  return { tier, items: hits.slice(0, 8).map((r) => ({ path: r.path, name: r.name, score: Math.round((1 - score(r)) * 100) })) };
}
// ClientQuote PDFs in "1. SALES" (not its subfolders), newest first.
function salesQuotes(folder) {
  let dir = null; try { const s = fs.readdirSync(folder, { withFileTypes: true }).find((d) => d.isDirectory() && /^1\.?\s*sales$/i.test(d.name)); if (s) dir = path.join(folder, s.name); } catch (_e) { /* ignore */ }
  if (!dir) return { files: [], noSales: true };
  const pdfs = fs.readdirSync(dir).filter((f) => /\.pdf$/i.test(f)); let q = pdfs.filter((f) => /client\s*_?quote/i.test(f)); if (!q.length) q = pdfs.filter((f) => /quote/i.test(f));
  const key = (f) => { const n = nameInfo(f); return n.date + String(n.rv + 1).padStart(3, '0'); };
  return { dir, files: q.sort((a, b) => key(b).localeCompare(key(a))).map((f) => ({ name: f, path: path.join(dir, f) })) };
}
module.exports = { findRoot, search, salesQuotes, isDir };
