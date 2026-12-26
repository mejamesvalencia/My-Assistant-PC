'use strict';
// Work timeline. Loaded after work.js and before app.js. It only reads.
// The chart is SVG with plain attributes, because the page does not allow inline styles.
let TM = { d: null, err: '', busy: false, z: 1, a: null, w: null, q: '', only: false, id: '', n: null, sum: null, why: null, r1: '', r2: '', rs: null, copied: '', run: 0, go: '' };
const ZOOM = [['1 month', 5], ['3 months', 13], ['6 months', 26], ['1 year', 52], ['Range', 0]], MO = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const wk = (w) => TM.d.weeks[w - TM.d.weeks[0].w], mon = (x) => x.name.slice(0, 7), lastW = () => TM.d.weeks[TM.d.weeks.length - 1].w, wName = (x) => x.name.slice(8);
async function loadTime(fresh) {
  if (!G.on || TM.busy) return; TM.busy = true; if (P === 'timeline') drawTime(); const r = await ma.timeline({ fresh }); TM.busy = false; if (!G.on) return;
  if (r.error) TM.err = r.error; else { TM.d = r; TM.err = ''; if (TM.w === null || !wk(TM.w)) TM.w = r.nowW; if (TM.a === null) toEnd(); if (TM.id && !r.rows.some((x) => x.id === TM.id)) { TM.id = ''; TM.why = null; } if (!TM.r1) quick('m0'); cards(); } if (P === 'timeline') drawTime();
}
const toEnd = () => { TM.a = Math.max(TM.d.weeks[0].w, TM.d.nowW + 2 - ZOOM[TM.z][1]); };
// The weeks on the chart: [first, how many].
function win() { if (TM.z < 4) return [TM.a, Math.min(ZOOM[TM.z][1], lastW() - TM.a + 1)]; const [x, y] = range(); return [x, y - x + 1]; }
function range() { const f = (v) => (v[0] === 'm' ? TM.d.weeks.filter((x) => mon(x) === v.slice(2)).map((x) => x.w) : [Number(v.slice(2))]), l = [...f(TM.r1), ...f(TM.r2)]; return [Math.min(...l), Math.max(...l)]; }
function quick(k) {
  const W = TM.d.weeks, n = TM.d.nowW, m = [...new Set(W.filter((x) => x.w <= n).map(mon))]; if (k === 'm0') TM.r1 = TM.r2 = 'm|' + m[m.length - 1]; if (k === 'm1') TM.r1 = TM.r2 = 'm|' + (m[m.length - 2] || m[0]);
  if (k === 'w4') { TM.r1 = 'w|' + Math.max(W[0].w, n - 3); TM.r2 = 'w|' + n; } if (k === 'm3') { TM.r1 = 'm|' + (m[m.length - 3] || m[0]); TM.r2 = 'm|' + m[m.length - 1]; }
}
// Moves the chart so that week w can be seen.
function see(w) { if (TM.z === 4) { const [x, y] = range(); if (w >= x && w <= y) return; TM.z = 1; TM.a = w - 6; } const n = ZOOM[TM.z][1]; if (w < TM.a || w >= TM.a + n) TM.a = w - Math.floor(n / 2); TM.a = Math.max(TM.d.weeks[0].w, Math.min(TM.a, Math.max(TM.d.weeks[0].w, lastW() - n + 1))); }
async function cards() {
  const my = ++TM.run, one = async (k, p) => { const r = await p; if (my === TM.run) TM[k] = r; }; const [x, y] = TM.z === 4 ? range() : [];
  await Promise.all([one('sum', ma.timeSum({ w1: TM.w, w2: TM.w })), TM.id ? one('why', ma.timeWhy({ id: TM.id, n: TM.n })) : 0, TM.z === 4 ? one('rs', ma.timeSum({ w1: x, w2: y })) : 0]); if (my === TM.run && P === 'timeline') drawTime();
}
const live = (r, w) => r.rounds.some((x) => x.segs.some((s) => s.a < w * 5 + 5 && s.b > w * 5)), hits = () => { const q = TM.q.toLowerCase().split(/\s+/).filter(Boolean); return TM.d.rows.filter((r) => { const s = [r.jn, r.aq, r.part, r.address, r.builder].join(' ').toLowerCase(); return q.every((x) => s.includes(x)); }); };
const tip = (r, x) => `${name(r)} ${r.address}, Rev${String(x.rev).padStart(2, '0')}: ${x.gap ? 'a date is missing in the DGA app' : `${x.days} working day${x.days === 1 ? '' : 's'} in drafting${x.open && !x.segs.some((s) => s.k === 's') ? ' so far' : ''}`}${x.halt ? ', archived without sending' : x.hold ? ', On-Hold' : ''}${x.pri ? ', prioritized' : ''}`, name = (r) => (r.jn || r.aq || 'No number') + (r.part ? ' ' + r.part : '');
function bars(r, a, N, big) {
  const pc = (v) => Math.round(Math.max(0, Math.min(100, (v - a * 5) / (N * 5) * 100)) * 100) / 100, vis = (s) => s.b > a * 5 && s.a < (a + N) * 5; let h = TM.d.bands.filter(([x, y]) => vis({ a: x, b: y })).map(([x, y]) => `<rect class="brk" x="${pc(x)}%" width="${pc(y) - pc(x)}%" y="0" height="100%"/>`).join('');
  r.rounds.forEach((x, n) => {
    const c = (k) => (k === 'q' ? 'q' : k === 'l' ? 'late' : k === 'd' ? (x.pri ? 'pri' : 'dr') : (x.late ? 'late' : x.pri ? 'pri' : 'dr') + ' li'), on = r.id === TM.id && n === (TM.why ? TM.why.n : TM.n) ? ' on' : '';
    let g = ''; if (big) { // one block per week, coloured by what matters most in it
      for (let w = Math.max(a, Math.floor(x.a / 5)); w < Math.min(a + N, Math.ceil(x.z / 5)); w++) { const s = x.segs.filter((y) => y.a < w * 5 + 5 && y.b > w * 5), k = ['l', 'd', 's', 'q'].find((y) => s.some((z) => z.k === y)); if (k) g += `<rect class="${c(k)}" x="${pc(w * 5 + 0.3)}%" width="${Math.round((pc(w * 5 + 5) - pc(w * 5 + 0.3)) * 100) / 100}%" y="9" height="20" rx="3"/>`; }
    } else {
      x.segs.filter(vis).forEach((s) => { const w = pc(s.b) - pc(s.a), t = s.k === 'q' ? '?' : s.k === 'l' ? '!' : s.k === 'd' && x.pri ? 'P' : ''; g += `<rect class="${c(s.k)}" x="${pc(s.a)}%" width="${Math.round(w * 100) / 100}%" y="9" height="20" rx="4"/>${t && w > 1.2 && s.a >= a * 5 ? `<text class="in" x="${pc(s.a)}%" dx="4" y="23">${t}</text>` : ''}`; });
      const at = (v, t, l) => (v > a * 5 && v < (a + N) * 5 ? `<text class="${l ? 'in' : 'ic'}" x="${pc(v)}%" dx="${l ? -9 : 3}" y="23">${t}</text>` : ''); x.pause.forEach((v) => { g += at(v, '‖', true); }); g += x.sent ? at(x.z, '➤') : x.open ? at(x.z, '◷') : x.hold ? at(x.z, '⏸') : '';
    }
    if (g) h += `<g class="ba${on}" data-a="tbar" data-v="${esc(r.id)}|${n}"><title>${esc(tip(r, x))}</title>${g}</g>`;
  });
  if (!big) r.due.forEach((v) => { if (v >= a * 5 && v < (a + N) * 5) h += `<text class="du" x="${pc(v)}%" y="8">▼<title>Due date moved</title></text>`; });
  const t = TM.d.today; return h + (t >= a * 5 && t <= (a + N) * 5 ? `<line class="now" x1="${pc(t)}%" x2="${pc(t)}%" y1="0" y2="100%"/>` : '');
}
function weekPick(v, k, t, months) { let h = '', m = ''; [...TM.d.weeks].reverse().forEach((x) => { if (mon(x) !== m) { h += (m ? '</optgroup>' : '') + `<optgroup label="${mon(x).slice(0, 3)} ${mon(x).slice(3)}">`; m = mon(x); if (months) h += `<option value="m|${m}" ${v === 'm|' + m ? 'selected' : ''}>Whole ${m.slice(0, 3)} ${m.slice(3)}</option>`; } h += `<option value="w|${x.w}" ${v === 'w|' + x.w ? 'selected' : ''}>${x.name} · from ${when(x.from + 'T12:00:00')}</option>`; }); return `<label class="wp">${t}<select data-w="${k}" data-k="${k}">${h}</optgroup></select></label>`; }
const jobBt = (x, t) => `<button class="lk" data-a="tjob" data-v="${esc(x.id)}|${x.n}" data-k="tjob|${esc(x.id)}|${x.n}|${t}">${esc(x.jn)}</button>`;
function sumCard(s, big) {
  if (!s) return '<div class="cd"><span class="mut">Reading…</span></div>'; if (s.error) return `<div class="cd warn">${esc(s.error)}</div>`; const st = (v, t, x) => `<div><b>${v}</b>${t}${x ? `<div>${x}</div>` : ''}</div>`, key = `${s.w1}|${s.w2}`, li = (l, f) => (l.length ? `<ul>${l.map((x) => `<li>${f(x)}</li>`).join('')}</ul>` : ' none');
  return `<div class="cd"><h2>${esc(s.title)} · <span class="sp">${esc(s.span)}</span></h2><div class="nums">${st(s.received, 'Received', s.revisions ? `and ${s.revisions} revision${s.revisions === 1 ? '' : 's'}` : '')}${st(s.drafting, 'Being drafted')}${st(s.sales, 'Sent to sales')}${st(s.client, 'Sent to client')}</div>
  ${big ? `<div class="nums">${st(s.avgNew == null ? '–' : s.avgNew, 'Average drafting days, new projects')}${st(s.avgRev == null ? '–' : s.avgRev, 'Average drafting days, revisions')}${st(s.pri.length, 'Prioritized')}${st(s.late.length, 'Over 15 days')}</div>${s.busy ? `<div class="row"><span>Busiest week: <b>${esc(s.busy.name)}</b>, ${s.busy.n} jobs being drafted.</span>${bt('twk', 'See that week', { v: String(s.busy.w) })}</div>` : ''}` : ''}
  <div class="tx"><b>Prioritized:</b>${li(s.pri, (x) => `${jobBt(x, key + 'p')} ${esc(x.address)}<span class="mut"> ahead of ${esc(x.ahead.slice(0, 8).join(', '))}${x.ahead.length > 8 ? ` and ${x.ahead.length - 8} more` : ''}</span>`)}</div><div class="tx"><b>Over 15 working days:</b>${li(s.late, (x) => `${jobBt(x, key + 'l')} ${esc(x.address)}<span class="mut"> ${x.days} working days${x.open ? ' so far' : ''}</span>`)}</div>
  <div class="row">${bt('tcopy', TM.copied === key ? 'Copied' : 'Copy as a short report', { v: key })}<span class="mut grow">Being drafted includes jobs received but not started yet.</span></div></div>`;
}
function whyCard() {
  const y = TM.why; if (!TM.id) return '<div class="cd"><h2>One job</h2><span class="mut">Click a job or its bar to see what happened with it.</span></div>'; if (!y || (!y.error && y.id !== TM.id)) return '<div class="cd"><span class="mut">Reading…</span></div>'; if (y.error) return `<div class="cd warn">${esc(y.error)}</div>`;
  const l = (k, v) => `<div class="st wy"><b class="mut">${k}</b><span>${v}</span></div>`, dy = (n) => `${n} working day${n === 1 ? '' : 's'}`, many = (a, k) => a.slice(0, 12).map((x) => `${jobBt(x, k)} ${esc(x.address)}`).join(', ') + (a.length > 12 ? ` and ${a.length - 12} more` : ''), rn = 'Rev' + String(y.rev).padStart(2, '0'), unk = '<span class="warn">Not recorded in the DGA app</span>';
  return `<div class="cd"><h2>${y.late ? `Why did ${esc(y.jn)} take so long?` : `What happened with ${esc(y.jn)}?`} ${y.urgent ? '<span class="tag urg">Urgent</span>' : ''}</h2><span class="mut">${esc([y.address, y.status, rn + (y.what ? ': ' + y.what : '')].filter(Boolean).join(' · '))}</span>${y.revs.length > 1 ? `<div class="row">${y.revs.map((r) => bt('tbar', r.name + (r.late ? ' !' : ''), { v: y.id + '|' + r.n, on: r.n === y.n })).join('')}</div>` : ''}
  ${l('Received', when(y.from, true) + (y.others == null ? '' : `, with ${y.others} other job${y.others === 1 ? '' : 's'} being drafted`))}
  ${l('Drafting', y.days == null ? unk : `<span class="${y.late ? 'bad' : ''}">${dy(y.days)}</span>${y.sales ? '' : y.sent ? ', sent straight to the client' : y.halt ? ', then archived without sending' : y.hold ? ', then put On-Hold' : ' so far'}${y.paused ? '. The break is not counted' : ''}`)}
  ${l('To sales', y.sales ? when(y.sales, true) + (y.back ? '. Now back in drafting' : '') : y.sent ? '–' : y.gap ? unk : 'Not sent yet')}${l('To client', y.sent ? when(y.sent, true) : y.gap ? unk : 'Not sent yet')}
  ${y.others == null ? '' : l('Went ahead', y.ahead.length ? many(y.ahead, 'a') + ' (prioritized)' : 'No prioritized job went ahead of it') + l('Revisions', y.revisions.length ? `${y.revisions.length} came in and went to sales in that time: ${many(y.revisions, 'r')}` : 'None came in and went to sales in that time')}
  ${y.due.length ? l('Due date', y.due.map((d) => `Moved ${when(d.at)}${d.text ? ': ' + esc(d.text) : ''}${d.by ? ' (' + esc(d.by) + ')' : ''}`).join('<br>')) : ''}
  <div class="row">${bt('topen', 'Open its full history', { v: y.id })}</div></div>`;
}
function drawTime() {
  const d = TM.d, head = `<div class="row"><div class="grow"><h1>Work timeline</h1><span class="mut">Which jobs were worked on in any week, and why a job took long.</span></div>${G.on ? bt('tfresh', TM.busy ? 'Reading…' : 'Refresh', { off: TM.busy }) : ''}</div>`;
  if (!G.on || !d) { paint(`${head}${G.on ? `<div class="cd"><span class="${TM.err ? 'warn' : 'mut'}" role="status">${esc(TM.err || 'Reading the DGA app…')}</span></div>` : join()}`); return; }
  const [a, N] = win(), big = N > 26 || TM.z === 2 || TM.z === 3, W = d.weeks.filter((x) => x.w >= a && x.w < a + N), all = hits(), rows = all.filter((r) => (TM.only ? live(r, TM.w) : TM.q || r.rounds.some((x) => x.segs.some((s) => s.a < (a + N) * 5 && s.b > a * 5)))), ms = [];
  W.forEach((x) => { const l = ms[ms.length - 1]; if (l && l.m === mon(x)) l.k++; else ms.push({ m: mon(x), k: 1, i: x.w - a }); }); const X = (i) => Math.round(i / N * 1e4) / 100;
  const top = `<div class="tr hd"><span class="tn mut">Received first on top</span><div class="tc"><svg class="mo" aria-hidden="true">${ms.map((m) => `<line class="gr" x1="${X(m.i)}%" x2="${X(m.i)}%" y1="0" y2="100%"/>${m.k * 60 / N > 1.6 ? `<text x="${X(m.i)}%" dx="6" y="14">${m.m.slice(0, 3)}${big ? (m.k > 2 && (m === ms[0] || m.m.startsWith('Jan')) ? ' ' + m.m.slice(5) : '') : ' ' + m.m.slice(3)}</text>` : ''}`).join('')}</svg><div class="wks">${W.map((x) => `<button class="wb${x.w === TM.w ? ' on' : ''}" title="${x.name}, from ${when(x.from + 'T12:00:00')}" aria-label="${x.name}" aria-pressed="${x.w === TM.w}" data-a="twk" data-v="${x.w}" data-k="twk|${x.w}">${N > 30 ? wName(x).slice(1) : wName(x)}</button>`).join('')}</div></div></div>`;
  const body = rows.map((r) => `<div class="tr${r.id === TM.id ? ' on' : ''}" data-r="${esc(r.id)}"><button class="tn" aria-pressed="${r.id === TM.id}" title="${esc(`${name(r)} ${r.address}`)}" data-a="tjob" data-v="${esc(r.id)}|" data-k="tjob|${esc(r.id)}">${r.urgent ? '<i class="fl" title="Urgent">⚑</i> ' : ''}<b>${esc(name(r))}</b> ${esc(r.address)}</button><div class="tc"><svg>${bars(r, a, N, big)}</svg></div></div>`).join('');
  const q = TM.z === 4 ? `<div class="row end">${weekPick(TM.r1, 'tr1', 'From', true)}${weekPick(TM.r2, 'tr2', 'To', true)}${[['m0', 'This month'], ['m1', 'Last month'], ['w4', 'Last 4 weeks'], ['m3', 'Last 3 months']].map(([k, t]) => bt('tq', t, { v: k })).join('')}</div>` : '';
  const key = (c, t) => `<span><svg class="ky"><rect class="${c}" width="22" height="11" y="1" rx="3"/></svg>${t}</span>`;
  paint(`${head}${TM.err ? `<span class="warn" role="status">${esc(TM.err)}</span>` : ''}<div class="row end">${ZOOM.map(([t], i) => bt('tz', t, { v: String(i), on: TM.z === i })).join('')}${TM.z < 4 ? bt('tmove', '‹ Earlier', { v: '-1', off: a <= d.weeks[0].w }) + bt('tmove', 'Later ›', { v: '1', off: a + N > lastW() }) + bt('tnow', 'Today') : ''}</div>
  <div class="row end"><label class="fj">Find a job<input data-w="tq" data-k="tqi" value="${esc(TM.q)}" placeholder="JN, AQ# or address"></label>${weekPick('w|' + TM.w, 'tw', 'Go to week')}${bt('tonly', `Only active in ${wk(TM.w).name}`, { on: TM.only })}</div>${q}
  <div class="cd tl${big ? ' big' : ''}"><div class="pl tls">${top}${body || `<p class="mut">${TM.q ? 'No job was found.' : 'No jobs in this time.'}</p>`}</div><div class="ks">${key('dr', 'Drafting')}${key('pri', 'Prioritized (P)')}${key('late', 'Over 15 working days (!)')}${key('dr li', 'With sales (paler)')}${key('brk', 'Break')}<span>➤ sent to client</span><span>◷ still open</span><span>‖ paused for the break</span><span>⏸ On-Hold</span><span>▼ due date moved</span><span>⚑ urgent now</span><span>Line: today</span></div>
  <span class="mut">${rows.length} job${rows.length === 1 ? '' : 's'} shown. ${d.since ? `Sent-to-sales dates in the DGA app start on ${when(d.since + 'T12:00:00', true)}.` : 'The DGA app has no sent-to-sales dates yet.'}${d.gaps ? ` ${d.gaps} time${d.gaps === 1 ? '' : 's'} a sent date is missing there, so that bar is short or marked “?”, and is not used in the averages.` : ''}${d.noDue ? ' Moved due dates could not be read.' : ''}${d.dated ? '' : ' <span class="warn">Some dates could not be read from the DGA app.</span>'}</span></div>
  ${TM.z === 4 ? sumCard(TM.rs, true) : ''}<div class="sts">${sumCard(TM.sum)}${whyCard()}</div>`);
  if (TM.go) { const e = [...app.querySelectorAll('[data-r]')].find((x) => x.dataset.r === TM.go), b = $('.tls'); TM.go = ''; if (e && b) { const y = e.offsetTop - b.offsetTop; if (y < b.scrollTop + 50 || y > b.scrollTop + b.clientHeight - 40) b.scrollTop = Math.max(0, y - b.clientHeight / 2); } }
}
function pickJob(id, n, move) {
  const r = TM.d.rows.find((x) => x.id === id); if (!r) return; if (n === null) { n = r.rounds.length - 1; for (let i = n; i >= 0; i--) if (r.rounds[i].late) { n = i; break; } } TM.id = id; TM.n = n; TM.why = null; const x = r.rounds[n], [a, N] = win(); if (move && (x.z <= a * 5 || x.a >= (a + N) * 5)) see(Math.floor(x.a / 5)); if (move) TM.go = id; drawTime(); cards();
}
Object.assign(W, {
  tfresh: () => loadTime(true), tz: (v) => { const [a, N] = win(), last = Math.min(a + N, lastW() + 1), was = TM.z; TM.z = Number(v); TM.rs = null; if (TM.z < 4) { if (was === 4) toEnd(); else TM.a = Math.max(TM.d.weeks[0].w, last - ZOOM[TM.z][1]); } drawTime(); cards(); },
  tmove: (v) => { const n = ZOOM[TM.z][1], s = Math.max(1, Math.floor(n / 2)); TM.a = Math.max(TM.d.weeks[0].w, Math.min(lastW() - n + 1, TM.a + Number(v) * s)); drawTime(); }, tnow: () => { toEnd(); TM.w = TM.d.nowW; TM.copied = ''; drawTime(); cards(); },
  twk: (v) => { TM.w = Number(v); TM.copied = ''; see(TM.w); drawTime(); cards(); }, tonly: () => { TM.only = !TM.only; drawTime(); }, tq: (v) => { quick(v); TM.rs = null; drawTime(); cards(); },
  tjob: (v) => { const [id, n] = v.split('|'); if (n !== '') { TM.q = ''; TM.only = false; } pickJob(id, n === '' ? null : Number(n), true); }, tbar: (v) => { const [id, n] = v.split('|'); pickJob(id, Number(n), false); }, topen: (v) => { PJ.mode = 'all'; openP(v, 'hist'); },
  tcopy: async (v) => { const [w1, w2] = v.split('|').map(Number), r = await ma.timeCopy({ w1, w2 }); if (r.error) TM.err = r.error; else TM.copied = v; drawTime(); },
});
let finding = null;
document.addEventListener('input', (e) => { if (e.target.dataset.w !== 'tq') return; TM.q = e.target.value; clearTimeout(finding); finding = setTimeout(() => { if (!TM.d) return; const l = TM.q.trim() ? hits() : [], [a, N] = win(); if (l.length && !l.some((r) => r.rounds.some((x) => x.z > a * 5 && x.a < (a + N) * 5))) { const r = l[l.length - 1]; see(Math.floor(r.rounds[r.rounds.length - 1].a / 5)); } if (P === 'timeline') drawTime(); }, 150); });
document.addEventListener('change', (e) => { const k = e.target.dataset.w, v = e.target.value; if (k === 'tw') W.twk(v.slice(2)); if (k === 'tr1' || k === 'tr2') { TM[k.slice(1)] = v; TM.rs = null; TM.copied = ''; drawTime(); cards(); } });
