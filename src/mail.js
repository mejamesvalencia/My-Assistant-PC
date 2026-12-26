// Reads an Outlook .msg: subject, people, PDFs and the notes that matter for the drawing (rules only, no AI).
const mod = require('@kenjiuno/msgreader'); const MsgReader = mod.default || mod;
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', bull: '•' };
function htmlToText(h) {
  return h.replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, '').replace(/<!--[\s\S]*?-->/g, '').replace(/[\r\n]+/g, ' ')
    .replace(/<br[^>]*>|<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&(\w+);/g, (m, n) => ENT[n.toLowerCase()] || m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}
function bodyText(d) {
  let h = d.bodyHtml || '';
  if (!h && d.html) { const b = Buffer.from(d.html); const cs = /charset=["']?([\w-]+)/i.exec(b.toString('latin1').slice(0, 4000)); try { h = new TextDecoder(cs ? cs[1] : 'utf-8').decode(b); } catch (_e) { h = b.toString('utf8'); } }
  if (h) return htmlToText(h);
  return String(d.body || '').replace(/\r/g, '').replace(/\n{2,}/g, '\n').trim();
}
// Splits the thread: the new message first, then each quoted one with who and when.
function thread(text) {
  const L = text.split('\n'), out = [{ from: '', date: '', lines: [] }];
  for (let i = 0; i < L.length; i++) {
    if (/^From:/i.test(L[i]) && L.slice(i, i + 5).some((x) => /^(Sent|Date):/i.test(x))) {
      const m = { subject: '', from: L[i].replace(/^From:\s*/i, '').replace(/<.*$/, '').trim(), date: '', lines: [] };
      let j = i + 1;
      for (; j < L.length && j < i + 10; j++) { const s = /^(Sent|Date):\s*(.*)/i.exec(L[j]); if (s) m.date = s[2]; if (/^Subject:/i.test(L[j])) { m.subject = L[j].replace(/^Subject:\s*/i, '').trim(); j++; break; } }
      out.push(m); i = j - 1; continue;
    }
    out[out.length - 1].lines.push(L[i]);
  }
  return out;
}
const shortDate = (s) => { const m = /(\d{1,2}) (\w{3})\w* (\d{4})/.exec(s); return m ? `${m[1]} ${m[2]}` : ''; };
// Jona's standard order confirmation wording; anything beyond these words is shown as a note.
const TEMPLATE = `good morning afternoon hi hello thanks thank you for your confirmation to proceed with this project again all we look forward to working i will now have process processed this order get shop drawings underway
our lead draftsman will begin shop drawings and send them to you for approval once complete please note works cannot commence without approval of drawings drawing lead times provided are also set from the approval of shop drawings and measure
once shop drawings are complete i will assign this project to one of our project managers who will be in touch shortly to confirm timing scheduling and book in your frames to site a site meeting measure
will be in touch with a deposit and progress claims as works progress will set you up with a payment schedule for your confirmation
if you can provide an eta of when you expect to be ready for site measure and whether you'd like installation completed by floor by sequence staged or all at once this would help a lot with our scheduling team`;
const TW = new Set(TEMPLATE.toLowerCase().match(/[a-z']+/g));
const DEAD = /\b(asap|urgent|this week|next week|by (mon|tues|wednes|thurs|fri)day|in time for|deadline|priorit\w+|(january|february|march|april|may|june|july|august|september|october|november|december)\b(?=.*(deliver|site|ready|frame|need|require)))/i;
const ACT = /\b(remove|add|adding|change|changed|revise|amend|upgrade|swap|replace|instead|prefer|keen to go|would like|want to|please plan|plan thumb|must|confirm|TBC|include|exclude|move|make sure|delete|not required)\b/i;
const NOUN = /\b(windows?|doors?|locks?|deadlocks?|frames?|glass|glaz\w+|screens?|mesh|blinds?|colou?rs?|grey|black|white|handles?|hinges?|louvres?|centors?|centaur|shrouds?|sills?|tracks?|items?|[DW]\d{1,3}[a-z]?|external\w*|internal\w*|reveals?|hardware|sizes?|low-?e)\b/i;
const NOISE = /\$\s?\d|total extra|drawings are approved|energy assessment|intended recipient|this e-?mail|dissemination|virus|unsubscribe|let me know if you need|https?:|@\w+\.|^\W*$/i;
const sentences = (lines) => lines.flatMap((l) => l.split(/(?<=[.?!;])\s+(?=[A-Z"“(])/)).map((s) => s.trim()).filter(Boolean);
function notesFrom(msgs, date) {
  const out = [], seen = new Set();
  const push = (k, t, src) => { const key = t.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 90); if (key.length < 8 || seen.has(key)) return; seen.add(key); out.push({ k, t: t.slice(0, 300), src }); };
  const top = msgs[0]; let section = 'new message';
  for (const s of sentences(top.lines)) {
    const h = /^(SHOP DRAWINGS|PM HANDOVER|ACCOUNTS|SCHEDULING)\b\s*:?\s*(.*)/.exec(s);
    if (h) section = h[1] === 'PM HANDOVER' ? 'PM handover' : h[1].charAt(0) + h[1].slice(1).toLowerCase();
    const t = h ? h[2] : s;
    if (/^(jona dowell|sales & marketing|regards|kind regards|cheers)\b/i.test(t)) break;
    const words = (t.replace(/@[A-Z][a-z]+ [A-Z][a-z]+/g, '').toLowerCase().match(/[a-z']+|#?\d+/g) || []);
    const xtra = (x) => (x.toLowerCase().match(/[a-z']+|#?\d+/g) || []).filter((w) => !TW.has(w)).length;
    const extra = words.filter((w) => !TW.has(w));
    const short = extra.length && t.length > 90 ? t.split(/,\s+(?:and\s+)?/).filter((c) => xtra(c) || DEAD.test(c)).join(', ') || t : t;
    if (extra.length >= 2 || DEAD.test(t)) { if (section === 'Accounts' || /^(hi|good|dear|thanks)\b/i.test(t) && extra.length < 4) continue; push(DEAD.test(t) ? 'Deadline' : 'Instruction', short, `Email ${date}, ${section}`); }
  }
  for (const m of msgs.slice(1)) {
    const src = `Earlier email ${shortDate(m.date)}, ${m.from.split(/\s+/)[0] || 'unknown'}`;
    for (const s of sentences(m.lines)) {
      if (s.length < 15 || s.length > 300 || NOISE.test(s)) continue;
      if (ACT.test(s) && NOUN.test(s)) push(/\?|confirm|TBC/i.test(s) ? 'Open question' : 'Change', s, src);
      if (out.length > 30) return out;
    }
  }
  return out;
}
function readMail(buf) {
  const r = new MsgReader(buf), d = r.getFileData();
  if (d.error) throw new Error('This file is not an Outlook .msg email.');
  const when = d.messageDeliveryTime || d.clientSubmitTime || d.creationTime, dt = when ? new Date(when) : null;
  const date = dt && !isNaN(dt) ? dt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const pdfs = (d.attachments || []).map((a) => { const nm = String(a.fileName || a.name || '').replace(/\0/g, '').trim(); return /\.pdf$/i.test(nm) ? { name: nm.replace(/[\\/:*?"<>|]/g, '_'), data: Buffer.from(r.getAttachment(a).content) } : null; }).filter(Boolean);
  const subject = String(d.subject || '').replace(/\0/g, '').trim(), msgs = thread(bodyText(d));
  const a = /\|\s*(.+)$/.exec(subject), rest = a ? a[1].trim() : '', ad = /\d+[a-z]?(?:\/\d+)?\s+[A-Za-z].*/.exec(rest);
  const jn = /\bJN\s*-?\s*(\d{4,5})\b|^(?:RE:\s*|FW:\s*)*(1\d{4})\b/i.exec(subject);
  const to = (d.recipients || []).filter((x) => !x.recipType || x.recipType === 'to').map((x) => String(x.name || '').replace(/^'|'$/g, '').trim());
  return { subject, from: d.senderName || '', date, to, pdfs, msgs, sent: !!(d.messageDeliveryTime || d.clientSubmitTime), when: dt && !isNaN(dt) ? dt.toISOString() : '', address: ad ? ad[0].trim() : '', jn: jn ? jn[1] || jn[2] : '', notes: notesFrom(msgs, date.replace(/ \d{4}$/, '')) };
}
module.exports = { readMail };
