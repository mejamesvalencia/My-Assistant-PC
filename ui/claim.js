'use strict';
// The warranty claim pack as a PDF: the details first, then the photos. Drawn in a hidden window (src/me.js, sheet).
(async () => {
  const d = await ma.sheetData(), el = (t, s, k) => { const e = document.createElement(t); if (s) e.textContent = s; (k || []).forEach((x) => e.append(x)); return e; }, p = document.querySelector('#p');
  p.append(el('h1', d.n), el('p', 'Warranty claim, ' + new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })), el('table', '', d.rows.map(([a, b]) => el('tr', '', [el('td', a), el('td', b)]))));
  for (const x of d.pics) { const i = el('img'); i.src = x.src; i.alt = x.t; p.append(el('figure', '', [el('figcaption', x.t), i])); }
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); await new Promise((r) => setTimeout(r, 120)); ma.sheetReady();
})();
