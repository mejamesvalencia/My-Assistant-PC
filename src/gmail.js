// Reads Gmail. READ ONLY: it never marks an email as read, and cannot send, change or delete one.
const G = require('./gapi'), { words } = require('./paper');
const DAYS = 14, MAX = 400, enc = encodeURIComponent;
async function each(list, fn, n = 8) { const out = new Array(list.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } })); return out; }
async function ids(query, max = MAX) { const out = []; let t = ''; do { const j = await G.mail('messages', { q: query, maxResults: 100, pageToken: t }); out.push(...(j.messages || []).map((m) => m.id)); t = j.nextPageToken || ''; } while (t && out.length < max); return out.slice(0, max); }
const head = (p, n) => { const h = ((p && p.headers) || []).find((x) => x.name.toLowerCase() === n); return h ? String(h.value) : ''; };
const word = (s) => s.replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (m, c, e, t) => { try { return new TextDecoder(c).decode(/b/i.test(e) ? Buffer.from(t, 'base64') : Buffer.from(t.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_x, h) => String.fromCharCode(parseInt(h, 16))), 'latin1')); } catch (_e) { return m; } });
function people(s) {
  const out = []; for (const m of String(s).matchAll(/\s*(?:"((?:[^"\\]|\\.)*)"|([^<>,"]*))\s*<([^<>\s]+@[^<>\s]+)>|([^\s<>,"]+@[^\s<>,"]+)/g)) { const email = (m[3] || m[4]).toLowerCase(); out.push({ email, name: word((m[1] || m[2] || '').replace(/\\(.)/g, '$1').trim()) || email }); } return out;
}
const flat = (p, out = []) => { if (p) { out.push(p); (p.parts || []).forEach((x) => flat(x, out)); } return out; };
const names = (p) => flat(p).filter((x) => x.filename && !/^image\d*\.(png|jpe?g|gif)$/i.test(x.filename)).map((x) => word(x.filename));
function item(m) {
  const p = m.payload, L = m.labelIds || [], from = people(head(p, 'from'))[0] || { email: '', name: 'Unknown sender' };
  return { id: m.id, th: m.threadId, at: Number(m.internalDate) || 0, from, to: people(head(p, 'to')), cc: people(head(p, 'cc')), subj: words(head(p, 'subject')).slice(0, 300) || 'No subject', snip: words(m.snippet || '').slice(0, 300), sent: L.includes('SENT'), ads: L.includes('CATEGORY_PROMOTIONS') || L.includes('CATEGORY_SOCIAL') || L.includes('CATEGORY_FORUMS'), upd: L.includes('CATEGORY_UPDATES'), list: !!head(p, 'list-unsubscribe') || !!head(p, 'list-id'), auto: /^(auto-|bulk|list|junk)/i.test(head(p, 'auto-submitted') || head(p, 'precedence')) || /\b(no-?reply|do-?not-?reply|notifications?|mailer-daemon|postmaster)\b/i.test(from.email), files: names(p) };
}
const NEST = 'mimeType,filename,parts(mimeType,filename,parts(mimeType,filename,parts(mimeType,filename)))', SOME = `id,threadId,labelIds,snippet,internalDate,payload(headers,${NEST})`;
// A question in the person's own words, without the older emails quoted under it.
const own = (t) => t.split(/\r?\n(?=\s*(?:On .{5,200}wrote:|-{2,}\s*(?:Original|Forwarded) message|From:\s.+|_{8,}))/i)[0].split(/\r?\n/).filter((l) => !/^\s*>/.test(l)).join('\n');
const asks = (t) => { const s = own(t).replace(/https?:\/\/\S+/g, ' '); return /[^\s?]\s?\?(?=\s|$|["”’)])/.test(s) || /\b(can|could|would|will) you\b|\bplease (?:confirm|advise|reply|let me know|send|check)\b|\blet me know\b|\b(?:pwede|puwede) (?:ba|mo)\b|\bpaki\w+/i.test(s); };
function bytes(p) { const d = p.body && p.body.data; return d ? Buffer.from(d, 'base64url') : null; }
function text(p, b) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_e) { const c = /charset="?([\w.-]+)/i.exec(head(p, 'content-type')); try { return new TextDecoder(c ? c[1] : 'windows-1252').decode(b); } catch (_x) { return b.toString('utf8'); } } }
async function body(id, p) { let b = bytes(p); if (!b && p.body && p.body.attachmentId) b = Buffer.from((await G.mail(`messages/${enc(id)}/attachments/${enc(p.body.attachmentId)}`)).data || '', 'base64url'); return b ? text(p, b) : ''; }
async function plain(m) { const l = flat(m.payload).filter((x) => !x.filename), t = l.find((x) => x.mimeType === 'text/plain'), h = l.find((x) => x.mimeType === 'text/html'); if (t) return body(m.id, t); if (!h) return ''; const s = await body(m.id, h); return words(s.replace(/<(?:blockquote|div class="gmail_quote)[\s\S]*$/i, '')); }
// old = what was read before, so only new emails are fetched. Gives every email of the last 14 days, sent ones included, and the drafts.
async function check(old) {
  const had = new Map((old.mails || []).map((x) => [x.id, x])), dh = new Map((old.drafts || []).map((x) => [x.id, x])), [all, unread, dl] = await Promise.all([ids(`newer_than:${DAYS}d -in:drafts -in:chats`), ids(`newer_than:${DAYS}d is:unread`), G.mail('drafts', { maxResults: 60 })]), un = new Set(unread);
  const one = async (id) => { if (had.has(id)) return had.get(id); let m; try { m = await G.mail('messages/' + enc(id), { format: 'full', fields: SOME }); } catch (e) { if (e.status === 404) return null; throw e; } const x = item(m); if (x.sent || !(x.ads || x.upd || x.list || x.auto)) { try { x.ask = asks(await plain(await G.mail('messages/' + enc(id), { format: 'full' }))); } catch (e) { if (e.status !== 404) throw e; } } return x; };
  const mails = (await each(all, one)).filter(Boolean).map((x) => ({ ...x, unread: un.has(x.id) }));
  const drafts = (await each(dl.drafts || [], async (d) => { if (dh.has(d.message.id)) return dh.get(d.message.id); try { return { ...item((await G.mail('drafts/' + enc(d.id), { format: 'full', fields: `id,message(${SOME})` })).message), draft: d.id }; } catch (e) { if (e.status === 404) return null; throw e; } })).filter((x) => x && x.at > Date.now() - 45 * 864e5);
  return { mails, drafts, at: Date.now(), cut: all.length >= MAX };
}
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// The whole email, for the reading pane. Pictures inside the email are put in place; pictures from the internet stay blocked until asked.
async function read(id) {
  const m = await G.mail('messages/' + enc(id), { format: 'full' }), l = flat(m.payload), h = l.find((x) => x.mimeType === 'text/html' && !x.filename), t = l.find((x) => x.mimeType === 'text/plain' && !x.filename); let out = h ? await body(id, h) : '';
  if (h) { let room = 6e6; for (const p of l) { const cid = head(p, 'content-id').replace(/[<>]/g, ''); if (!cid || !/^image\/(png|jpe?g|gif|webp)$/i.test(p.mimeType) || !p.body || !p.body.attachmentId || p.body.size > room || !out.includes('cid:' + cid)) continue; room -= p.body.size; try { const d = Buffer.from((await G.mail(`messages/${enc(id)}/attachments/${enc(p.body.attachmentId)}`)).data, 'base64url').toString('base64'); out = out.split('cid:' + cid).join(`data:${p.mimeType};base64,${d}`); p.used = true; } catch (_e) { /* that picture is left out */ } } }
  else out = `<pre>${html(t ? await body(id, t) : m.snippet || '').replace(/\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/g, (u) => `<a href="${u}">${u}</a>`)}</pre>`;
  out = out.replace(/<(script|iframe|object|embed)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, '').replace(/<\/?(?:base|link|meta|script|iframe|object|embed)\b[^>]*>/gi, '').replace(/\sping\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  return { ...item(m), html: out, web: /<img\b[^>]*\bsrc\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\/|\bbackground\s*=\s*["']?https?:/i.test(out), atts: l.filter((x) => x.filename && !x.used && x.body && x.body.attachmentId).map((x) => ({ name: word(x.filename), size: x.body.size || 0, type: x.mimeType, aid: x.body.attachmentId })) };
}
const attachment = async (id, aid) => Buffer.from((await G.mail(`messages/${enc(id)}/attachments/${enc(aid)}`)).data || '', 'base64url');
module.exports = { check, read, attachment, people, asks, item, DAYS };
