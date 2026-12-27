// Makes one edition of The Valencia Daily. Free sources, no accounts or keys. Each part is on its own: if a source does not answer, only its part is left out.
const B = require('./daybook');
const FEEDS = { nation: ['GMA News', 'https://data.gmanetwork.com/gno/rss/news/nation/feed.xml'], world: ['Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml'], anime: ['MyAnimeList', 'https://myanimelist.net/rss/news.xml'], cards: ['YGOrganization', 'https://ygorganization.com/feed/'], crypto: ['Cointelegraph', 'https://cointelegraph.com/rss'] };
const FAKE = process.env.MA_NEWS_URL || ''; // tests only: one stand-in server for all sources
const at = (u) => (FAKE ? FAKE + '/' + encodeURIComponent(u) : u);
async function grab(u, kind) { const r = await fetch(at(u), { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MyAssistant', Accept: kind === 'json' ? 'application/json' : '*/*' } }); if (!r.ok) throw new Error('Answered ' + r.status); if (kind === 'json') return r.json(); if (kind === 'text') { const t = await r.text(); if (t.length > 6e6) throw new Error('Too long'); return t; } const b = Buffer.from(await r.arrayBuffer()); if (b.length > 4e6) throw new Error('Too large'); return b; }
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
const ents = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => { if (k[0] !== '#') return ENT[k.toLowerCase()] || m; const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
const raw = (x, t) => { const m = new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i').exec(x); return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim() : ''; };
const words = (h) => ents(ents(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s, n) => { if (s.length <= n) return s; const f = /^(.{40,}?[.!?])\s/.exec(s); if (f && f[1].length <= n) return f[1]; return s.slice(0, n).replace(/\s+\S*$/, '').replace(/[,;:]$/, '') + '…'; };
const web = (u) => { try { const x = new URL(ents(String(u).trim())); return x.protocol === 'https:' ? x.href : ''; } catch (_e) { return ''; } };
function rss(xml, src) {
  const out = []; for (const m of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)) {
    const x = m[1], t = words(raw(x, 'title')), d = raw(x, 'description'), c = raw(x, 'media:content') + raw(x, 'media:thumbnail'); if (!t) continue; const when = Date.parse(raw(x, 'pubDate')) || 0;
    const im = /<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl="([^"]+)"/i.exec(x) || /<img[^>]+src="([^"]+)"/i.exec(c + ents(d)) || /^(https:\S+)$/.exec(raw(x, 'media:thumbnail'));
    out.push({ t, s: cut(words(d), 170), u: web(raw(x, 'link') || (/<link[^>]*>([^<]+)/i.exec(x) || [])[1] || ''), i: im ? web(im[1]) : '', when, src }); if (out.length === 25) break;
  } return out.sort((a, b) => b.when - a.when);
}
// Only real JPEG or PNG pictures, made smaller, so the page never loads anything from the internet by itself.
async function photo(u, shrink) { if (!u) return ''; try { const b = await grab(u, 'bytes'); if (!((b[0] === 0xff && b[1] === 0xd8) || b.subarray(1, 4).toString() === 'PNG')) return ''; return shrink(b) || ''; } catch (_e) { return ''; } }
const back = (d) => { const x = new Date(d.getFullYear(), d.getMonth() - 1, 1), n = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(d.getDate(), n)); return x; };
const FX = 'https://api.frankfurter.dev/v1/', NAMES = { AUD: 'Australian dollar', USD: 'US dollar', CAD: 'Canadian dollar', CHF: 'Swiss franc', CNY: 'Chinese yuan', DKK: 'Danish krone', EUR: 'Euro', GBP: 'British pound', HKD: 'Hong Kong dollar', IDR: 'Indonesian rupiah', INR: 'Indian rupee', JPY: 'Japanese yen', KRW: 'South Korean won', MYR: 'Malaysian ringgit', NOK: 'Norwegian krone', NZD: 'New Zealand dollar', SEK: 'Swedish krona', SGD: 'Singapore dollar', THB: 'Thai baht', TRY: 'Turkish lira' };
const kept = new Map();
async function rates(codes, now, fresh) {
  const ok = codes.filter((c) => NAMES[c]), old = B.iso(back(now)), out = await Promise.all(ok.map(async (c) => {
    const k = c + old, h = kept.get(k); if (h && !fresh && now - h.got < 3600000) return h; try { const [a, b] = await Promise.all([grab(`${FX}latest?base=${c}&symbols=PHP`, 'json'), grab(`${FX}${old}?base=${c}&symbols=PHP`, 'json')]), n = Number(a.rates.PHP), w = Number(b.rates.PHP); if (!(n > 0) || !(w > 0)) throw new Error('No rate'); const r = { c, name: NAMES[c], now: n, was: w, pct: (n / w - 1) * 100, day: a.date, got: +now }; kept.set(k, r); return r; } catch (e) { return h || { c, name: NAMES[c], bad: true }; } }));
  return out;
}
async function coins() { const j = await grab('https://api.coingecko.com/api/v3/coins/markets?vs_currency=php&ids=bitcoin,ethereum&price_change_percentage=30d', 'json'); return j.map((x) => { const p = Number(x.price_change_percentage_30d_in_currency), n = Number(x.current_price); return { c: x.id, name: x.name, now: n, was: n / (1 + p / 100), pct: p }; }).filter((x) => x.now > 0 && Number.isFinite(x.pct)); }
const hour = (h) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
function sky(j) {
  const H = j.hourly, day = String(H.time[0]).slice(0, 10), l = H.time.map((t, i) => ({ h: Number(t.slice(11, 13)), d: t.slice(0, 10), p: Number(H.precipitation_probability[i]) || 0, c: H.weather_code[i] })).filter((x) => x.d === day && x.h >= 6 && x.h <= 21);
  const run = (f) => { let best = [], c = []; for (const x of l) { if (f(x)) { c.push(x); if (c.length > best.length) best = c; } else c = []; } return best; }, st = run((x) => x.c >= 95 && x.p >= 50), wet = run((x) => x.p >= 60), max = Math.round(j.daily.temperature_2m_max[0]), min = Math.round(j.daily.temperature_2m_min[0]);
  const span = (r) => (r.length > 12 ? 'most of the day' : `from ${hour(r[0].h)} to ${hour(r[r.length - 1].h + 1)}`), a = st.length ? `Thunderstorms likely ${span(st)}. Bring an umbrella.` : wet.length >= 3 && Math.max(...wet.map((x) => x.p)) >= 80 ? `Rain very likely ${span(wet)}. Bring an umbrella.` : '';
  return { max, min, line: `${max}°C, ` + (wet.length ? (wet[0].h <= 7 ? 'rain from the morning' : `rain after ${hour(wet[0].h)}`) : 'mostly dry'), alert: a };
}
const weather = async () => sky(await grab('https://api.open-meteo.com/v1/forecast?latitude=14.998&longitude=120.652&timezone=Asia%2FManila&forecast_days=1&hourly=precipitation_probability,weather_code&daily=temperature_2m_max,temperature_2m_min', 'json'));
// One day up to 9 days ahead, for Prepare in the Calendar.
const skyOn = async (day) => sky(await grab(`https://api.open-meteo.com/v1/forecast?latitude=14.998&longitude=120.652&timezone=Asia%2FManila&start_date=${day}&end_date=${day}&hourly=precipitation_probability,weather_code&daily=temperature_2m_max,temperature_2m_min`, 'json'));
async function make(now, cur, shrink) {
  const feed = async (k) => rss(await grab(FEEDS[k][1], 'text'), FEEDS[k][0]), jobs = { weather: weather(), nation: feed('nation'), world: feed('world'), anime: feed('anime'), cards: feed('cards'), crypto: feed('crypto'), coins: coins(), rates: rates(cur, now, true) };
  const ks = Object.keys(jobs), r = await Promise.allSettled(Object.values(jobs)), g = {}, fails = []; r.forEach((x, i) => { const v = x.status === 'fulfilled' ? x.value : null; if (!v || (Array.isArray(v) && !v.some((y) => !y.bad))) fails.push(ks[i]); g[ks[i]] = v; });
  if (ks.every((k) => fails.includes(k) || k === 'rates')) throw new Error('No news source answered. Check your internet connection.');
  const n = g.nation || [], top = n.find((x) => x.i) || n[0] || null, an = (g.anime || []).slice(0, 2), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), [p1, p2] = await Promise.all([photo(top && top.i, shrink), photo(an[0] && an[0].i, shrink)]);
  return { day: B.iso(now), made: +now, vol: now.getFullYear() - 2025, no: B.num(now) - B.num(new Date(now.getFullYear(), 0, 1)) + 1, weather: g.weather, top: top && { ...top, img: p1 }, nation: n.filter((x) => x !== top).slice(0, 3), world: (g.world || []).slice(0, 3), anime: an.map((x, i) => ({ ...x, img: i ? '' : p2 })), cards: (g.cards || []).slice(0, 1), crypto: (g.crypto || []).slice(0, 2), markets: [...(g.coins || []), ...(g.rates || []).filter((x) => !x.bad)], quote: B.quote(now), word: B.word(now), puzzle: B.puzzle(now), before: B.puzzle(y).answer, fails };
}
module.exports = { make, rates, NAMES, rss, sky, back, words, skyOn };
