'use strict';
// The printed page: made a little smaller until everything fits on one A4 page (794 x 1123 at 96 dots).
(async () => {
  const d = await ma.sheetData(), el = document.querySelector('#p'); el.innerHTML = paperHtml(d, { hide: d.hide }); await document.fonts.load('700 54px "Playfair Display SC"'); await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  const W = 734, H = 1060; let lo = 0.4, hi = 1.12; const fit = (z) => { el.style.zoom = z; el.style.width = W / z + 'px'; return el.getBoundingClientRect().height <= H; };
  for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (fit(m)) lo = m; else hi = m; } fit(lo); document.body.style.padding = '30px 30px 0'; document.body.style.width = W + 'px'; document.body.style.height = '1085px'; document.body.style.overflow = 'hidden'; await new Promise((r) => setTimeout(r, 120)); ma.sheetReady();
})();
