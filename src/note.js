// Team note check: does the JN or AQ# in the note's first line belong to the job in the email? It flags, and never fixes anything.
const D = require('./dga'), { nameInfo } = require('./quote');
const JN = /\b(1\d{4})\b/g, AQ = /\bAQ\s*-?\s*#?\s*(\d{2,6})\b/gi;
const ST = 'street|st|road|rd|avenue|ave|drive|dr|place|pl|court|ct|crescent|cres|terrace|tce|parade|pde|highway|hwy|lane|ln|close|cl|way|boulevarde?|blvd|circuit|cct|loop|grove|gr|square|sq|rise|view|vista|esplanade|mews|heights|gardens';
const ADR = new RegExp(`\\b\\d+[a-z]?(?:\\s*/\\s*\\d+[a-z]?)?\\s+(?:the\\s+)?[a-z][a-z'’]+(?:\\s+[a-z'’]+){0,2}?\\s+(?:${ST})\\b|\\b\\d+[a-z]?\\s+the\\s+[a-z]+`, 'gi');
const all = (re, t) => [...new Set([...String(t).matchAll(re)].map((m) => m[1]))], adrs = (t) => (String(t).match(ADR) || []).map(D.addr).filter(Boolean);
const same = (a, b) => !!a && !!b && a.no === b.no && (a.st === b.st || (Math.min(a.st.length, b.st.length) > 6 && Math.abs(a.st.length - b.st.length) <= 1 && (a.st.startsWith(b.st) || b.st.startsWith(a.st))));
const num = (p) => [p.jn, p.aq_jn].filter(Boolean).join(' / ') || 'a project with no number', adr = (p) => p.address || p.builder_address || p.title || 'no address';
// The first lines, before the signature: "13272 Rev# (URGENT)", "AQ121 Rev#", "New Project AQ0034".
function first(lines) {
  const L = lines.map((l) => l.trim()).filter(Boolean).slice(0, 6);
  for (const l of L) { if (/^(kind )?regards|^cheers/i.test(l)) break; const m = /^(?:new\s+project\s*[:-]?\s*)?(?:JN\s*-?\s*)?(?:(\d{4,5})\b|AQ\s*-?\s*#?\s*(\d{2,6})\b)/i.exec(l); if (m && !(m[1] && D.addr(l) && !/rev|project/i.test(l))) return { line: l, jn: m[1] || '', aq: m[2] || '' }; }
  return null;
}
function check(mail, quotes, list) {
  const out = [], add = (state, text) => out.push({ state, text }), top = mail.msgs[0] || { lines: [] }, below = mail.msgs.slice(1), n = first(top.lines), me = n ? (n.jn ? n.jn : 'AQ' + n.aq) : '';
  if (!n) return { line: '', checks: [{ state: 'check', text: 'No JN or AQ# was found in the first line, so this does not look like a team note.' }] };
  const mineOf = (p) => (n.jn ? D.dig(p.jn) === D.dig(n.jn) : D.dig(p.aq_jn) === D.dig(n.aq)), own = list ? list.filter(mineOf) : [], P = own.find((p) => !p.partial_root) || own[0] || null, uniq = (l) => l.filter((p, i) => l.findIndex((q) => (q.partial_root || q.id) === (p.partial_root || p.id)) === i);
  const text = below.map((m) => m.subject + '\n' + m.lines.join('\n')).join('\n'), subJ = all(JN, mail.subject), subA = all(AQ, mail.subject), subAd = [D.addr((/\|\s*(.+)$/.exec(mail.subject) || ['', mail.subject])[1]), ...adrs(mail.subject)].filter(Boolean), txtAd = adrs(text);
  const fits = (ads) => (list ? uniq(list.filter((p) => { const a = D.addr(p.address) || D.addr(p.builder_address); return a && ads.some((x) => same(a, x)); })) : []); let should = null; const wrong = (t, p) => { should = should || p || null; add('stop', t); };
  // 1. The number in the subject
  if (n.jn && subJ.length) { if (subJ.includes(n.jn)) add('ok', `JN ${me} matches the subject.`); else wrong(`The note says ${me}, but the subject says ${subJ.join(', ')}.`, list && list.find((p) => !p.partial_root && D.dig(p.jn) === subJ[0])); }
  else if (n.aq && subA.length) { if (subA.some((a) => D.dig(a) === D.dig(n.aq))) add('ok', `${me} matches the subject.`); else wrong(`The note says ${me}, but the subject says AQ${subA.join(', AQ')}.`); }
  // 2. The address: the subject first, then the emails below. Only addresses of projects in the DGA app count, so signatures are ignored.
  if (list) {
    const s = fits(subAd), b = fits(txtAd), src = s.length ? 'subject' : 'email below', hit = s.length ? s : b, mine = P && uniq(hit).some((p) => (p.partial_root || p.id) === (P.partial_root || P.id)), a = P && (D.addr(P.address) || D.addr(P.builder_address));
    if (P && (mine || (a && [...subAd, ...txtAd].some((x) => same(a, x))))) add('ok', `${me} is in the DGA app: ${adr(P)}. The ${mine ? src : 'email'} is about the same address.`);
    else if (hit.length) { const h = hit.slice(0, 2); wrong(`The note says ${me}${P ? ` (${adr(P)})` : ''}, but the ${src} is about ${h.map((p) => `${adr(p)}, which is ${num(p)}`).join(', or ')}.`, h.length === 1 ? h[0] : null); }
    else if (P) add('check', `${me} is in the DGA app: ${adr(P)}. That address was not found in this email, so check it.`);
    if (!P && !out.some((c) => c.state === 'stop')) add('check', `${me} is not in the DGA app. It may be an older job, or a typing mistake.`);
  } else add('check', 'Connect the DGA app on the Jobs page to compare the address too.');
  // 3. Numbers in the emails below
  const tj = all(JN, text), ta = all(AQ, text), has = n.jn ? tj.includes(n.jn) : ta.some((a) => D.dig(a) === D.dig(n.aq)), known = n.jn ? tj.filter((j) => j !== n.jn && (!list || list.some((p) => D.dig(p.jn) === j))) : [];
  if (has) add('ok', `${me} is also in the emails below.`); else if (known.length && !should) add('check', `The emails below mention ${known.slice(0, 3).join(', ')}, not ${me}.`);
  // 4. Attached quotes
  for (const q of quotes) { const aq = nameInfo(q.fileName).aq || q.aq; if (!aq) continue; const mine = n.aq || (P && P.aq_jn), o = list && list.find((p) => D.dig(p.aq_jn) === D.dig(aq)); if (!mine) add('check', `The attached quote is ${aq}${o ? `, which is ${num(o)}, ${adr(o)}` : ''}. Check that it is for this job.`); else if (D.dig(mine) === D.dig(aq)) add('ok', `The attached quote is ${aq}, the same job.`); else add('stop', `The attached quote is ${aq}${o ? ` (${num(o)}, ${adr(o)})` : ''}, but this job is AQ${D.dig(mine)}. Check: ${q.fileName}`); }
  if (/added to dr\b/i.test(top.lines.join('\n')) && out.some((c) => c.state === 'stop' && c.text.startsWith('The note'))) add('check', `The note says “Added to DR”, so that row in the Drafting Records may also be under ${me}${should ? ` instead of ${num(should)}` : ''}.`);
  if (!mail.sent) add('check', 'This email has no sent date. It may still be a draft.');
  return { line: n.line, checks: out };
}
module.exports = { check };
