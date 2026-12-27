// Which email goes where, and why. Fixed rules, no AI; it reads nothing itself.
const HOUR = 3600000, DAY = 24 * HOUR;
const FIELD = { smart: 'Looks like', from: 'From', to: 'To or Cc', subject: 'Subject', text: 'Anywhere', file: 'Attachment name', files: 'Has an attachment', unread: 'Unread', vip: 'Sender is VIP' };
const SMART = { reply: 'Needs your reply', wait: 'Waiting on others', bill: 'A bill', receipt: 'A receipt', draft: 'A draft' }, YES = ['files', 'unread', 'vip'];
const OPS = { has: 'contains', not: 'does not contain', is: 'is exactly', starts: 'starts with' };
const c = (f, v, op = 'has') => ({ f, op, v });
const START = () => [
  { id: 'reply', name: 'Needs reply', any: false, conds: [c('smart', 'reply', 'is')], folders: [], tell: 'no' },
  { id: 'wait', name: 'Waiting on others', any: false, conds: [c('smart', 'wait', 'is')], folders: [], tell: 'no' },
  { id: 'bills', name: 'Bills and receipts', any: true, conds: [c('smart', 'bill', 'is'), c('smart', 'receipt', 'is')], tell: 'no', folders: [
    { id: 'cards', name: 'Credit cards', any: false, conds: [c('smart', 'bill', 'is'), c('text', 'credit card, visa, mastercard, creditcard, cards')] },
    { id: 'util', name: 'Utilities', any: false, conds: [c('smart', 'bill', 'is'), c('text', 'meralco, electric, sfelapco, pelco, water, maynilad, prime water, internet, pldt, globe, smart, converge, sky')] },
    { id: 'rcpt', name: 'Receipts', any: false, conds: [c('smart', 'receipt', 'is')] }] },
  { id: 'drafts', name: 'Drafts', any: false, conds: [c('smart', 'draft', 'is')], folders: [], tell: 'no' }];
