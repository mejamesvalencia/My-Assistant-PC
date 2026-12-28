'use strict';
const $ = (s) => document.querySelector(s), app = $('#app');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let G = { on: false }, gForm = false, gMsg = '', gPend = null, jobs = { items: [], app: null, jn: false }, N = null, J = null, P = 'home', S = null, sErr = '', SD = {}, TG = { key: '', r: null }, pending = [], msg = '', tone = '', busy = '', run = 0, confirmRm = '';
const LAB = { jn: 'JN', aq: 'AQ#', items: 'Items', sales: 'Salesperson', builder: 'Builder', address: 'Address' };
const usable = (q) => q && !q.scanned && !q.unread;
const cur = () => (J && J.used) || null;
const same = (a, b) => String(a).toLowerCase().replace(/[^a-z0-9]/g, '') === String(b).toLowerCase().replace(/[^a-z0-9]/g, '');
function fill() {
  const q = cur() || {}, m = J.mail || {}, cust = q.customer || [], people = m.to || [];
  const builder = cust.find((c) => !people.some((p) => same(p, c))) || cust[0] || '';
  const f = { jn: q.jn || m.jn || '', aq: q.aq || '', items: q.count || '', sales: q.sales || m.from || '', builder, address: q.address || m.address || '' };
  Object.keys(f).forEach((k) => { if (!J.edited[k]) J.f[k] = String(f[k]); });
  J.queue = q.plan && q.plan.kind !== 'unknown' ? q.plan.kind : '';
  J.notes = [...(m.notes || []), ...(q.notes || [])].map((n) => ({ ...n, on: n.t in (J.off || {}) ? !J.off[n.t] : !S || S.note }));
}
async function start(r) {
  busy = ''; if (!r) { draw(); return; }
  if (r.error) { msg = r.error; tone = 'warn'; draw(); return; }
  if (N) closeJn(); J = { ...r, f: {}, edited: {}, off: {}, used: r.quotes.length === 1 && usable(r.quotes[0]) ? r.quotes[0] : null, dir: null, kind: 'jip', found: null, sales: null, sure: false, urg: {} }; msg = ''; fill(); draw(); find('jip', true); checkDga();
}
async function checkDga(fresh) {
  if (!G.on || !J) return; const me = J, my = (J.dRun = (J.dRun || 0) + 1); J.dga = null; J.act = null; draw();
  const r = await ma.dgaFind({ jn: J.f.jn, aq: J.f.aq, address: J.f.address, fresh }); if (me !== J || my !== J.dRun) return; J.dga = r;
  // One project without a JN and the email has one: show what would change. This only looks.
  const l = r.items || [], jn = mailJn(), roots = [...new Set(l.map((x) => x.root))], one = l.find((x) => x.id === x.root) || l[0];
  if (jobs.jn && jn && !N && !J.auto && roots.length === 1 && l.every((x) => !x.jn) && !jnBusy(roots[0])) { J.auto = true; J.act = { kind: 'jn', id: one.id }; openJn(one, 'mail', jn); return; } draw();
}
async function loadG(fresh) { if (G.on) { gPend = await ma.dgaPending({ fresh }); draw(); } }
const mailJn = () => { const m = /^\D*(\d{4,5})\b/.exec(J.f.jn || ''); return m ? m[1] : ''; };
const ZONE = { new_project: 'New Project (pending)', revision: 'Revision (pending)', others: 'Others (pending)', ongoing: 'Ongoing', on_hold: 'On-Hold', archive: 'Archive' };
const num = (x) => esc([x.jn, x.aq].filter(Boolean).join(' / ') || 'No number') + (x.part ? ' ' + esc(x.part) : '');
function dgaBar() {
  if (G.on) return `<div class="row"><span class="mut grow"><span class="good">●</span> Connected as ${esc(G.name)}. ${jobs.app ? (jobs.app.user === G.uid ? 'DGA app is open: jobs are created straight away.' : jobs.app.user ? 'The DGA app is signed in as someone else: jobs will wait.' : 'Sign in to the DGA app: jobs will wait.') : S && S.test ? 'The DGA app is not open. In Test a job never waits, so Confirm is off.' : 'The DGA app is not open: jobs will wait.'}</span><button class="x" data-a="gout">Disconnect</button></div>`;
  if (!gForm) return `<div class="row"><span class="mut grow">● DGA app not connected${G.error ? '. ' + esc(G.error) : ''}</span>${G.saved ? '<button class="bt" data-a="gretry">Try again</button>' : ''}<button class="bt" data-a="gopen">Connect DGA app</button></div>`;
  return `<form class="cd" id="gf"><h2>Connect DGA app</h2><span class="mut">Use your DGA app login. Your password is not saved.</span><div class="f4"><label class="w">Email<input name="email" type="email" autocomplete="username" required></label><label class="w">Password<input name="password" type="password" autocomplete="current-password" required></label></div><div class="row"><span role="status" class="warn grow">${esc(gMsg)}</span><button type="button" class="bt" data-a="gclose">Cancel</button><button class="bt on">Connect</button></div></form>`;
}
function dgaCard() {
  if (!G.on) return ''; const r = J.dga;
  if (!r) return '<div class="cd"><div class="row"><h2>In the DGA app</h2><span class="mut">Checking…</span></div></div>';
  const l = r.items || [];
  return `<div class="cd"><div class="row"><h2>In the DGA app</h2><span class="grow ${r.error || l.length ? 'warn' : 'good'}">${r.error ? esc(r.error) : l.length ? J.act && J.act.kind === 'jn' ? 'Already in the DGA app, with no JN yet.' : 'Possible match found. Check before you add it.' : 'No match found: looks like a new project.'}</span><button class="bt" data-a="gcheck">Check again</button></div>${l.map((x, i) => `<div class="ln"><span class="grow"><b>${num(x)}</b> ${esc(x.address)}<div class="mut">${esc(ZONE[x.zone] || x.zone)} · same ${esc(x.by)}${x.split ? ' · split into parts' : ''}</div></span>${jobs.jn && !x.jn && !x.merged && l.findIndex((y) => y.root === x.root && !y.jn && !y.merged) === i ? (jnBusy(x.root) ? '<span class="mut">JN sent</span>' : `<button class="bt${isAct('jn', x.id) ? ' on' : ''}" aria-pressed="${isAct('jn', x.id)}" data-a="act" data-v="jn|${x.id}">Add JN and move folder</button>`) : ''}${x.merged ? '' : `<button class="bt${isAct('instructions', x.id) ? ' on' : ''}" data-a="act" data-v="instructions|${x.id}">Add as instructions</button>${x.split ? '' : `<button class="bt${isAct('revision', x.id) ? ' on' : ''}" data-a="act" data-v="revision|${x.id}">New revision</button>`}`}</div>`).join('')}${l.length ? `<div class="row"><span class="mut grow">${J.act && J.act.kind === 'instructions' ? 'Notes and email go to the current Rev, in Instructions and its chat. The quote is not filed: use New revision for a new quote.' : J.act && J.act.kind === 'revision' ? 'Moves the project to Revisions, adds the next Rev and files the quote there.' + revHint() : ''}</span><button class="bt${isAct('new') ? ' on' : ''}" data-a="act" data-v="new|">Separate new project</button></div>` : ''}${J.act && J.act.kind === 'revision' ? `<label>Revision description<input data-f="desc" value="${esc(J.f.desc || '')}"></label>` : ''}${N && N.how === 'mail' ? `<div class="box"><div>${mailJn() ? `This ${J.mail ? 'email' : 'quote'} has JN <b>${esc(mailJn())}</b>. Check it before you confirm.` : 'Type the JN from Basecamp.'}</div><div class="row end">${jnInput()}</div>${J.mail ? `<button class="ck" aria-pressed="${N.save}" data-a="nsave"><i>${N.save ? '✓' : ''}</i>Also save this email and its notes as instructions</button>` : ''}${J.quotes.length ? '<div class="mut">The quote is not filed. Use New revision for a new quote.</div>' : ''}</div>` : ''}</div>`;
}
const revHint = () => { const x = ((J.dga && J.dga.items) || []).find((y) => y.id === J.act.id), p = parts().length > 1 && x ? revPart(x)[0] : null; return !p ? '' : p.name ? ` Uses ${p.name} of this quote.` : ' This quote has P1 and P2: both go to this project.'; };
const isAct = (k, id) => !!J.act && J.act.kind === k && (!id || J.act.id === id);
function jobList() {
  const S = { waiting: 'Waiting for the DGA app', working: 'Creating…', done: 'Done', failed: 'Not done' }, own = jobs.items.filter((x) => !x.check), l = own.filter((x, i) => i < 6 || x.toMove); if (!l.length) return '';
  return `<div class="cd" id="sent"><h2>Sent to the DGA app</h2>${l.map((x) => `<div class="ln"><span class="grow">${x.test ? '<span class="tag tst">TEST</span> ' : ''}<b>${esc(x.label)}</b> <span class="${x.status === 'done' ? (x.warn.length || x.toMove ? 'warn' : 'good') : x.status === 'failed' ? 'bad' : 'warn'}">${x.toMove ? 'JN added, folder not moved' : x.kind !== 'new' && x.status === 'working' ? 'Working…' : S[x.status]}${x.status === 'done' && x.warn.length && !x.toMove ? ', please check' : ''}</span>${x.status === 'working' && lost() ? '<div class="warn">The DGA app closed or signed out during this job. Open it and sign in to see the result.</div>' : ''}${x.status === 'waiting' && x.kind === 'jn' && !appOn() ? '<div class="mut">This runs when you open the DGA app and sign in. The checks are done again just before moving.</div>' : ''}${x.toMove ? '<div class="warn">Folder still to move. It stays here until you move it.</div>' : ''}${x.error ? `<div class="bad">${esc(x.error)}</div>` : ''}${(x.warn || []).map((w) => `<div class="warn">${esc(w)}</div>`).join('')}${(x.log || []).length ? `<details${x === l[0] ? ' open' : ''}><summary class="mut">What was done</summary>${x.log.map((w) => `<div class="mut">${esc(w)}</div>`).join('')}</details>` : ''}</span>${x.toMove && G.on ? `<button class="bt on" data-a="nmove" data-v="${x.id}">Move folder now</button>` : ''}${x.status === 'working' ? '' : `<button class="x" data-a="jx" data-v="${x.id}">${x.status === 'waiting' ? 'Cancel' : x.toMove && confirmRm === x.id ? 'Click again to clear' : 'Clear'}</button>`}</div>`).join('')}</div>`;
}
function dgaList() { if (!G.on || !gPend || !gPend.error) return ''; const l = gPend.items || []; return `<div class="cd"><div class="row"><h2 class="grow">New Project (pending) in the DGA app</h2><span class="tag">${l.length}</span><button class="x" data-a="grefresh">Refresh</button></div>${gPend.error ? `<span class="warn">${esc(gPend.error)}</span>` : l.map((x) => `<div class="ln"><span class="grow"><b>${num(x)}</b> ${x.urgent ? '<span class="tag urg">Urgent</span> ' : ''}${esc(x.address)}</span></div>`).join('') || '<span class="mut">Nothing here.</span>'}</div>`; }
async function find(kind, auto) {
  const my = ++run; J.kind = kind; J.found = null; J.dir = null; J.sales = null; J.idle = !!auto && !!S && !S.find; draw(); if (J.idle) return;
  const r = await ma.find({ kind, builder: J.f.builder, address: J.f.address }); if (my !== run || !J) return;
  if (auto && (!S || S.qip) && kind === 'jip' && !r.missing && r.tier !== 1 && r.tier !== 2) {
    const q = await ma.find({ kind: 'qip', builder: J.f.builder, address: J.f.address }); if (my !== run || !J) return;
    if (!q.missing && (q.tier === 1 || q.tier === 2)) { J.kind = 'qip'; J.found = { ...q, auto: true }; draw(); return; }
  }
  J.found = r; draw();
}
async function choose(p, name) { if (J.dir && J.dir.path === p) { J.dir = null; J.sales = null; draw(); return; } J.dir = { path: p, name }; J.sales = null; J.sure = false; draw(); const my = J; if (!usable(cur())) { const s = await ma.sales({ folder: p }); if (my === J && J.dir && J.dir.path === p) { J.sales = s; draw(); } } }
const QN = { priority: 'Priority', usual: 'Usual', split: 'Split' };
function parts() {
  const q = cur(), p = (q && q.plan) || { parts: [] };
  if (J.queue === 'split' && p.parts.length === 2) return p.parts;
  if (!J.queue) return []; return [{ name: '', queue: J.queue === 'split' ? 'priority' : J.queue, methods: p.parts.flatMap((x) => x.methods), items: p.parts.map((x) => x.items).join(', '), count: Number(J.f.items) || 0 }];
}
const asks = () => J.notes.some((n) => /^Email /.test(n.src) && /\b(asap|urgent)/i.test(n.t)) && !Object.values(J.urg).some(Boolean);
function queueCard() {
  const q = cur(), p = q && q.plan, can = p && p.parts.length === 2;
  const why = !q ? 'Needs a readable quote, or choose it yourself.' : p.kind === 'split' ? 'Supply only and installed-by-DGA items in one quote: split, supply only first.' : p.kind === 'priority' ? 'Supply only: skips the usual queue.' : p.kind === 'usual' ? 'All items installed by DGA.' : `Not clear from the quote (${p.short || 'no “Site Install” on ' + (p.unknown || 'any item')}). Choose it yourself.`;
  return `<div class="cd"><div class="row"><h2>Queue</h2><span class="${J.queue ? 'mut' : 'warn'} grow">${esc(why)}</span>${['priority', 'usual', 'split'].map((k) => `<button class="bt${J.queue === k ? ' on' : ''}" aria-pressed="${J.queue === k}" data-a="queue" data-v="${k}" ${k === 'split' && !can ? 'disabled' : ''}>${QN[k]}</button>`).join('')}</div>
  ${asks() ? '<div class="warn">The email mentions urgent or ASAP. Mark it Urgent if you agree.</div>' : ''}
  ${parts().map((x, i) => `<div class="pt row ${x.queue === 'priority' || J.urg[i] ? 'pri' : ''}"><div class="grow"><span class="tag ${J.urg[i] ? 'urg' : x.queue === 'priority' ? 'pri' : ''}">${x.name ? x.name + ' · ' : ''}${J.urg[i] ? 'Urgent' : QN[x.queue]}</span> <b>${esc(x.methods.join(', '))}</b><div class="mut">${x.count} item${x.count === 1 ? '' : 's'}${x.items ? ': ' + esc(x.items) : ''}</div></div><button class="bt${J.urg[i] ? ' on' : ''}" aria-pressed="${!!J.urg[i]}" data-a="urg" data-v="${i}">Urgent</button></div>`).join('')}
  ${p && p.oz ? `<div class="warn">OZ steel items: ${esc(p.oz)}</div>` : ''}${p && p.unusual ? `<div class="warn">Unusual: brick-in or clad-fit by DGA on ${esc(p.unusual)}</div>` : ''}</div>`;
}
function folderCard() {
  const r = J.found, K = J.kind.toUpperCase(), tj = !!S && S.test && J.kind === 'jip'; let t = J.idle ? 'Automatic search is off in Settings. Press Search.' : 'Searching…', items = [];
  if (r) { items = r.items || []; t = r.error ? r.error : r.missing ? `${tj ? 'Test JIP' : K + ' main'} folder not found on this PC.` : (r.auto ? 'Not in JIP. From QIP (Quotes in Progress), so check it is the approved quote. ' : '') + (!items.length ? `No folder in ${K} looks like this project (Builder + Address).` : r.tier === 1 ? 'Matches the Builder and Address.' : r.tier === 2 ? 'These match the Address only.' : `No close match in ${K}. Best options found:`) + (items.length > 1 ? ' Choose the correct one.' : ''); }
  if (J.dir && !items.some((i) => i.path === J.dir.path)) items = [{ ...J.dir, manual: true }, ...items];
  const s = J.sales;
  return `<div class="cd"><div class="row"><h2>${K} folder</h2>${tj ? '<span class="tag tst">TEST</span>' : ''}<span class="grow ${r && (r.missing || r.auto || r.tier === 3 || !items.length) ? 'warn' : 'mut'}">${esc(t)}</span>${r && r.missing ? `<button class="bt" data-a="root">Choose ${tj ? 'Test JIP' : K + ' main'} folder</button>` : ''}<button class="bt" data-a="again">${J.idle ? 'Search' : 'Search again'}</button><button class="bt" data-a="swap">${J.kind === 'jip' ? 'Find in QIP' : 'Back to JIP'}</button><button class="bt" data-a="manual">Select manually…</button></div>
  ${items.map((i) => { const on = J.dir && J.dir.path === i.path; return `<button class="nt${on ? ' on' : ''}" aria-pressed="${!!on}" title="${esc(i.path)}" data-a="dir" data-v="${esc(i.path)}" data-n="${esc(i.name)}"><b>${i.manual ? 'Manual' : K}</b><span>${esc(i.name)}</span><em>${i.manual ? '' : i.score + '% match'}</em><em>${on ? 'Selected' : items.length === 1 && r.tier < 3 ? 'Suggested' : ''}</em></button>`; }).join('')}
  ${s ? (s.files && s.files.length ? s.files.map((f, i) => `<div class="row"><span class="grow"><b>${esc(f.name)}</b>${s.files.length > 1 && !i ? '<span class="rec">Recommended</span>' : ''}<div class="mut">In 1. SALES</div></span><button class="bt" data-a="viewf" data-v="${esc(f.path)}">Open to check</button><button class="bt${J.used && J.used.src === f.path ? ' on' : ''}" data-a="usef" data-v="${esc(f.path)}">${J.used && J.used.src === f.path ? 'Using this quote' : 'Use this quote'}</button></div>`).join('') : `<div class="warn">${s.error ? esc(s.error) : s.noSales ? 'This folder has no “1. SALES” folder.' : 'No ClientQuote PDF in 1. SALES.'}</div>`) : ''}</div>`;
}
function pend() {
  const pool = [...(((G.on && gPend) || {}).items || []).map((x) => ({ ...x, dga: true, queue: x.priority ? 'priority' : 'usual' })), ...pending];
  const off = !!gPend && gPend.ready === false; // no Priority levels in the DGA database yet: its projects all line up under Usual, urgent first
  const lv = (x) => (x.level === 3 ? 3 : x.urgent ? 2 : 0);
  const lane = (x) => (x.dga && off ? 'usual' : x.urgent || x.queue === 'priority' ? 'priority' : 'usual');
  const col = (k, h) => { const l = pool.filter((x) => lane(x) === k).sort((a, b) => lv(b) - lv(a)); return `<div class="cd"><div class="row"><h2 class="grow">${h}</h2><span class="tag ${k === 'priority' ? 'pri' : ''}">${l.length}</span></div>${l.map((x, i) => `<div class="ln"><b>${i + 1}</b><span class="grow"><b>${esc([x.jn, x.aq].filter(Boolean).join(' / ') || 'No number')}${x.part ? ' ' + esc(x.part) : ''}</b> ${x.test ? '<span class="tag tst">TEST</span> ' : ''}${x.urgent ? `<span class="tag urg">${x.level === 3 ? 'Needed Today' : 'Urgent'}</span> ` : ''}${esc(x.address)}<div class="mut">${x.dga ? 'In the DGA app' : `${esc(x.methods || x.type)}${x.count ? ' · ' + x.count + ' items' : ''} · added ${esc(x.added)} · not in the DGA app`}</div></span>${x.dga ? (jobs.jn && !x.jn ? (jnBusy(x.root) ? '<span class="mut">JN sent</span>' : `<button class="bt" data-a="nadd" data-v="${x.id}">Add JN</button>`) : '') : `<button class="x" data-a="flip" data-v="${x.id}">${x.urgent ? 'Not urgent' : 'Mark urgent'}</button><button class="x" data-a="rm" data-v="${x.id}">${confirmRm === x.id ? 'Click again to remove' : 'Remove'}</button>`}</div>`).join('') || '<span class="mut">Nothing here.</span>'}</div>`; };
  return `<div class="row"><h2 class="grow">Pending new projects</h2>${G.on ? '<button class="x" data-a="grefresh">Refresh</button>' : ''}</div><div class="qs">${col('priority', 'Priority queue (urgent first)')}${col('usual', off ? 'Usual queue (urgent first)' : 'Usual queue')}</div>`;
}
function draw() {
  drawTop(); if (MPAGES[P]) return drawMe(); if (P === 'settings') return drawSettings(); if (P === 'home') return drawHome(); if (P === 'projects') return drawProjects(); if (P === 'tools') return drawTools(); if (P === 'timeline') return drawTime(); if (P === 'records') return drawRec(); if (P === 'insights') return drawIns(); app.dataset.p = P;
  const y = app.scrollTop, act = document.activeElement, fk = act && act.dataset ? act.dataset.f : null, pos = fk ? act.selectionStart : 0;
  const gv = gForm && $('#gf') ? { e: $('#gf').email.value, p: $('#gf').password.value } : null;
  let h = `<h1>Jobs</h1>${dgaBar()}<button class="drop" data-a="browse">${busy || 'Drop an Outlook email (.msg) or a quote PDF here'}<span class="mut">${J ? esc(J.file) + ' · ' : ''}or click to browse</span></button>`;
  const solo = N && N.how !== 'mail'; if (solo) h += jnTyped();
  if (!J && !solo && msg) h += `<div role="status" class="cd ${tone}">${esc(msg)}</div>`;
  if (J && !solo) {
    const isJn = N && J.act && J.act.kind === 'jn';
    const q = cur(), m = J.mail, scan = J.quotes.filter((x) => !usable(x)), key = same(J.f.address, '') ? null : pending.find((x) => same(x.address, J.f.address));
    h += `<div class="cd"><div><h2>${esc(m ? m.subject : J.file)}</h2>${m ? `<span class="mut">${esc(m.from)} · ${esc(m.date)}</span>` : ''}</div>`;
    if (J.quotes.length) h += `<span class="${J.quotes.length > 1 && !q ? 'warn' : 'mut'}">${J.quotes.length > 1 ? J.quotes.length + ' quotes: choose the correct one' : 'Quote in this email'}</span><div class="row">${J.quotes.map((x, i) => `<button class="bt${q === x ? ' on' : ''}" aria-pressed="${q === x}" data-a="useq" data-v="${x.id}" ${usable(x) ? '' : 'disabled'}>${esc(x.fileName)}${J.quotes.length > 1 && !i ? '<span class="rec">Recommended</span>' : ''}</button><button class="x" data-a="viewq" data-v="${x.id}">Open</button>`).join('')}</div>`;
    if (scan.length && !isJn) h += `<div class="warn">${esc(scan.map((x) => x.fileName).join(', '))}: scanned or unreadable. Pick the job folder below to get the original quote.</div>`;
    if (!J.quotes.length && !isJn) h += '<div class="warn">No quote PDF in this email. Pick the job folder below to get it.</div>';
    if (q && q.mismatch) h += `<div class="warn">The quote number on the page (${esc(q.full)}) does not match the file name.</div>`;
    if (key) h += `<div class="warn">This address is already in your pending list.</div>`;
    if (q && m && q.sales && !same(q.sales, m.from)) h += `<div class="mut">The quote says salesperson ${esc(q.sales)}; the email is from ${esc(m.from)}.</div>`;
    h += '</div>' + dgaCard() + (isJn ? jnCards() : queueCard() + folderCard());
    if (!isJn) h += `<div class="cd"><h2>Details</h2><div class="f4">${Object.keys(LAB).map((k) => `<label class="${k === 'builder' || k === 'address' ? 'w' : ''}">${LAB[k]}<input data-f="${k}" value="${esc(J.f[k])}"></label>`).join('')}</div></div>`;
    if (!isJn || N.save) h += `<div class="cd"><div class="row"><h2>Notes affecting the drawing</h2><span class="mut">Click a line to leave it out</span></div>${J.notes.map((n, i) => `<button class="nt${n.on ? '' : ' off'}" aria-pressed="${n.on}" data-a="note" data-v="${i}"><b class="${n.k === 'Deadline' ? 'bad' : n.k === 'Open question' ? 'warn' : ''}">${esc(n.k)}</b><span>${esc(n.t)}</span><em>${esc(n.src)}</em><em>${n.on ? 'Included' : 'Left out'}</em></button>`).join('') || '<span class="mut">None found.</span>'}</div>`;
    const g = isJn ? '' : gate(); if (!isJn) h += lockCard();
    h += isJn ? jnFoot() : `<div class="row"><span role="status" class="grow ${msg ? tone : 'warn'}">${esc(msg || g)}</span><button class="bt" data-a="cancel">Cancel</button>${G.on ? `<button class="bt go${S && S.test ? ' tst' : ''}" data-a="create" ${J.sending || g ? 'disabled' : ''}>${S && S.test ? 'TEST: ' : ''}${J.act && J.act.kind === 'instructions' ? 'Add instructions' : J.act && J.act.kind === 'revision' ? 'Create revision' : 'Confirm and create'}</button>` : '<button class="bt go" data-a="add">Add to pending</button>'}</div>`;
  }
  app.innerHTML = h + jobList() + pend() + dgaList(); app.scrollTop = y; if (gv && $('#gf')) { $('#gf').email.value = gv.e; $('#gf').password.value = gv.p; } if (fk) { const e = $(`[data-f="${fk}"]`); if (e) { e.focus(); e.setSelectionRange(pos, pos); } }
}
const say = (r) => { if (r && r.error) { msg = r.error; tone = 'warn'; draw(); } };
const install = (p) => { const m = {}; p.methods.forEach((x) => { const r = /^(.*) by (DGA|Client)$/.exec(x); if (r) (m[r[1]] = m[r[1]] || []).push(r[2]); }); return Object.keys(m).map((k) => k + ' by ' + (m[k].length > 1 ? 'DGA and Client' : m[k][0])); };
// ---- A JN arrives (Request 02). The DGA app looks first ("check") and changes nothing; only the main button sends "apply".
// N = { root, id, aq, address, jn, how: 'mail' | 'typed' | 'move', save, cid, err, run }
const okJn = (v) => /^\d{4,5}$/.test(v);
const appOn = () => !!jobs.app && jobs.app.user === G.uid;
const lost = () => !jobs.app || !jobs.app.user;
const jnBusy = (root) => jobs.items.some((x) => x.kind === 'jn' && !x.check && x.meta.root === root && (x.status === 'waiting' || x.status === 'working'));
const chk = () => (N && N.cid && jobs.items.find((x) => x.id === N.cid)) || null;
const pv = () => { const c = chk(); return c && c.status === 'done' ? c.preview : null; };
function openJn(x, how, jn) { N = { root: x.root, id: x.id, aq: x.aq, address: x.address, jn, how, save: how === 'mail' && !!(J && J.mail), cid: '', err: '', run: 0 }; msg = ''; checkJn(); }
function closeJn() { if (N) { clearTimeout(N.t); N = null; ma.jobDropChecks().then((r) => { if (!r.error) { jobs = r; draw(); } }); } }
async function checkJn() {
  const me = N, my = ++me.run; clearTimeout(me.t); me.cid = ''; me.err = ''; draw(); if (!okJn(me.jn)) return;
  const r = await ma.jobSend({ job: { kind: 'jn', projectId: me.root, jn: me.jn, mode: 'check' }, label: 'Check JN ' + me.jn, meta: { root: me.root, jn: me.jn } });
  if (me !== N || my !== me.run) { if (r.sent) ma.jobCancel({ id: r.sent }); return; }
  if (r.error) me.err = r.error; else { jobs = r; me.cid = r.sent; } draw();
}
// What the main button may do now, and why not.
function jnPlan() {
  const p = pv(), move = N.how === 'move', no = (hint) => ({ off: true, text: move ? 'Move folder' : 'Add JN and move folder', hint });
  if (jnBusy(N.root)) return no('A JN for this project was already sent. See “Sent to the DGA app”.');
  if (!okJn(N.jn)) return no('Type the JN (4 or 5 digits) to continue.'); if (!p) return no('');
  const C = {}; (p.checks || []).forEach((c) => { C[c.code] = c.state; }); const bad = (k) => C[k] && C[k] !== 'ok';
  if (p.canAdd !== true || bad('jn_used') || bad('jn_different') || bad('jn_format')) return no(bad('jn_used') ? 'Check the JN in Basecamp and correct it here. If it really is right, add it in the DGA app’s Project form.' : bad('jn_different') ? 'This project already has a different JN. Check it in the DGA app.' : 'The JN cannot be added. See the reason above.');
  if (C.in_place !== undefined && !p.canMove) return move ? { ...no('The folder is already in its JN place. There is nothing to move.'), placed: true } : { text: 'Add JN', hint: 'The folder is already in the right place.', noFolder: true };
  if (p.canMove === true) return { move: true, text: move ? 'Move folder' : 'Add JN and move folder', hint: '' };
  const why = bad('no_folder') ? (move ? 'The folder cannot be moved from here. See the reason above.' : 'Only the JN will be added. See the reason above.') : bad('folder_exists') || bad('name_taken') ? (move ? 'Check the folders first, then check again.' : 'Check the folders. You can add the JN now and sort out the folder yourself.')
    : bad('file_open') ? (move ? 'Close the drawing, then check again.' : 'Close the drawing and check again, or add the JN now and move the folder later.') : bad('not_synced') ? (move ? 'Check again in about 3 minutes.' : 'Check again in about 3 minutes, or add the JN now and move the folder later.') : 'The folder cannot move yet. See the reason above.';
  return move ? no(why) : { text: 'Add JN only', hint: why, noFolder: !!bad('no_folder') };
}
function jnInput() { return `<label class="njn">JN<input data-f="njn" inputmode="numeric" maxlength="5" value="${esc(N.jn)}" ${N.how === 'move' ? 'disabled' : ''}></label>`; }
function jnCards() {
  const p = pv(), c = chk(), st = (w, t, k) => `<div class="st"><b class="${k}">${w}</b><span>${esc(t)}</span></div>`; let top = '', ch = '';
  if (p) {
    const pts = p.parts || [], aq = p.aq || N.aq || 'This project', placed = (p.checks || []).some((x) => x.code === 'in_place'), can = p.canMove === true, addable = p.canAdd === true;
    const row = (k, a, b, warn) => `<div class="rw"><b>${k}</b><span class="now">${esc(a)}</span><span aria-hidden="true" class="mut">→</span><span class="aft ${warn ? 'warn' : ''}">${esc(b)}</span></div>`;
    const later = placed ? 'Stays: already in place' : !p.folderNow ? 'Nothing to move' : 'Not moved yet', D = p.drawings || [], sub = (d, n) => (d.in ? d.in + '\\' : '') + n;
    const hasJn = !!p.jnNow, sp = pts.length ? 'Main project, ' + pts.join(', ') + ': ' : '';
    top = `<div class="cd"><div class="row"><h2>What will change</h2><span class="mut">Nothing happens until you confirm</span></div><div class="rw hd"><span></span><span>NOW</span><span></span><span>AFTER</span></div>
    ${row('DGA project', `${aq}${pts.length ? ', ' + pts.join(', ') : ''}: ${hasJn ? 'JN ' + p.jnNow : 'no JN'}`, !addable ? 'Not changed' : hasJn ? 'Not changed' : `${sp}${N.jn} / ${aq}`, !addable)}
    ${row('Folder name', p.folderNow || 'No saved folder', can ? p.folderAfter || '' : later, !can && !placed)}${row('Folder place', p.placeNow || '–', can ? p.placeAfter || '' : later, !can && !placed)}
    ${D.length ? `<div class="rw hd dh"><b>Drawings</b><span>${D.length} to rename</span></div><div class="dws">${D.map((d) => `<div class="rw"><span></span><span class="now">${esc(sub(d, d.from))}</span><span aria-hidden="true" class="mut">→</span><span class="aft ${can ? '' : 'warn'}">${can ? esc(sub(d, d.to)) : 'Not renamed yet'}</span></div>`).join('')}</div>` : row('Drawings', 'None start with the AQ#', 'Nothing to rename')}
    ${(p.notRenamed || []).length ? `<div class="mut">These drawings keep their names: ${esc(p.notRenamed.join(', '))}</div>` : ''}<div class="mut">Stays the same: quote PDFs, PDFs already sent, the email files, the JIP folder, chats and history.</div></div>`;
    const W = { ok: ['OK', 'good'], wait: ['Wait', 'warn'], check: ['Check', 'warn'], stop: ['Stop', 'bad'] };
    ch = (p.checks || []).map((x) => st(...((w) => [w[0], x.text + (x.code === 'not_synced' && x.state !== 'ok' ? ' Files changed in the last 3 minutes also count.' : ''), w[1]])(W[x.state] || W.check))).join('');
    const ex = (p.checks || []).some((x) => x.code === 'folder_exists' && x.state !== 'ok');
    if (ex) ch += `<div class="row">${p.folderNowPath ? `<button class="bt" data-a="nopen" data-v="now">Open the ${esc(p.jnNow || aq)} folder</button>` : ''}${p.folderExistingPath ? `<button class="bt" data-a="nopen" data-v="existing">Open the ${esc(N.jn)} folder</button>` : ''}</div>`;
  } else if (!okJn(N.jn)) ch = st('Waiting', 'Type the JN to check it.', 'warn');
  else if (N.err) ch = st('Stop', N.err, 'bad'); else if (c && c.status === 'failed') ch = st('Stop', c.error || 'The DGA app could not check this.', 'bad');
  else if (c && c.status === 'done') ch = st('Stop', 'The DGA app sent no details. Press Check again.', 'bad');
  else if (c && c.status === 'working' && lost()) ch = st('Waiting', 'The DGA app closed during the check. Open it, sign in, then press Check again.', 'warn');
  else if (c && c.status === 'waiting' && !appOn()) ch = st('Waiting', jobs.app && jobs.app.user ? 'The DGA app is signed in as someone else. Sign in as ' + G.name + ' and the check starts by itself.' : 'Open the DGA app and sign in. The check then starts by itself, and you can see what will change.', 'warn');
  else ch = st('Checking', 'The DGA app is looking at the project and its folder…', 'mut');
  return `${top}<div class="cd" role="status"><h2>Checked first</h2>${ch}</div>${lockCard()}`;
}
function jnFoot() { const p = jnPlan(), g = p.off ? '' : gate(); return `<div class="row"><span role="status" class="grow ${msg ? tone : 'warn'}">${esc(msg || g || p.hint)}</span><button class="bt" data-a="${N.how === 'mail' ? 'cancel' : 'nclose'}">Cancel</button><button class="bt" data-a="ncheck" ${okJn(N.jn) ? '' : 'disabled'}>Check again</button><button class="bt go${S && S.test ? ' tst' : ''}" data-a="ngo" ${p.off || g || N.sending ? 'disabled' : ''}>${S && S.test ? 'TEST: ' : ''}${p.text}</button></div>`; }
function jnTyped() {
  const mv = N.how === 'move';
  return `<div class="cd"><div><h2>${mv ? 'Move the folder for JN ' + esc(N.jn) : 'Add JN to ' + esc(N.aq || N.address)}</h2><span class="mut">${esc(N.address)}</span></div><div class="box"><div>${mv ? `<b>${esc(N.jn)}</b> is already added. Only the folder and drawings change.` : 'Type the JN from Basecamp.'}</div><div class="row">${jnInput()}</div></div></div>${jnCards()}${jnFoot()}`;
}
// The part of the quote that belongs to the chosen DGA project: P2 takes P2's own marks. A whole project takes both parts together.
function revPart(x) {
  const ps = parts(), k = (s) => String(s || '').replace(/\s/g, '').toUpperCase(), i = ps.findIndex((p) => p.name && x && k(p.name) === k(x.part));
  if (ps.length < 2) return ps.map((p) => ({ ...p, urgent: !!J.urg[0] })); if (i >= 0) return [{ ...ps[i], urgent: !!J.urg[i] }];
  return [{ name: '', queue: ps.every((p) => p.queue === 'priority') ? 'priority' : 'usual', methods: ps.flatMap((p) => p.methods), items: ps.map((p) => p.items).join(', '), count: ps.reduce((s, p) => s + p.count, 0), urgent: ps.some((_p, n) => J.urg[n]) }];
}
const noteText = (n, ps) => [J.mail ? `${J.mail.subject}\nFrom ${J.mail.from}, ${J.mail.date}\n` : '', ps.length > 1 ? ps.map((p) => `${p.name}: ${p.methods.join(', ')} (${p.items})`).join('\n') + '\n' : '', ...n.map((x) => `- ${x.k}: ${x.t} [${x.src}]`)].filter(Boolean).join('\n');
let V = { state: 'idle', version: '' };
function drawUp() {
  const b = (a, t, on) => `<button class="bt${on ? ' on' : ''}" data-u="${a}">${t}</button>`, v = `<span>Version <b>${esc(V.version)}</b></span>`, n = esc(V.next || '');
  $('#up').innerHTML = V.state === 'checking' ? v + '<span>Checking…</span>' : V.state === 'available' ? `${v}<span class="warn">Version ${n} is ready to download.</span>${b('download', 'Update now', 1)}`
    : V.state === 'downloading' ? `${v}<span>Downloading ${n}: ${V.pct || 0}%</span>` : V.state === 'ready' ? `${v}<span class="good">Version ${n} is downloaded.</span>${b('install', 'Restart and install', 1)}`
      : `${v}${V.state === 'latest' ? '<span class="good">You have the newest version.</span>' : V.state === 'error' ? `<span class="warn">${esc(V.text)}</span>` : ''}${b('check', 'Check for updates')}`;
  if (P === 'settings') drawSettings();
}
$('#up').addEventListener('click', async (e) => { const b = e.target.closest('[data-u]'); if (b) { const r = await ma.update({ act: b.dataset.u }); if (r && r.state) { V = r; drawUp(); } } });
ma.onUpdate((s) => { V = s; drawUp(); });
async function pollJobs() { await loadS(); const was = JSON.stringify(jobs), r = await ma.jobs(); if (r.error) return; const fin = r.items.some((x) => !x.check && x.status === 'done' && (jobs.items.find((y) => y.id === x.id) || {}).status !== 'done'); jobs = r; if (JSON.stringify(jobs) !== was) { draw(); if (fin) { loadG(true); HM.d = null; PJ.list = null; if (P === 'home') loadHome(true); if (P === 'projects') { loadList(true); loadHist(); } } }
  if (N && N.how === 'move' && !N.told && pv() && jnPlan().placed) { N.told = true; const m = await ma.jobMoved({ root: N.root, jn: N.jn }); if (!m.error) { jobs = m; draw(); } } }
