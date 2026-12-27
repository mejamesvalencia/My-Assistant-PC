// Invest: reads balances on Binance, KuCoin and Coins.ph with read-only keys, prices from CoinGecko, and the delisting news of the three.
// Only GET requests are made here, so this app can never trade, move or withdraw. Never add another kind of request to this file.
// A key that can trade or withdraw is refused when the exchange says so (Binance and KuCoin say it; Coins.ph only says it partly).
const crypto = require('crypto');
const FAKE = process.env.MA_COIN_URL || '', at = (u) => (FAKE ? FAKE + '/' + encodeURIComponent(u) : u); // tests only: one stand-in server for all
const EX = { binance: 'Binance', kucoin: 'KuCoin', coins: 'Coins.ph' }, HAND = ['GCash', 'Maya', 'Coins.ph', 'Binance', 'KuCoin', 'A wallet', 'Another place'];
const hmac = (k, s, f) => crypto.createHmac('sha256', k).update(s).digest(f);
async function get(u, headers, who) {
  let r; try { r = await fetch(at(u), { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MyAssistant', ...headers }, signal: AbortSignal.timeout(20000), redirect: Object.keys(headers).length ? 'error' : 'follow' }); } catch (_e) { const e = new Error(`${who} could not be reached. Check your internet, or whether your internet provider blocks it.`); e.net = true; throw e; }
  const j = await r.json().catch(() => null); if (r.ok && j) return j; const m = j && (j.msg || j.message || (j.status && j.status.error_message)), code = j && Number(j.code), e = new Error('');
  e.key = [401, 403].includes(r.status) || [-2014, -2015, -1022, -2008, -1002].includes(code) || [400001, 400002, 400003, 400004, 400005, 400006, 400007].includes(code); e.clock = code === -1021 || code === 400002; e.message = e.clock ? `${who} says the clock of this PC is wrong. Turn on “Set time automatically” in Windows.` : r.status === 429 || r.status === 418 ? `${who} asks to wait a little. It is tried again later.` : r.status === 451 ? `${who} is not available from your location.` : e.key ? `${who} did not accept the key${m ? ` (${String(m).slice(0, 120)})` : ''}.` : `${who} answered with an error (${r.status}).`; throw e;
}
const signed = (host, name, p, k, q = {}) => { const s = new URLSearchParams({ ...q, recvWindow: 20000, timestamp: Date.now() }).toString(); return get(`${host}${p}?${s}&signature=${hmac(k.secret, s, 'hex')}`, { [name]: k.key }, name === 'X-MBX-APIKEY' ? 'Binance' : 'Coins.ph'); };
const bin = (p, k, q) => signed('https://api.binance.com', 'X-MBX-APIKEY', p, k, q), cph = (p, k, q) => signed('https://api.pro.coins.ph', 'X-COINS-APIKEY', p, k, q);
async function kuc(p, k) {
  const t = String(Date.now()), j = await get('https://api.kucoin.com' + p, { 'KC-API-KEY': k.key, 'KC-API-SIGN': hmac(k.secret, t + 'GET' + p, 'base64'), 'KC-API-TIMESTAMP': t, 'KC-API-PASSPHRASE': hmac(k.secret, k.pass || '', 'base64'), 'KC-API-KEY-VERSION': String(k.ver || 3) }, 'KuCoin');
  if (String(j.code) !== '200000') { const e = new Error(`KuCoin did not accept the key (${String(j.msg || j.code).slice(0, 120)}).`); e.key = true; throw e; } return j.data;
}
const sum = (l) => { const m = new Map(); for (const [c, n] of l) if (c && n > 0) m.set(c, (m.get(c) || 0) + n); return [...m].map(([c, n]) => ({ c, n })); }, num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const earn = (a) => (/^LD[A-Z0-9]{2,}$/.test(a) ? a.slice(2) : a); // Binance shows flexible Earn as LDBTC, LDUSDT ...
const READ = {
  binance: async (k) => sum(((await bin('/api/v3/account', k, { omitZeroBalances: 'true' })).balances || []).map((b) => [earn(String(b.asset).toUpperCase()), num(b.free) + num(b.locked)])),
  kucoin: async (k) => sum((await kuc('/api/v1/accounts', k) || []).map((b) => [String(b.currency).toUpperCase(), num(b.balance)])),
  coins: async (k) => sum(((await cph('/openapi/v1/account', k)).balances || []).map((b) => [String(b.asset).toUpperCase(), num(b.free) + num(b.locked)])),
};
// What the key may do. Throws when it can do more than read. The text is what the page shows.
const CHECK = {
  binance: async (k) => { const r = await bin('/sapi/v1/account/apiRestrictions', k), bad = [['enableWithdrawals', 'withdraw'], ['enableSpotAndMarginTrading', 'trade'], ['enableMargin', 'use margin'], ['enableFutures', 'trade futures'], ['enableInternalTransfer', 'transfer'], ['permitsUniversalTransfer', 'transfer'], ['enableVanillaOptions', 'trade options'], ['enableFixApiTrade', 'trade'], ['enablePortfolioMarginTrading', 'use margin']].filter(([f]) => r[f] === true).map((x) => x[1]); if (bad.length) throw new Error(`This Binance key can also ${[...new Set(bad)].join(', ')}, so it was not saved. Turn those off in Binance, leave only “Enable Reading”, then try again.`); if (r.enableReading === false) throw new Error('This Binance key cannot read. Turn on “Enable Reading”.'); return 'Read only, checked with Binance'; },
  kucoin: async (k) => { let r; try { r = await kuc('/api/v1/user/api-key', k); } catch (e) { if (!e.key || k.ver) throw e; k.ver = 2; r = await kuc('/api/v1/user/api-key', k); } const bad = String((r && r.permission) || '').split(',').map((s) => s.trim()).filter((s) => s && s !== 'General'); if (bad.length) throw new Error(`This KuCoin key also has: ${bad.join(', ')}. It was not saved. Create one with only “General”, then try again.`); return 'Read only, checked with KuCoin'; },
  coins: async (k) => { let l = null; try { l = await cph('/openapi/v1/api-keys', k); } catch (e) { if (e.net || e.clock) throw e; } const me = (Array.isArray(l) ? l : (l && l.data) || []).find((x) => x && x.apiKey && (x.apiKey === k.key || (String(x.apiKey).length > 7 && k.key.startsWith(String(x.apiKey).slice(0, 4)) && k.key.endsWith(String(x.apiKey).slice(-4))))), t = me ? [].concat(me.apiType || []).join(', ') : '', bad = t.split(',').map((s) => s.trim()).filter((s) => /spot|convert|wallet|fiat|trade|withdraw/i.test(s)); if (bad.length) throw new Error(`This Coins.ph key also has: ${bad.join(', ')}. It was not saved. Create one with only the account (read) permission, then try again.`); await READ.coins(k); return t ? 'Read only, checked with Coins.ph' : 'Coins.ph did not say what this key can do. Check there that only reading is on. This app only reads'; },
};
// ---- Prices in pesos. Symbols are not unique, so a coin can be pointed at the right CoinGecko coin by hand (pick).
const CG = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=php&price_change_percentage=24h,30d&per_page=250&', row = (x) => ({ id: x.id, name: x.name, sym: String(x.symbol).toUpperCase(), php: num(x.current_price), d: x.price_change_percentage_24h_in_currency == null ? null : num(x.price_change_percentage_24h_in_currency), m: x.price_change_percentage_30d_in_currency == null ? null : num(x.price_change_percentage_30d_in_currency), cap: num(x.market_cap) });
async function prices(syms, pick) {
  const out = {}, l = [...new Set(syms)].filter((s) => s !== 'PHP' && /^[A-Z0-9]{1,20}$/.test(s)), ids = l.filter((s) => pick[s]), rest = l.filter((s) => !pick[s]); out.PHP = { id: '', name: 'Philippine peso', sym: 'PHP', php: 1, d: 0, m: 0, cap: 0 };
  if (ids.length) { const r = (await get(`${CG}ids=${ids.map((s) => encodeURIComponent(pick[s])).join(',')}`, {}, 'CoinGecko')).map(row); for (const s of ids) { const x = r.find((y) => y.id === pick[s]); if (x) out[s] = x; } }
  for (let i = 0; i < rest.length; i += 50) for (const x of (await get(`${CG}symbols=${rest.slice(i, i + 50).map((s) => s.toLowerCase()).join(',')}&include_tokens=top`, {}, 'CoinGecko')).map(row)) if (x.php > 0 && (!out[x.sym] || x.cap > out[x.sym].cap)) out[x.sym] = x; return out;
}
const same = async (s) => (await get(`${CG}symbols=${encodeURIComponent(s.toLowerCase())}&include_tokens=all`, {}, 'CoinGecko')).map(row).filter((x) => x.php > 0).sort((a, b) => b.cap - a.cap).slice(0, 8);
// ---- Delisting news. Each source is on its own: one that does not answer is only named.
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function dayIn(s, year) { const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?/i.exec(s) || null; if (m) return `${m[3] || year}-${String(MON.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`; const n = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(s); return n ? n[0] : ''; }
const QUOTE = /^(USDT|USDC|FDUSD|TUSD|BUSD|BTC|ETH|BNB|TRY|EUR|BRL|JPY|PHP|USD1|DAI|U)$/, okUrl = (u, h) => { try { const x = new URL(u); return x.protocol === 'https:' && (x.hostname === h || x.hostname.endsWith('.' + h)) ? x.href : ''; } catch (_e) { return ''; } }, clean = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const NEWS = {
  binance: async (k) => { if (!k) return null; const j = await get('https://api.binance.com/sapi/v1/spot/delist-schedule', { 'X-MBX-APIKEY': k.key }, 'Binance'); return (Array.isArray(j) ? j : []).map((x) => ({ at: 0, d: new Date(num(x.delistTime) + 8 * 3600000).toISOString().slice(0, 10), pairs: (x.symbols || []).map((s) => String(s).toUpperCase()), t: '', u: 'https://www.binance.com/en/support/announcement/list/161' })); },
  kucoin: async () => ((await get('https://api.kucoin.com/api/v3/announcements?currentPage=1&pageSize=30&annType=delistings&lang=en_US', {}, 'KuCoin')).data || { items: [] }).items.map((x) => ({ at: num(x.cTime), t: clean(x.annTitle), s: clean(x.annDesc), u: okUrl(x.annUrl, 'kucoin.com') })),
  coins: async () => ((await get('https://support.coins.ph/api/v2/help_center/articles/search.json?query=delisting&sort_by=created_at&sort_order=desc&per_page=25', {}, 'Coins.ph')).results || []).filter((x) => /delist/i.test(x.title || '')).map((x) => ({ at: Date.parse(x.created_at) || 0, t: clean(x.title), s: '', u: okUrl(x.html_url, 'coins.ph') })),
};
// Which of these coins an announcement is about. A Binance pair that ends is not the coin itself, unless its USDT or USDC pair ends too.
function about(ex, n, coins) {
  if (n.pairs) return coins.map((c) => { const p = n.pairs.filter((s) => s.startsWith(c) && QUOTE.test(s.slice(c.length))); return p.length ? { c, part: !p.some((s) => /(USDT|USDC)$/.test(s)), pairs: p } : null; }).filter(Boolean);
  const s = ` ${n.t} ${n.s} `; return coins.filter((c) => new RegExp(`(^|[^A-Za-z0-9])\\$?${c.replace(/[^A-Z0-9]/g, '')}([^A-Za-z0-9]|$)`).test(s) && !QUOTE.test(c)).map((c) => ({ c }));
}
async function news(keys, held, today) {
  const hits = [], latest = [], fails = [], skipped = []; await Promise.all(Object.keys(NEWS).map(async (ex) => { let l; try { l = await NEWS[ex](keys[ex]); } catch (_e) { fails.push(EX[ex]); return; } if (!l) { skipped.push(EX[ex]); return; }
    for (const n of l) { const d = n.d || dayIn(`${n.t} ${n.s}`, new Date(n.at || Date.now()).getFullYear()), old = d ? d < today : Date.now() - n.at > 45 * 864e5; for (const a of old ? [] : about(ex, n, held[ex] || [])) hits.push({ k: `${ex}|${a.c}|${d || n.t}`, ex: EX[ex], c: a.c, d, part: !!a.part, pairs: a.pairs, t: n.t, u: n.u }); }
    l.filter((n) => n.t && n.u).sort((a, b) => b.at - a.at).slice(0, 2).forEach((n) => latest.push({ ex: EX[ex], t: n.t, u: n.u, at: n.at })); }));
  return { hits: [...new Map(hits.map((h) => [h.k, h])).values()].sort((a, b) => String(a.d || '9').localeCompare(String(b.d || '9'))), latest: latest.sort((a, b) => b.at - a.at), fails, skipped };
}
module.exports = { EX, HAND, READ, CHECK, prices, same, news, about, dayIn };