const key = (m) => (m.draft ? `d|${m.draft}|${m.id}` : m.id);
// "Re: Order 5521 shipped" and "Order 5530 shipped" count as the same kind of email.
const like = (s) => String(s).toLowerCase().replace(/^\s*((re|fw|fwd)\s*:\s*)+/, '').replace(/\d+/g, '#').replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();
const BILL = /\b(statement of account|e-?statement|billing statement|account statement|statement (?:is|balance|for|date)|(?:credit card|monthly|\w+ember|\w+uary|march|april|may|june|july|august|october) statement|e-?bill|your .{0,25}\bbill\b|billing|amount due|total due|payment (?:is )?due|due date|minimum amount|soa)\b/i;
const RECEIPT = /\b(official receipt|e-?receipt|your receipt|receipt (?:for|from)|order (?:confirmed|confirmation)|payment (?:received|confirmation|successful|was successful|has been (?:received|posted))|thank you for your (?:order|payment|purchase)|invoice.{0,20}\bpaid|successfully paid|you(?:’|')?ve paid|transaction receipt)\b/i;
function smart(m, last, now) {
  if (m.draft) return ['draft']; const out = [], robot = m.list || m.auto || m.upd, t = `${m.subj} ${m.snip} ${m.files.join(' ')}`;
  if (m.sent) { if (last && m.ask && m.to.length && now - m.at >= DAY) out.push('wait'); return out; }
  if (m.ads) return out; if (last && !robot && m.ask) out.push('reply');
  const r = RECEIPT.test(t), b = BILL.test(t); if (r && !(b && !RECEIPT.test(m.subj))) out.push('receipt'); else if (b && (robot || m.files.length)) out.push('bill'); return out;
}
function hit(x, m, vip) {
  if (x.f === 'smart') return m.is.includes(x.v); if (x.f === 'files') return (m.files.length > 0) === (x.v !== 'no'); if (x.f === 'unread') return !!m.unread === (x.v !== 'no'); if (x.f === 'vip') return vip.has(m.from.email) === (x.v !== 'no');
  const p = (l) => l.map((a) => `${a.name} ${a.email}`).join(' '), one = (a) => [a.name, a.email], by = { from: one(m.from), to: [...m.to, ...m.cc].flatMap(one), subject: [m.subj], file: m.files, text: [`${p([m.from])} ${m.subj} ${m.snip} ${m.files.join(' ')}`] }[x.f] || [], l = by.map((s) => s.toLowerCase()), w = String(x.v).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const inside = (s, a) => { const i = s.indexOf(a); if (i < 0) return false; if (a.length > 4 || !/^\w+$/.test(a)) return true; return new RegExp(`\\b${a}\\b`).test(s); }; // short words must stand alone, so "sky" is not found in "Skyline"
  const f = { has: inside, is: (s, a) => s === a, starts: (s, a) => s.startsWith(a) }[x.op] || inside; const yes = w.some((a) => l.some((s) => f(s, a))); return x.op === 'not' ? !w.some((a) => l.some((s) => inside(s, a))) : yes;
}
const match = (r, m, vip) => r.conds.length > 0 && (r.any ? r.conds.some((x) => hit(x, m, vip)) : r.conds.every((x) => hit(x, m, vip)));
const TAG = { draft: 'Draft', wait: 'Waiting', bill: 'Bill', receipt: 'Receipt', reply: 'Needs reply' };
function why(m, vip, bills) {
  const v = vip.has(m.from.email) && !m.draft && !m.sent ? 'VIP. ' : '', k = m.is[0], a = m.files.some((f) => /\.pdf$/i.test(f)) ? ', with a PDF' : m.files.length ? ', with an attachment' : '';
  const t = k === 'draft' ? 'Written but not sent' : k === 'wait' ? 'You asked, no reply yet' : k === 'reply' ? 'Asks you a question' : k === 'bill' ? (bills && bills(m)) || 'Bill' + a : k === 'receipt' ? 'Receipt' + a : m.files.length ? 'With an attachment' : ''; return (v + t).trim();
}
// One line per conversation: its newest email. Emails that were closed come back only when something new arrives in them.
function build(box, st, now, bills) {
  const vip = new Set(st.vip.map((v) => v.email)), th = new Map(), out = [], ign = new Set(st.ign.map((x) => x.email + '|' + x.like)), hidden = new Set(st.keep);
  for (const m of box.mails || []) { const h = th.get(m.th); if (!h || m.at > h.at || (m.at === h.at && m.id > h.id)) th.set(m.th, m); }
  const all = [...th.values()], withDraft = new Set(); for (const d of box.drafts || []) if (!hidden.has(d.draft)) { all.push(d); withDraft.add(d.th); }
  for (const m of all) {
    const k = key(m), is = smart(m, true, now); if (m.sent && !is.length) continue; if (st.done[k] || (st.snooze[k] || 0) > now || (!m.draft && !m.sent && ign.has(m.from.email + '|' + like(m.subj))) || (st.opts.ads && m.ads && !vip.has(m.from.email))) continue;
    const x = { ...m, key: k, is, tabs: [], folders: {} }; for (const t of st.tabs) if (match(t, x, vip)) { x.tabs.push(t.id); x.folders[t.id] = t.folders.filter((f) => match(f, x, vip)).map((f) => f.id); }
    x.vip = !m.draft && !m.sent && vip.has(m.from.email); x.why = why(x, vip, bills); x.tag = x.vip ? 'VIP' : TAG[is[0]] || (x.tabs.length ? st.tabs.find((t) => t.id === x.tabs[0]).name : 'Other'); if (!x.why) x.why = x.tabs.length ? '' : 'Not on any tab'; if (withDraft.has(m.th) && !m.draft && is.includes('reply')) x.why += '. A reply is in your drafts'; out.push(x);
  }
  return out.sort((a, b) => b.at - a.at);
}
// Checks a tab or folder typed in the page.
function tidy(t, folder) {
  const name = String((t && t.name) || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!name) throw new Error('Type a name first.'); const conds = (Array.isArray(t.conds) ? t.conds : []).slice(0, 12).map((x) => ({ f: FIELD[x.f] ? x.f : '', op: OPS[x.op] ? x.op : 'has', v: String(x.v == null ? '' : x.v).trim().slice(0, 300) })).filter((x) => x.f);
  for (const x of conds) { if (x.f === 'smart') { if (!SMART[x.v]) throw new Error('Choose what the email looks like.'); x.op = 'is'; } else if (YES.includes(x.f)) x.v = x.v === 'no' ? 'no' : 'yes'; else if (!x.v.replace(/[,\s]/g, '')) throw new Error(`Type the words for “${FIELD[x.f]}”.`); } if (!conds.length) throw new Error('Add at least one rule.');
  return { id: /^[\w-]{1,40}$/.test(t.id || '') ? t.id : '', name, any: !!t.any, conds, ...(folder ? {} : { tell: ['no', 'new', 'day'].includes(t.tell) ? t.tell : 'no', folders: (Array.isArray(t.folders) ? t.folders : []).slice(0, 20) }) };
}
module.exports = { FIELD, SMART, OPS, YES, START, key, like, smart, build, tidy, match, hit };
