// The Inventory App's data. Read from its code on 27 Dec 2026 (Model.kt, Stores.kt, Lists.kt, Warranties.kt).
// Only its Family side is in the cloud: households/{hid}/invPlaces, invItems, invPhotos. Its Personal side stays on the phone, so it can never be read here.
// The only thing written is an item's quantity, exactly like the + and - buttons of the app: quantity, updatedMs and updatedAt (its phones find changes by updatedAt).
const X = require('./fire'), A = require('./gauth');
const KEEP = 5 * 60000, DAY = 86400000;
let last = null, busy = null;
const forget = () => { last = null; busy = null; };
const n0 = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0), text = (v) => String(v == null ? '' : v).trim();
// The app keeps a chosen day as "days since 1970" x 24 hours, the same on every phone. Here it becomes 2026-12-27.
const dayOf = (ms) => (n0(ms) > 0 ? new Date(Math.floor(n0(ms) / DAY) * DAY).toISOString().slice(0, 10) : '');
function item(x) {
  const e = x.extras && typeof x.extras === 'object' ? x.extras : {};
  return { id: x.id, at: x._update, title: text(x.title) || 'No name', tracker: text(x.tracker), cat: text(x.categoryId) || 'other', tags: (Array.isArray(x.tags) ? x.tags : []).map(text).filter(Boolean), placeId: text(x.placeId), place: text(x.placePath), pocket: text(x.pocket), qty: x.quantity == null ? 1 : n0(x.quantity), unit: text(x.unit) || 'pcs', details: text(x.details), notes: text(x.notes), scan: text(x.scannedText), low: n0(x.lowAt), need: x.needBuy === true, exp: dayOf(x.expiresMs), lent: text(x.lentTo), who: text(x.withName), missing: x.missing === true, value: n0(x.value), bought: dayOf(x.boughtMs), photos: (Array.isArray(x.photos) ? x.photos : []).map((p) => text(p && p.file)).filter(Boolean), shared: x.sharePhotos === true, ex: Object.fromEntries(Object.entries(e).map(([k, v]) => [k, text(v)])), wEnd: dayOf(e.wEndMs) };
}
// Everything once, then only what changed since (the free plan counts every document read). Deleted items stay in the database marked "deleted".
async function load(fresh) {
  const u = A.user(); if (!u) return { status: 'off' }; if (!fresh && last && last.uid === u.uid && Date.now() - last.at < KEEP) return last; if (busy && busy.uid === u.uid) return busy.p;
  const p = (async () => {
    const me = await X.get('users/' + u.uid), hid = (me && me.householdId) || ''; if (!hid) return { status: 'nofamily', email: u.email };
    const H = 'households/' + hid, old = last && last.uid === u.uid && last.hid === hid ? last : null, take = async (col, m, since) => { const l = since ? (await X.query(H, col, [['updatedAt', 'GREATER_THAN_OR_EQUAL', new Date(since)]])).docs : await X.list(`${H}/${col}`); let top = since || 0; for (const d of l) { if (d.updatedAt instanceof Date) top = Math.max(top, +d.updatedAt); if (d.deleted === true) m.delete(d.id); else m.set(d.id, d); } return top; };
    const im = new Map(old ? old.im : []), pm = new Map(old ? old.pm : []), [ti, tp] = await Promise.all([take('invItems', im, old && old.ti), take('invPlaces', pm, old && old.tp)]);
    const v = { status: 'ok', uid: u.uid, hid, at: Date.now(), im, pm, ti, tp, items: [...im.values()].map(item).sort((a, b) => a.title.localeCompare(b.title)), places: [...pm.values()].map((x) => ({ id: x.id, name: text(x.name), path: text(x.path) })) }; if (A.user() && A.user().uid === u.uid) last = v; return v;
  })(); busy = { uid: u.uid, p }; try { return await p; } finally { if (busy && busy.p === p) busy = null; }
}
const peek = () => { const u = A.user(); return u && last && last.uid === u.uid ? last : null; };
const isLow = (x) => x.low > 0 && x.qty <= x.low; // the same rule as "To buy" in the app
async function move(id, by) {
  const v = await load(); if (v.status !== 'ok') throw new Error('The Inventory App is not connected.'); if (!v.items.some((x) => x.id === id)) throw new Error('This item is no longer in the Inventory App. Press Refresh.');
  const P = `households/${v.hid}/invItems/${id}`, d = await X.get(P); if (!d || d.deleted === true) throw new Error('This item was deleted in the Inventory App.');
  const was = d.quantity == null ? 1 : n0(d.quantity), now = Math.max(0, was + by); if (now === was) throw new Error('The Inventory App says there are none left.');
  await X.commit([X.stamp(X.update(P, { quantity: X.dbl(now), updatedMs: Date.now() }, { at: d._update }), 'updatedAt')]); if (last) last.at = 0; await load(true).catch(() => {}); return now;
}
// A shared copy of a photo ("Let everyone see this photo"). Other photos are only on the phone that took them.
const seen = new Map();
const jpg = (b) => (typeof b === 'string' && b.length > 100 && b.length < 4e6 && /^[A-Za-z0-9+/=]+$/.test(b) ? `data:image/${b.startsWith('iVBOR') ? 'png' : 'jpeg'};base64,${b}` : '');
async function shared(x) {
  const v = peek(); if (!v || !x.shared || !x.photos.length) return {}; const k = x.id + x.photos.join(); if (seen.has(k)) return seen.get(k);
  const o = {}; for (const d of (await X.query('households/' + v.hid, 'invPhotos', [['itemId', 'EQUAL', x.id]])).docs) { const s = jpg(d.data); if (s) o[text(d.file)] = s; } if (seen.size > 40) seen.clear(); seen.set(k, o); return o;
}
// What the Budget app knows about a purchase, with its receipt photo when that one was shared.
async function purchase(id) {
  const v = peek(); if (!v || !id || /[/.]/.test(id)) return null; const H = 'households/' + v.hid;
  for (const col of ['transactions', 'cardPurchases']) { const t = await X.get(`${H}/${col}/${id}`); if (!t) continue; let pic = ''; if (n0(t.receiptCount) > 0 || n0(t.photoCount) > 0) { const l = await X.list(`${H}/${col}/${id}/images`).catch(() => []), r = l.filter((d) => d.kind === 'receipt' && jpg(d.data))[0]; pic = r ? jpg(r.data) : ''; }
    return { amount: n0(t.amount), at: t.createdAt instanceof Date ? t.createdAt.getTime() : 0, note: text(t.note), store: text(t.merchant), pic, has: n0(t.receiptCount) > 0 }; } return null;
}
const inbox = async (id) => { const v = peek(); if (!v || !id || /[/.]/.test(id)) return null; const d = await X.get(`households/${v.hid}/invWarrantyInbox/${id}`).catch(() => null); return d && { receipt: jpg(d.receiptPhoto), card: jpg(d.cardPhoto) }; };
// Children and sizes, for the whole family: households/{hid}/assistantKids. My Assistant's own list; it needs its own security rule.
const kidsAt = () => { const v = peek(); if (!v) throw new Error('The Inventory App is not connected.'); return `households/${v.hid}/assistantKids`; };
const kids = async () => (await X.list(kidsAt())).map((d) => ({ id: d.id, name: text(d.name), top: text(d.topSize), bottom: text(d.bottomSize), shoe: text(d.shoeSize), at: d.updatedAt instanceof Date ? +d.updatedAt : 0 })).filter((k) => k.name).sort((a, b) => a.name.localeCompare(b.name));
const saveKid = (k) => X.commit([X.set(`${kidsAt()}/${k.id || X.newId()}`, { name: k.name, topSize: k.top, bottomSize: k.bottom, shoeSize: k.shoe, updatedAt: new Date() })]);
const dropKid = (id) => X.commit([X.del(`${kidsAt()}/${id}`)]);
module.exports = { load, peek, forget, isLow, move, shared, purchase, inbox, kids, saveKid, dropKid, dayOf };
