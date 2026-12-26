'use strict';
const box = document.querySelector('#w'), ex = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), ING = { sleep: 'Going to sleep', shutdown: 'Shutting down', restart: 'Restarting', lock: 'Locking' };
let was = '';
function put(v) {
  if (!v || (!v.act && !v.title)) return; const t = v.stopped ? v.title : v.phase === 'busy' ? 'Waiting for My Assistant to finish' : v.phase === 'check' ? 'Checking for work that is not saved…' : `${ING[v.act]} in ${v.left} second${v.left === 1 ? '' : 's'}`, k = (v.stopped ? 's' : v.phase) + v.act;
  if (k !== was) { was = k; box.innerHTML = `<h1></h1><p>${v.stopped ? 'Your unsaved work is still open. Save it, then try again.' : `Asked from ${ex(v.from)}. ${v.phase === 'busy' ? `${ex(v.name)} starts after that.` : 'Save your work, or cancel.'}`}</p><div class="row"><span class="grow"></span>${v.stopped ? '<button class="bt" data-b="pcAgain">Try again</button><button class="bt go" data-b="pcClose">Close</button>' : `${v.phase === 'warn' ? `<button class="bt" data-b="pcNow">${ex(v.name)} now</button>` : ''}<button class="bt go" data-b="pcStop">Cancel</button>`}</div>`; } box.querySelector('h1').textContent = t;
}
box.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b) ma[b.dataset.b](); }); ma.onWarn(put); ma.warnGet().then(put);
