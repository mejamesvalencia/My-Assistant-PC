'use strict';
// The small Ask window. Same answers as the Insights page, only shorter.
const $ = (s) => document.querySelector(s), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let a = null, last = '', run = 0, copied = false, msg = '';
function show() {
  if (!a) { $('#out').innerHTML = '<span class="mut" role="status">Reading the DGA app…</span>'; return; } if (a.error) { $('#out').innerHTML = `<span class="warn" role="status">${esc(a.error)}</span>`; return; }
  const fa = (k, v) => `<div class="fa"><span class="mut">${esc(k)}</span><span>${esc(v)}</span></div>`, more = a.rows.length - 8;
  $('#out').innerHTML = `<div class="abig" role="status">${esc(a.big)}</div>${a.picks.length ? `<div class="row">${a.picks.map((p, i) => `<button class="bt" data-p="${i}">${esc(p.t)}</button>`).join('')}</div>` : ''}${a.parts.map((p) => fa(`${p.n} day${p.n === 1 ? '' : 's'}`, p.t + (p.x ? ': ' + p.x : ''))).join('')}${a.facts.map(([k, v]) => fa(k, v)).join('')}${a.bars.slice(0, 6).map((b) => fa(b.n, b.t)).join('')}${a.rows.slice(0, 8).map((r) => fa(r.no, [r.ad, r.t].filter(Boolean).join(': '))).join('')}${more > 0 ? `<span class="mut">And ${more} more in Insights.</span>` : ''}${a.note ? fa('Your note', a.note) : ''}<span class="mut">${esc(a.how)}</span>${a.warn ? `<span class="warn">${esc(a.warn)}</span>` : ''}${msg ? `<span class="warn">${esc(msg)}</span>` : ''}<div class="row end">${a.found ? `<button class="bt" data-c>${copied ? 'Copied' : 'Copy'}</button>` : ''}<button class="bt" data-o>Open in Insights</button></div>`;
}
async function ask(q, spec) { last = q; a = null; copied = false; msg = ''; const my = ++run; show(); const r = await window.ma.insAsk({ q, spec }); if (my !== run) return; a = r; show(); document.documentElement.scrollTop = 0; }
$('#f').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#q').value.trim(); if (q) ask(q); $('#q').select(); });
$('#out').addEventListener('click', async (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) { const p = a.picks[Number(b.dataset.p)]; ask(p.q || last, p.s); } if ('c' in b.dataset) { const r = await window.ma.copy({ text: a.text }); if (r.error) msg = r.error; else copied = true; show(); } if ('o' in b.dataset) window.ma.askOpen({ q: last }); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.ma.askClose(); });
window.ma.onShown(() => { $('#q').focus(); $('#q').select(); });
