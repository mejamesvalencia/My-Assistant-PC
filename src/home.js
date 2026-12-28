// Work Home, project search and the state of one project. Only works out what is shown; it reads nothing itself.
const K = require('./calc'), D = require('./dga');
const DR = { james: 'James', louie: 'Louie', jonel: 'Jonel', maan: 'Maan', jayvee: 'Jayvee' };
const ZONE = { new_project: 'New Project (pending)', revision: 'Revision (pending)', others: 'Others (pending)', ongoing: 'Ongoing', on_hold: 'On-Hold', archive: 'Archive' };
const STAGE = { initial: 'Drafting', james_review: 'Drafting Review', sales_review: 'Sales’ Review', client_review: 'Client’s Review', finalization: 'Finalization' };
const oz = (p) => p.active_channel === 'oz', ch = (p, k) => (oz(p) ? p['oz_' + k] : p[k]);
const either = (p, k) => (p.is_oz && !p.is_dga ? p['oz_' + k] || p[k] : p[k] || p['oz_' + k]);
const days = (n) => (n ? `${n} working day${n === 1 ? '' : 's'}` : 'less than a working day');
function family(list, id) { const p = list.find((x) => x.id === id); if (!p) return []; const r = p.partial_root || p.id; return list.filter((x) => x.id === r || x.partial_root === r); }
const kids = (fam, p) => fam.some((x) => x.id !== p.id && !x.partial_merged_at && x.partial_root && (x.partial_parent || x.partial_root) === p.id);
const copies = (revs, list) => { const by = new Map(list.map((p) => [p.id, p])), root = new Set(revs.filter((r) => { const p = by.get(r.project_id); return p && !p.partial_root; }).map((r) => r.project_id + '|' + r.rev_no)); return revs.filter((r) => { const p = by.get(r.project_id); return p && !(p.partial_root && !r.origin && root.has(p.partial_root + '|' + r.rev_no)); }); };
// The revision being worked on now, and how long it has been in drafting or with sales.
function round(p, revs, now, breaks) {
  const own = revs.filter((r) => r.project_id === p.id).sort((a, b) => a.rev_no - b.rev_no), up = p.partial_root ? revs.filter((r) => r.project_id === p.partial_root).sort((a, b) => a.rev_no - b.rev_no) : [];
  const open = own.filter((r) => !r.sent_at).pop() || up.filter((r) => !r.sent_at).pop() || null, last = open || own[own.length - 1] || up[up.length - 1] || null, work = ['new_project', 'revision', 'others'].includes(p.zone) || (p.zone === 'ongoing' && ['initial', 'james_review', '', null, undefined].includes(p.stage));
  const first = either(p, 'received_at') || p.created_at; let from = !last || last.rev_no === 0 ? first : last.received_at, sales = last ? last.sales_at || (last.rev_no === 0 ? either(p, 'date_sent_to_sales') : null) : either(p, 'date_sent_to_sales'), sent = last ? last.sent_at : either(p, 'date_sent_to_client');
  if (!open && sent && work && Date.parse(p.zone_changed_at) > Date.parse(sent)) { from = p.zone_changed_at; sales = null; sent = null; } // back in work, but no revision was added yet
  const state = p.zone === 'archive' ? 'archive' : p.zone === 'on_hold' ? 'hold' : ['new_project', 'revision', 'others'].includes(p.zone) ? 'pending' : p.stage === 'sales_review' ? 'sales' : p.stage === 'client_review' ? 'client' : p.stage === 'finalization' ? 'final' : 'draft';
  const stopped = !!(last && last.stopped && sent); // archived without sending (Cancelled, Waiting, On-Hold)
  return { rev: last ? last.rev_no : 0, from, sales, sent: stopped ? null : sent, stopped, state, drafting: from && !sales && !sent ? K.workdays(from, now, breaks) : null, took: from && sales ? K.workdays(from, sales, breaks) : null, withSales: sales && !sent ? K.workdays(sales, now, breaks) : null };
}
const line = (r) => (r.state === 'sales' ? `with sales${r.withSales == null ? '' : ' for ' + days(r.withSales)}` : r.state === 'pending' ? `waiting to be started${r.drafting == null ? '' : ', received ' + days(r.drafting) + ' ago'}` : r.state === 'final' ? 'in finalization' : r.state === 'client' ? 'with the client' : `drafting${r.drafting == null ? '' : ' for ' + days(r.drafting)}`);
const face = (p) => ({ id: p.id, root: p.partial_root || p.id, jn: p.jn || '', aq: p.aq_jn || '', part: p.partial_name || '', address: p.address || p.builder_address || p.title || '', builder: p.builder || '' });
const status = (p) => (p.partial_merged_at ? 'Merged part' : p.zone === 'ongoing' ? STAGE[p.stage] || 'Ongoing' : p.zone === 'archive' && p.archive_reason ? `Archive, ${p.archive_reason}` : ZONE[p.zone] || p.zone || '');
// The projects that carry the work: a split project counts by its parts.
const leaves = (list) => list.filter((p) => !p.partial_merged_at && !(p.partial_root ? kids(family(list, p.id), p) : list.some((x) => x.partial_root === p.id && !x.partial_merged_at)));
// Received and sent between two dates. Home and the Timeline both use this, so they always agree.
function counts(list, R, A, B) {
  const by = new Map(list.map((p) => [p.id, p])), inW = (t) => { const d = Date.parse(t); return d >= +A && d < +B; }, rootOf = (id) => { const p = by.get(id); return p.partial_root || p.id; }, main = list.filter((p) => !p.partial_root);
  const ev = (k, pk) => new Set([...R.filter((r) => inW(r[k]) && !(r.stopped && k === 'sent_at')).map((r) => rootOf(r.project_id)), ...main.filter((p) => inW(either(p, pk))).map((p) => p.id)]).size;
  return { received: main.filter((p) => inW(either(p, 'received_at') || p.created_at)).length, revisions: R.filter((r) => r.rev_no > 0 && inW(r.received_at)).length, sales: ev('sales_at', 'date_sent_to_sales'), client: ev('sent_at', 'date_sent_to_client') };
}
function home(list, revs, breaks, now = new Date()) {
  const R = copies(revs, list), by = new Map(list.map((p) => [p.id, p])), rows = [], leaf = leaves(list);
  let drafting = new Set(); const jn = new Map();
  for (const p of leaf) {
    if (p.zone === 'archive' || p.zone === 'on_hold') continue; const r = round(p, R, now, breaks), f = face(p), appr = !!ch(p, 'client_approved'), hit = [];
    if (r.state === 'draft') drafting.add(f.root);
    if (ch(p, 'is_urgent') && (r.state !== 'client' || appr)) hit.push(['urgent', `${p.level === 3 ? 'Needed Today' : 'Urgent'}, ${r.state === 'client' ? 'approved by the client' : line(r)}`]);
    if (r.drafting > 15 && ['draft', 'pending'].includes(r.state)) hit.push(['over', r.state === 'draft' ? `Drafting for ${days(r.drafting)}` : `Received ${days(r.drafting)} ago, not started`]);
    if (hit.length) rows.push({ ...f, hit, top: p.level === 3 && hit[0][0] === 'urgent' ? 1 : 0, n: r.drafting || r.withSales || 0 });
    const top = by.get(f.root) || p; if (!p.jn && !top.jn && p.zone !== 'others' && p.project_type !== 'other' && !jn.has(f.root)) { const d = K.workdays(either(top, 'received_at') || top.created_at, now, breaks); jn.set(f.root, { ...face(top), hit: [['jn', `Received ${days(d)} ago`]], n: d }); }
  }
  for (const [root, x] of jn) { const same = rows.filter((y) => y.root === root); if (same.length) same[0].hit.push(['jn', 'No JN yet']); else rows.push(x); }
  const W = K.week(now);
  return { rows: rows.sort((a, b) => ['urgent', 'over', 'jn'].indexOf(a.hit[0][0]) - ['urgent', 'over', 'jn'].indexOf(b.hit[0][0]) || (b.top || 0) - (a.top || 0) || b.n - a.n), week: { name: W.name, ...counts(list, R, W.from, W.to), drafting: drafting.size } };
}
const fold = (s) => String(s || '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9/]+/g, ' ').trim();
function search(list, q) {
  const w = fold(q).split(' ').filter(Boolean), row = (p) => ({ ...face(p), status: status(p) }), t = (p) => Date.parse(either(p, 'received_at') || p.created_at) || 0;
  const hit = list.filter((p) => { const s = ' ' + fold([p.jn, p.aq_jn, p.address, p.builder_address, p.builder, p.title, p.partial_name].join(' ')); return w.every((x) => s.includes(/^\d{1,3}$/.test(x) ? ' ' + x : x)); });
  return { total: hit.length, items: hit.sort((a, b) => (a.zone === 'archive') - (b.zone === 'archive') || t(b) - t(a)).slice(0, 60).map(row) };
}
function one(list, revs, id, breaks, now = new Date()) {
  const fam = family(list, id), p = fam.find((x) => x.id === id); if (!p) throw new Error('This project was not found in the DGA app.'); const R = copies(revs, list), split = kids(fam, p), r = round(p, R, now, breaks);
  return { ...face(p), status: status(p) + (split ? ', split into parts' : ''), drafter: DR[ch(p, 'assigned_drafter')] || ch(p, 'assigned_drafter') || '', sales: p.salesperson || '', due: p.due_date || '', pages: ch(p, 'page_count') || null, items: ch(p, 'item_count') || null, urgent: !!ch(p, 'is_urgent'), level: p.level || 0, received: either(p, 'received_at') || p.created_at, round: split ? null : r, line: split || ['archive', 'hold'].includes(r.state) ? '' : line(r), parts: fam.filter((x) => x.id !== p.id && !x.partial_merged_at).map((x) => ({ id: x.id, name: x.partial_name || 'Main project' })) };
}
// One list from the revision dates, the moves and the recorded changes, newest first. "main" = the lines that explain a delay.
function history(list, revs, id, { moves, changes }) {
  const fam = family(list, id), p = fam.find((x) => x.id === id), ids = p && p.partial_root ? [id, p.partial_root] : fam.map((x) => x.id), tag = (i) => { const x = fam.find((y) => y.id === i); return x && x.partial_name ? ` (${x.partial_name})` : ''; }, out = [], add = (at, text, by, main) => { if (at) out.push({ at, text, by: by || '', main: !!main }); };
  copies(revs, list).filter((r) => ids.includes(r.project_id)).forEach((r) => { const n = `Rev${String(r.rev_no).padStart(2, '0')}${tag(r.project_id)}`, x = fam.find((y) => y.id === r.project_id), z = r.rev_no === 0;
    add(z ? either(x, 'received_at') || r.received_at : r.received_at, z ? `Project received${tag(r.project_id)}` : `${n} received${r.description ? ': ' + r.description : ''}`, '', true); add(r.sales_at || (z ? either(x, 'date_sent_to_sales') : ''), `${n} sent to sales`, r.drafter, true); add(r.stopped ? null : r.sent_at, `${n} sent to the client`, r.drafter, true); });
  if (!out.length && p) add(either(p, 'received_at') || p.created_at, 'Project received', '', true);
  moves.filter((m) => ids.includes(m.project_id)).forEach((m) => add(m.transferred_at, `Moved from ${m.from_label || '?'} to ${m.to_label || '?'}${tag(m.project_id)}${m.note ? ': ' + m.note : ''}`, m.transferred_by, true));
  changes.filter((c) => ids.includes(c.project_id)).forEach((c) => add(c.changed_at, String(c.action || '').replace(/^./, (a) => a.toUpperCase()) + tag(c.project_id) + (c.details ? ': ' + c.details : ''), c.changed_by_name, /due date|urgent|priority|\bJN\b|receive date|date sent|client approved|created the project|approval/i.test(c.action || '')));
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
module.exports = { DR, copies, leaves, counts, face, status, round, home, search, one, history, family, dig: D.dig };
