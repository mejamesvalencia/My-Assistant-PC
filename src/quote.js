// Reads a DGA quote PDF. Reading only. Item rules: "Site Install: YES / NOT Included" = by DGA / supply only (by Client);
// the item comments give Brick-In / Clad-fit / Post-Fit.
const path = require('path');
const { pathToFileURL } = require('url');
let lib = null;
async function pdfjs() {
  if (!lib) {
    if (typeof process.getBuiltinModule !== 'function') process.getBuiltinModule = (n) => require(String(n).replace(/^node:/, ''));
    const dir = path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
    lib = await import(pathToFileURL(path.join(dir, 'pdf.mjs')).href);
    lib.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(dir, 'pdf.worker.mjs')).href;
  }
  return lib;
}
async function readRows(buf, password) {
  const doc = await (await pdfjs()).getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0, ...(password ? { password } : {}) }).promise;
  const rows = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, 80); i++) {
      const tc = await (await doc.getPage(i)).getTextContent(), page = [];
      for (const it of tc.items) {
        if (!it.str || !it.str.trim()) continue;
        const x = it.transform[4], y = it.transform[5];
        let r = page.find((q) => Math.abs(q.y - y) < 2.5);
        if (!r) page.push(r = { y, items: [], page: i });
        r.items.push({ x, s: it.str, w: it.width || 0 });
      }
      page.sort((a, b) => b.y - a.y).forEach((r) => {
        r.items.sort((a, b) => a.x - b.x);
        const cells = []; let cur = null, end = -1e9;
        r.items.forEach((t) => {
          const gap = t.x - end;
          if (!cur || gap > 12) cells.push(cur = { x: t.x, s: t.s });
          else cur.s += (gap > 1.5 && !/\s$/.test(cur.s) && !/^\s/.test(t.s) ? ' ' : '') + t.s;
          end = t.x + t.w;
        });
        r.cells = cells.map((c) => ({ x: c.x, s: c.s.replace(/^QRLabel\d+\s*/, '').replace(/\s+/g, ' ').trim() })).filter((c) => c.s);
        r.text = r.cells.map((c) => c.s).join(' ');
        rows.push(r);
      });
    }
  } finally { try { await doc.destroy(); } catch (_e) { /* ignore */ } }
  return rows;
}
const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/,+/g, ',').replace(/^(\d+[a-z]?),\s*/i, '$1 ').replace(/^[\s,]+|[\s,]+$/g, '');
function after(rows, re) {
  for (const r of rows) {
    const i = r.cells.findIndex((c) => re.test(c.s)); if (i < 0) continue;
    return r.cells[i].s.replace(re, '').trim() || (r.cells[i + 1] ? r.cells[i + 1].s : '');
  }
  return '';
}
// What an item says, field by field, for comparing two quotes. Works with both quote layouts (comments on the left, or under the item).
const FIELD = [['Size', /^Alum\. Size:/i], ['Frame', /^Frame Type:/i], ['Finish', /^Finish:/i], ['Glass', /^Glass\/Fills:/i], ['Site rating', /^Site Rating:/i], ['Comments', /^Comments:/i], ['', /^(Site Install|Frame Options):/i]];
function details(rows) {
  const v = {}, opt = {}, add = (k, s) => { s = String(s || '').trim(); if (s) (v[k] = v[k] || []).push(s); }; let k = '', left = false, inOpt = false, sec = '', loose = [];
  for (const r of rows) {
    if (/^Report Name:|\$\s?\d/.test(r.text)) continue;
    for (const c of r.cells.filter((x) => x.x < 300)) { if (/^Comments:/i.test(c.s) && c.x < 70) { left = true; add('Comments', c.s.replace(/^Comments:/i, '')); } else if (left && c.x < 60) add('Comments', c.s); }
    const R = r.cells.filter((x) => x.x >= 310); if (!R.length) continue; const s = R.map((c) => c.s).join(' ').trim(), f = R[0].x < 332 && FIELD.find(([, re]) => re.test(s));
    if (f && !(inOpt && f[0] !== 'Comments')) { k = f[0]; inOpt = /^Frame Options:/i.test(s); const t = s.replace(f[1], ''); if (k === 'Glass' && !t.trim()) loose.forEach((x) => add(k, x)); loose = []; if (k) add(k, t); continue; }
    if (!inOpt) { if (k === 'Site rating' || (k === 'Size' && v.Size)) loose.push(s); else if (k) add(k, s); continue; } // these two are one line: more text belongs to the next label
    const m = /^([A-Z][\w /&.-]{2,34}):\s*(.*)$/.exec(s); if (!m) { if (R[0].x < 324) sec = s; continue; } if (!m[2]) { sec = m[1]; continue; } if (/weight|auto reduce/i.test(m[1])) continue; const n = /^outer frame$/i.test(sec) || !sec ? m[1] : `${m[1]} (${sec.toLowerCase()})`; (opt[n] = opt[n] || []).push(m[2]);
  }
  const z = /(\d{2,5})(?:\.0+)?\s*\(H\)\s*x\s*(\d{2,5})(?:\.0+)?\s*\(W\)/i.exec((v.Size || []).join(' ')), out = {}; Object.keys(v).forEach((n) => { out[n] = v[n].join(n === 'Comments' || n === 'Glass' ? '; ' : ' '); }); if (z) out.Size = `${z[1]} H x ${z[2]} W`;
  return { f: out, opt: Object.fromEntries(Object.entries(opt).map(([n, a]) => [n, a.join('; ')])) };
}
// Lead times printed in the quote's terms. Post-fit is not stated there.
function leads(rows) {
  const i = rows.findIndex((r) => /^LEAD TIME/i.test(r.text)), out = {}; if (i < 0) return out;
  for (const r of rows.slice(i, i + 9)) { const t = r.text, w = /(\d{1,2})\s*(?:(?:-|–|to)\s*(\d{1,2}))?\s*(?:weeks|wks)/i.exec(t); if (!w) continue; const p = [Number(w[1]), Number(w[2] || w[1])];
    if (/^COMMERCIAL\b/i.test(t)) out.brick = p; else if (/^FINELINE\b/i.test(t)) out.fineline = p;
    else if (/^OTIIMA\b/i.test(t)) { const s = /sea freight\s*(\d{1,2})/i.exec(t); if (s) out.otiima = [p[0] + Number(s[1]), p[1] + Number(s[1])]; } }
  return out;
}
const isOz = (s) => /\bOZ\s+(Steel\s+)?Frame\b|welded\s+steel/i.test(s) || /\bsteel\b(?!\s*-?\s*look)(?!\s+by\s+others)/i.test(s);
const FIT = [['Brick-In', /BRICK\s*-?\s*IN\b/i], ['Clad-fit', /CLAD\s*-?\s*FIT/i], ['Post-Fit', /POST\s*-?\s*FIT/i]];
function nameInfo(name) {
  const m = /(?:^|[_\s-])(AQ|QN)\s*-?\s*(\d{2,})/i.exec(name), r = /(?:^|[_\s-])RV?\s?(\d{1,2})(?!\d)/i.exec(name), d = /^(\d{8})/.exec(name);
  return { aq: m ? m[1].toUpperCase() + m[2] : '', rv: r ? Number(r[1]) : -1, date: d ? d[1] : '' };
}
async function readQuote(buf, fileName) {
  const n = nameInfo(fileName), out = { fileName, aq: n.aq, rv: n.rv >= 0 ? 'RV' + n.rv : '', scanned: false, items: [], customer: [], address: '', sales: '', jn: '', header: [], notes: [] };
  const rows = await readRows(buf);
  if (rows.map((r) => r.text).join('').replace(/\s/g, '').length < 40) { out.scanned = true; return out; }
  const p1 = rows.filter((r) => r.page === 1);
  out.full = after(p1, /^Quote No\.?:/i);
  const num = /(\d{2,})/.exec(out.full);
  if (!out.aq && num) out.aq = 'AQ' + num[1];
  out.mismatch = !!(num && n.aq && Number(num[1]) !== Number(n.aq.replace(/\D/g, '')));
  const jn = after(p1, /^Job Number:?/i); out.jn = /^\s*(JN)?\s*\d{4,}\s*$/i.test(jn) ? jn.replace(/\D/g, '') : '';
  out.sales = clean(after(p1, /^Sales Person:?/i).replace(/\bM\s*:.*$/i, ''));
  if (/:$|^(Tel|Contact)/i.test(out.sales)) out.sales = '';
  const left = (r) => r.cells.filter((c) => c.x < 300).map((c) => c.s).join(' ').trim();
  const iC = p1.findIndex((r) => /Customer Details:/i.test(r.text)), iD = p1.findIndex((r) => /^Delivery Address:/i.test(left(r)));
  for (let i = iC + 1; iC >= 0 && i < p1.length && (iD < 0 || i < iD); i++) { const t = left(p1[i]); if (t && !/^(Tel|Fax|Contact|Delivery)|^QRLabel/i.test(t)) out.customer.push(clean(t)); }
  const ad = [];
  for (let i = iD; iD >= 0 && i < p1.length && ad.length < 4; i++) { const t = left(p1[i]).replace(/^Delivery Address:\s*/i, ''); if (/^(Tel|Fax|Contact|Quote Title|Comments)\s*:/i.test(t)) break; if (t) ad.push(t); }
  out.address = clean(ad.join(', ').replace(/\bWA\b\s*\d{0,4}/g, ''));
  ['FINISH', 'GLAZING', 'FRAMING'].forEach((k) => { const v = after(p1, new RegExp('^(?:Comments:\\s*)?' + k + ':\\s*', 'i')); if (v) { out.header.push([k, v]); if (/\bTBC\b|to be confirmed/i.test(v)) out.notes.push({ k: 'Open question', t: `${k[0] + k.slice(1).toLowerCase()} not confirmed: ${v}`, src: 'Quote page 1' }); } });
  out.lead = leads(rows);
  const total = after(rows, /^Total Items:?/i); out.totalItems = /^\d+/.test(total) ? Number(/^\d+/.exec(total)[0]) : null;
  let cur = null; const groups = [];
  for (const r of rows) {
    if (/^Total Items:|^Quote Terms:/i.test(r.text)) break;
    const m = /^Item:\s*(\d+)\s+(.*?)(?:\s+Qty:\s*(\d+))?$/i.exec(r.text);
    if (m) { groups.push(cur = { no: Number(m[1]), name: m[2].trim(), qty: Number(m[3] || 1), page: r.page, rows: [] }); continue; }
    if (cur) cur.rows.push(r);
  }
  for (const g of groups) {
    const si = g.rows.findIndex((r) => /Site Install:/i.test(r.text));
    const near = si < 0 ? [] : [g.rows[si], g.rows[si - 1], g.rows[si + 1]].filter(Boolean).map((r) => r.text);
    const inc = near.map((t) => /\b(YES|NOT)\s+Included/i.exec(t)).find(Boolean);
    const text = g.rows.map((r) => r.text).join('\n'), frame = after(g.rows, /^Frame Type:?/i);
    const fit = FIT.filter(([, re]) => re.test(text)).map(([f]) => f);
    const code = /^([A-Z]{1,3}\d{1,3}[a-z]?)\b/i.exec(g.name);
    out.items.push({ no: g.no, code: code ? code[1].toUpperCase() : 'Item ' + g.no, name: g.name, qty: g.qty, page: g.page, by: inc ? (/yes/i.test(inc[1]) ? 'DGA' : 'Client') : '', fit: fit.length === 1 ? fit[0] : '', frame, ...details(g.rows), oz: isOz(frame) || /welded\s+steel\s+frame/i.test(text) });
    g.rows.forEach((r) => r.cells.forEach((c) => { if (/\bTBC\b|TO BE CONFIRMED|NOT SHOWN|REDUCED TO|OBSCURE|REEDED/i.test(c.s) && c.s.length < 160) out.notes.push({ k: /TBC|CONFIRMED/i.test(c.s) ? 'Open question' : 'Quote', t: `${code ? code[1] : 'Item ' + g.no}: ${c.s}`, src: `Quote page ${r.page}, item ${g.no}` }); }));
  }
  // an item with no fit wording takes the quote's fit only when the whole quote has one
  const hf = FIT.filter(([, re]) => out.header.some(([k, v]) => k === 'FRAMING' && re.test(v))).map(([f]) => f);
  if (hf.length === 1) out.items.forEach((i) => { if (!i.fit) i.fit = hf[0]; });
  return out;
}
module.exports = { readQuote, nameInfo, readRows };