setInterval(pollJobs, 1500);
// ---- Settings page and the Test safety lock. The lock itself is enforced in main.js; this only shows it.
async function loadS() { const r = await ma.settings(); if (!r.error) useS(r); }
function useS(r) {
  const was = S, ch = JSON.stringify(was) !== JSON.stringify(r); S = r; if (!ch) return; if (was) TG = { key: '', r: null };
  if (was && (was.test !== r.test || (r.test && was.folders.testJip.path !== r.folders.testJip.path)) && J) find('jip', true);
  if (was && N && (was.test !== r.test || was.clash !== r.clash || (r.test && JSON.stringify(was.lock) !== JSON.stringify(r.lock)))) checkJn();
  draw();
}
function guardJob() {
  if (N) { const p = pv(); return p ? { kind: 'jn', projectId: N.root, jn: N.jn, cid: N.cid } : null; } if (!J) return null; const k = J.act ? J.act.kind : 'new';
  return { kind: k, projectId: J.act ? J.act.id || null : null, jip: k === 'new' && J.dir && J.kind === 'jip' ? J.dir.path : '' };
}
function jobGuard() {
  const j = guardJob(); if (!j) return { state: 'wait', text: 'Waiting for the DGA app to check this project’s folder.' }; const key = JSON.stringify(j);
  if (TG.key !== key) { const me = (TG = { key, r: null }); ma.guard(j).then((r) => { if (me !== TG) return; me.r = r.error ? { state: 'stop', text: r.error } : r; draw(); }); } return TG.r || { state: 'wait', text: 'Checking this project’s folder…' };
}
const CLASH = 'The DGA app is on Test, but My Assistant is not. Turn Test off in the DGA app, or on here in Settings.';
function gate() { if (!S || !G.on) return ''; if (!S.test) return S.clash ? CLASH : ''; if (!S.lock.ok) return 'Confirm is off. See the safety lock.'; const j = jobGuard(); return j.state === 'ok' ? '' : j.text; }
const lines = (l) => l.map((c) => `<div class="st"><b class="${c.state === 'ok' ? 'good' : c.state === 'stop' ? 'bad' : 'warn'}">${c.state === 'ok' ? 'OK' : c.state === 'stop' ? 'Stop' : 'Wait'}</b><span>${esc(c.text)}</span></div>`).join('');
function lockCard() { if (!S || !S.test || !G.on) return ''; const j = jobGuard(), ok = S.lock.ok && j.state === 'ok'; return `<div class="cd" role="status"><h2>Safety lock: <span class="${ok ? 'good' : 'bad'}">${ok ? 'OK to test' : 'Confirm is off'}</span></h2>${lines([...S.lock.checks, j])}<div class="warn">Files stay in the test folders. The project, JN, chat messages and drafter notifications in the DGA app are still real.</div></div>`; }
function drawTop() {
  const t = $('#test'), on = !!S && ME.mode === 'work' && (S.test || S.clash); navMode(); t.hidden = !on; const h = !on ? '' : S.clash ? `<b>CHECK</b>${esc(CLASH)}` : `<b>TEST</b>${S.lock.ok ? 'Files go to the test folders. The DGA app is on Test too.' : 'Confirm is off until every safety check is OK.'}`; if (t.innerHTML !== h) t.innerHTML = h;
  document.querySelectorAll('[data-p]').forEach((b) => { const c = b.dataset.p === P; b.classList.toggle('on', c); if (c) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
function drawSettings() {
  app.dataset.p = P; if (!S) { app.innerHTML = '<h1>Settings</h1>'; return; }
  const y = app.scrollTop, act = document.activeElement, fk = act && act.dataset ? act.dataset.s || act.dataset.fo || act.dataset.id || act.dataset.k : null, pos = act && act.dataset && act.dataset.fo ? act.selectionStart : 0;
  const sw = (k, n, t) => `<button class="sw" role="switch" aria-checked="${S[k]}" data-s="${k}"><span><b>${n}</b><div class="mut">${t}</div></span><i aria-hidden="true"></i></button>`;
  const b = (k, a, t, off) => `<button class="bt" data-a="fold" data-id="${k}|${a}" data-v="${k}|${a}" ${off ? 'disabled' : ''}>${t}</button>`;
  const fo = (k, n) => { const f = S.folders[k], W = { ok: ['Found', 'good'], missing: ['Not found', 'bad'], none: [S.same && k.length < 8 ? 'Not found' : 'Not set', 'warn'] }[f.state]; return `<div class="fo"><b>${n}</b><input aria-label="${n} folder" data-fo="${k}" placeholder="Not set" value="${esc(k in SD ? SD[k] : f.path)}" ${S.same ? 'readonly' : ''}><b class="${W[1]}">${W[0]}</b><div class="row">${S.same ? '' : b(k, 'browse', 'Browse') + b(k, 'paste', 'Paste')}${b(k, 'open', 'Open', f.state !== 'ok')}${S.same ? '' : b(k, 'clear', 'Clear', !f.path)}</div></div>`; };
  const gone = ['project', 'jip', 'qip'].filter((k) => S.folders[k].state !== 'ok').map((k) => ({ project: 'DGA Project', jip: 'JIP', qip: 'QIP' }[k]));
  const up = V.state === 'checking' ? 'Checking…' : V.state === 'available' ? `Version ${V.next} is ready to download. Press Update now at the bottom left.` : V.state === 'downloading' ? `Downloading ${V.next}: ${V.pct || 0}%` : V.state === 'ready' ? `Version ${V.next} is downloaded. Press Restart and install at the bottom left.` : V.state === 'error' ? V.text : V.state === 'latest' ? 'You have the newest version.' : V.checked ? 'Last checked ' + new Date(V.checked).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not checked yet since the app was opened.';
  const work = ME.mode === 'work', W1 = (h) => (work ? h : '');
  app.innerHTML = `<h1>Settings</h1>${sErr ? `<div class="cd warn" role="alert">${esc(sErr)}</div>` : ''}
  ${work ? '' : meSettings()}${W1(`  <div class="cd"><div class="row"><h2>Official folders</h2><span class="mut">Saved on this PC only</span></div>${sw('same', 'Same as the DGA app', S.same ? 'Reads the folders set in the DGA app on this PC, and follows any change there.' : 'You set the folders here, for searching. The DGA app keeps its own, and still decides where projects are created.')}
  ${fo('project', 'DGA Project')}${fo('jip', 'JIP')}${fo('qip', 'QIP')}${gone.length ? `<div class="bad">Not found on this PC: ${gone.join(', ')}. Check that OneDrive is running, then check the folder in ${S.same ? 'the DGA app’s settings' : 'the boxes above'}.</div>` : ''}</div>
  <div class="cd"><h2>Test folders</h2>${sw('test', 'Use test folders', 'This does not switch the DGA app. Turn on Test Folders in the DGA app’s settings too.')}${fo('testProject', 'Test Project')}${fo('testJip', 'Test JIP')}
  <div class="mut">There is no test QIP folder. My Assistant only reads the official QIP folder, it never changes it.</div>${S.test ? `<div class="inbox"><b>Safety lock: <span class="${S.lock.ok ? 'good' : 'bad'}">${S.lock.ok ? 'OK to test' : 'Confirm is off'}</span></b>${lines(S.lock.checks)}<div class="st"><b class="mut">Each</b><span>For every job, its folder must be inside the test folder. This is checked on the Jobs page.</span></div></div>` : ''}
  <div class="warn">Test covers files only. The project, JN, chat messages and drafter notifications in the DGA app are still real.</div></div>
  ${calcSettings()}`)}
  <div class="sts"><div class="stk">${W1(`<div class="cd"><h2>Jobs</h2>${sw('find', 'Search for the job folder by itself', 'Starts when you drop an email or a quote')}${sw('qip', 'Search QIP when nothing is in JIP', 'Off: you press Find in QIP yourself')}${sw('note', 'Start with all email notes included', 'Click a note to change it')}</div>`)}
  <div class="cd"><h2>Startup</h2>${sw('win', 'Start with Windows', 'Opens when you sign in to this PC')}${sw('tray', 'Keep running when I close the window', 'Stays beside the clock, so notifications still come')}</div>
  <div class="cd"><h2>Appearance</h2><div class="row">${[['dark', 'Dark'], ['light', 'Light'], ['system', 'Same as Windows']].map(([k, t]) => `<button class="bt${S.look === k ? ' on' : ''}" aria-pressed="${S.look === k}" data-a="look" data-id="look-${k}" data-v="${k}">${t}</button>`).join('')}</div></div></div>
  <div class="stk"><div class="cd"><h2>Notifications</h2>${W1(`${sw('done', 'Job finished', 'The DGA app has created or moved everything')}${sw('chk', 'Job needs checking', 'Something stopped, or a folder is still to move')}${sw('wait', 'Jobs waiting for the DGA app', 'The DGA app is closed or signed out')}${sw('rec', 'Records waiting for your OK', 'New lines for the drafting records sheet')}`)}${sw('snd', 'Play a sound', 'With every notification')}<div class="row"><button class="bt" data-a="sample" data-id="sample">Show a sample</button></div></div>
  ${W1(`<div class="cd"><h2>Insights</h2>${sw('ask', 'Small Ask window', 'Opens with Ctrl + Alt + A from any program, and stays on top')}${S.askTaken ? '<span class="warn">Another program already uses Ctrl + Alt + A, so it cannot open the window.</span>' : ''}<span class="mut">If you share your whole screen in a meeting, others can see this window too.</span></div>`)}
  <div class="cd"><h2>Updates</h2><div class="row"><span class="grow">Version ${esc(V.version)}<div class="mut" role="status">${esc(up)}</div></span><button class="bt" data-a="upd" data-id="upd" ${['checking', 'available', 'downloading', 'ready'].includes(V.state) ? 'disabled' : ''}>Check now</button></div>${sw('auto', 'Check for updates by itself', 'It only tells you. Nothing downloads until you press Update now')}</div></div></div>`;
  app.scrollTop = y; if (fk) { const e = app.querySelector(`[data-s="${fk}"],[data-fo="${fk}"],[data-id="${fk}"],[data-k="${fk}"]`); if (e) { e.focus(); if (e.dataset.fo) e.setSelectionRange(pos, pos); } }
}
async function change(p) { const r = await p; if (r.error) { sErr = r.error; app.scrollTop = 0; drawSettings(); return; } sErr = ''; SD = {}; S = { ...S }; useS(r); drawSettings(); }
function go(p) { if (P === p) return; if (P === 'vault') vaultLeft(); P = p; sErr = ''; CE = ''; SD = {}; app.scrollTop = 0; draw(); loadS(); pageOpened(p); meOpened(p); drawBub(); }
$('nav').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) go(b.dataset.p); });
app.addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (b) change(ma.setting({ key: b.dataset.s, value: !S[b.dataset.s] })); });
app.addEventListener('change', (e) => { const k = e.target.dataset.fo; if (k && k in SD && !S.same) change(ma.folder({ key: k, act: 'type', value: SD[k] })); });
const A = {
  fold: (v) => { const [key, act] = v.split('|'); delete SD[key]; change(ma.folder({ key, act })); }, look: (v) => change(ma.setting({ key: 'look', value: v })), sample: async () => { const r = await ma.sample(); sErr = r.error || ''; if (sErr) drawSettings(); }, upd: async () => { const r = await ma.update({ act: 'check' }); if (r && r.state) { V = r; drawUp(); } },
  act: (v) => { const [kind, id] = v.split('|'); const was = isAct(kind, id); if (N) closeJn(); msg = ''; J.act = was ? null : { kind, id }; if (kind === 'jn' && J.act) return openJn(J.dga.items.find((x) => x.id === id), 'mail', mailJn()); if (kind === 'revision' && !J.f.desc) { const s = (J.mail ? J.mail.subject : '') + ' ' + (cur() ? cur().fileName : ''), m = /\bvar(?:iation)?\s*#?\s*(\d+)/i.exec(s); J.f.desc = m ? 'Variation ' + m[1] : cur() && cur().rv ? 'Revised quote ' + cur().rv : ''; } draw(); },
  nsave: () => { N.save = !N.save; draw(); }, ncheck: () => { msg = ''; checkJn(); }, nclose: () => { msg = ''; closeJn(); draw(); },
  nopen: async (v) => say(await ma.openFolder({ id: N.cid, which: v })),
  nadd: (v) => { const x = gPend.items.find((y) => y.id === v); if (N) closeJn(); if (J && J.act && J.act.kind === 'jn') J.act = null; openJn(x, 'typed', ''); app.scrollTop = 0; const e = $('[data-f=njn]'); if (e) e.focus(); },
  nmove: (v) => { const x = jobs.items.find((y) => y.id === v); if (N) closeJn(); if (J && J.act && J.act.kind === 'jn') J.act = null; openJn(x.meta, 'move', x.meta.jn); app.scrollTop = 0; },
  ngo: async () => {
    const me = N, plan = jnPlan(), p = pv(); if (plan.off || gate() || me.sending || !p) return; const mail = me.how === 'mail' && me.save && J.mail, n = mail ? J.notes.filter((x) => x.on) : [], scan = mail ? J.quotes.find((x) => x.scanned) : null;
    const job = { kind: 'jn', projectId: me.root, jn: me.jn, mode: 'apply', move: !!plan.move, expectFolder: p.folderNowPath || null, notes: n.length ? noteText(n, []).slice(0, 20000) : '' };
    me.sending = true; draw(); const r = await ma.jobSend({ job, mailId: mail ? J.mid : null, scanId: scan ? scan.id : null, label: `JN ${me.jn}: ${[me.aq, me.address].filter(Boolean).join(', ')}`, meta: { root: me.root, id: me.id, jn: me.jn, aq: me.aq, address: me.address, noFolder: !!plan.noFolder } });
    if (r.error) { me.sending = false; if (me === N) { msg = r.error; tone = 'warn'; draw(); } return; } jobs = r; if (me !== N) return draw(); if (me.how === 'mail') { J = null; run++; } msg = ''; closeJn(); draw(); app.scrollTop = 0;
  },
  jx: async (v) => { const x = jobs.items.find((y) => y.id === v); if (x && x.toMove && confirmRm !== v) { confirmRm = v; draw(); return; } confirmRm = ''; jobs = await ma.jobCancel({ id: v }); draw(); },
  create: async () => {
    const stop = (t) => { msg = t; tone = 'warn'; draw(); }, me = J, q = cur(), kind = J.act ? J.act.kind : 'new', g = gate(), l = (J.dga && J.dga.items) || [];
    if (g) return stop(g); if (J.quotes.length > 1 && !q) return stop('Choose the correct quote first.'); if (!J.dga) return stop('Still checking the DGA app. Try again in a moment.'); if (J.dga.error) return stop('Could not check the DGA app. Press Check again first.');
    if (l.length && !J.act) return stop('This job may already be in the DGA app. Choose what to do with it first.');
    if (kind !== 'instructions' && !J.queue) return stop('Choose the queue first: Priority or Usual.'); if (kind === 'new' && !J.f.address && !J.f.aq && !J.f.jn) return stop('Fill in an address, AQ# or JN first.');
    if (kind === 'revision' && !q) return stop('A new revision needs a readable quote. Use Add as instructions, or get the quote from the job folder.');
    if (kind === 'new' && (!J.dir || !q) && !J.sure) { J.sure = true; return stop(`${!q ? 'No readable quote.' : ''}${!q && !J.dir ? ' ' : ''}${!J.dir ? 'No job folder selected.' : ''} Press again to create it anyway.`); }
    const ps = kind === 'instructions' ? [] : kind === 'revision' ? revPart(l.find((y) => y.id === J.act.id)).map((p) => ({ ...p, name: '' })) : parts().map((p, i) => ({ ...p, urgent: !!J.urg[i] })), n = J.notes.filter((x) => x.on);
    if (kind === 'instructions' && !n.length && !J.mid) return stop('There is no email or note to add.');
    const text = noteText(n, ps);
    const x = l.find((y) => J.act && y.id === J.act.id), scan = J.quotes.find((y) => y.scanned && y !== q);
    const job = { kind, projectId: x ? x.id : null, allowDuplicate: kind === 'new' && l.length > 0, jn: J.f.jn.trim(), aq: J.f.aq.trim(), builder: J.f.builder, address: J.f.address, sales: J.f.sales, items: Number(J.f.items) || null, description: J.f.desc || '', jip: J.dir && J.kind === 'jip' ? J.dir.path : '', notes: n.length ? text : '', parts: ps.map((p) => ({ name: p.name, priority: p.queue === 'priority', urgent: p.urgent, items: p.count || null, install: install(p) })) };
    const label = (kind === 'new' ? 'New: ' : kind === 'revision' ? 'Revision: ' : 'Instructions: ') + (x ? [x.jn, x.aq, x.part].filter(Boolean).join(' / ') : [J.f.jn, J.f.aq].filter(Boolean).join(' / ')) + ' ' + J.f.address;
    J.sending = true; draw(); const r = await ma.jobSend({ job, quoteId: q ? q.id : null, mailId: J.mid || null, scanId: scan ? scan.id : null, label }); if (me !== J) return; J.sending = false;
    if (r.error) return stop(r.error); jobs = r; J = null; run++; msg = ''; draw(); app.scrollTop = 0;
  },
  gopen: () => { gForm = true; gMsg = ''; draw(); $('#gf').email.focus(); }, gclose: () => { gForm = false; draw(); }, gout: async () => { if (N) { closeJn(); if (J) J.act = null; } G = await ma.dgaSignOut(); gPend = null; connected(); draw(); }, gretry: async () => { G = await ma.dgaStatus(); connected(); draw(); loadG(); checkDga(); }, gcheck: () => checkDga(true), grefresh: () => loadG(true),
  browse: async () => { const r = await ma.browse(); if (r) start(r); },
  queue: (v) => { if (J.queue !== v) J.urg = {}; J.queue = v; draw(); }, urg: (v) => { J.urg[v] = !J.urg[v]; draw(); }, flip: async (v) => { const l = await ma.flipUrgent({ id: v }); if (l.error) return say(l); pending = l; draw(); }, swap: () => find(J.kind === 'jip' ? 'qip' : 'jip'), again: () => find(J.kind),
  root: async () => { if (await ma.setRoot({ kind: J.kind })) find(J.kind); }, manual: async () => { const r = await ma.pickFolder({ kind: J.kind }); if (r && r.path) { J.dir = null; choose(r.path, r.name); } else say(r); },
  dir: (v, b) => choose(v, b.dataset.n), viewf: async (v) => say(await ma.view({ file: v })), viewq: async (v) => say(await ma.view({ id: v })),
  useq: (v) => { J.urg = {}; J.used = J.quotes.find((x) => x.id === v); J.sales = null; const a = J.f.address + J.f.builder; fill(); if (a !== J.f.address + J.f.builder) find('jip', true); else draw(); checkDga(); },
  usef: async (v) => { const me = J; msg = 'Reading the quote…'; tone = 'mut'; draw(); const q = await ma.readSales({ file: v }); if (me !== J) return; if (q.error || !usable(q)) { msg = q.error || 'This quote is also scanned or unreadable.'; tone = 'warn'; draw(); return; } q.src = v; J.used = q; msg = ''; fill(); draw(); checkDga(); },
  note: (v) => { const n = J.notes[v]; n.on = !n.on; J.off[n.t] = !n.on; draw(); }, cancel: () => { if (N) closeJn(); J = null; msg = ''; run++; draw(); },
  add: async () => {
    const stop = (t) => { msg = t; tone = 'warn'; draw(); };
    if (J.quotes.length > 1 && !cur()) return stop('Choose the correct quote first.'); if (!J.queue) return stop('Choose the queue first: Priority or Usual.');
    if (!J.f.address && !J.f.aq && !J.f.jn) return stop('Fill in an address, AQ# or JN first.');
    if (!J.dir && !J.sure) { J.sure = true; return stop('No job folder selected. Select one, or press again to add it without a folder.'); }
    const t = Date.now(), added = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
    const rows = parts().map((p, i) => ({ id: t + '-' + i, queue: p.queue, urgent: !!J.urg[i], part: p.name, jn: J.f.jn, aq: J.f.aq, address: J.f.address, builder: J.f.builder, sales: J.f.sales, methods: p.methods.join(', '), items: p.items, count: p.count, ...(S && S.test ? { test: true } : {}), quote: cur() ? cur().fileName : '', email: J.mail ? J.file : '', folder: J.dir ? J.dir.path : '', notes: J.notes.filter((n) => n.on).map(({ k, t: x, src }) => ({ k, t: x, src })), added }));
    const l = await ma.addPending({ rows }); if (l.error) return say(l); pending = l; J = null; run++; msg = rows.length > 1 ? 'Added as 2 parts: ' + rows.map((r) => `${r.part} ${r.urgent ? 'Urgent' : QN[r.queue]}`).join(', ') + '.' : rows[0].urgent ? 'Added as Urgent, at the top of the Priority queue.' : `Added to the ${QN[rows[0].queue]} queue.`; tone = 'good'; draw(); app.scrollTop = 0;
  },
  rm: async (v) => { if (confirmRm !== v) { confirmRm = v; draw(); return; } confirmRm = ''; const l = await ma.removePending({ id: v }); if (l.error) return say(l); pending = l; draw(); },
};
Object.assign(A, W);
app.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v, b); });
app.addEventListener('submit', async (e) => { e.preventDefault(); const f = e.target, email = f.email.value, password = f.password.value; gMsg = 'Connecting…'; draw(); const r = await ma.dgaSignIn({ email, password }); if (r.on) { G = r; gForm = false; connected(); draw(); loadG(); checkDga(); } else { gMsg = r.error; draw(); } });
app.addEventListener('input', (e) => { if (e.target.dataset.fo) { SD[e.target.dataset.fo] = e.target.value; return; } const k = e.target.dataset.f; if (k === 'njn' && N) { N.jn = e.target.value.replace(/\D/g, ''); N.cid = ''; N.err = ''; N.run++; msg = ''; clearTimeout(N.t); draw(); if (okJn(N.jn)) N.t = setTimeout(() => N && checkJn(), 700); return; } if (k && J) { J.f[k] = e.target.value; J.edited[k] = true; } });
['dragover', 'drop'].forEach((t) => window.addEventListener(t, (e) => { e.preventDefault(); const d = $('.drop'); if (d) d.classList.toggle('over', t === 'dragover'); }));
window.addEventListener('dragleave', () => { const d = $('.drop'); if (d) d.classList.remove('over'); });
window.addEventListener('drop', async (e) => { const f = e.dataTransfer.files[0]; if (!f) return; if (ME.mode !== 'work') { if (P === 'money' && MN.tab === 'check' && !ME.locked) stmtDrop(f); return; } if (P === 'tools') { const z = e.target.closest && e.target.closest('[data-drop]'); toolsDrop([...e.dataTransfer.files].slice(0, 2), z ? z.dataset.drop : ''); return; } go('jobs'); busy = 'Reading…'; draw(); const file = ma.pathOf(f); start(await ma.open(file ? { file } : { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })); });
(async () => { await meStart(); loadChat(); const l = await ma.pending(); if (Array.isArray(l)) pending = l; await loadS(); draw(); V = await ma.update({}); drawUp(); await ma.jobDropChecks(); await pollJobs(); G = await ma.dgaStatus(); draw(); connected(); loadG(); pollJobs(); })();
