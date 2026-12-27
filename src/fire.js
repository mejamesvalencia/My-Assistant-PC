// The database of the Budget app and NoteApp (Cloud Firestore), read and written as the signed-in person. The Firebase security rules always apply.
const crypto = require('crypto'), A = require('./gauth');
const HOST = process.env.MA_FIRE || 'https://firestore.googleapis.com';
class Dbl { constructor(n) { this.n = Number(n); } } const dbl = (n) => new Dbl(n); // money is always saved as a decimal number, like the Budget app does
function dec(v) {
  if (!v || 'nullValue' in v) return null; if ('integerValue' in v) return Number(v.integerValue); if ('doubleValue' in v) return Number(v.doubleValue); if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec); if ('mapValue' in v) return fields(v.mapValue.fields); return Object.values(v)[0];
}
const fields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
function enc(v) {
  if (v === null || v === undefined) return { nullValue: null }; if (v instanceof Dbl) return { doubleValue: v.n }; if (v instanceof Date) return { timestampValue: v.toISOString() }; if (Buffer.isBuffer(v)) return { bytesValue: v.toString('base64') }; if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } }; if (typeof v === 'object') return { mapValue: { fields: encAll(v) } }; return { stringValue: String(v) };
}
const encAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const doc = (d) => ({ ...fields(d.fields), id: d.name.split('/').pop(), _update: d.updateTime, _create: d.createTime });
const root = () => `projects/${A.project()}/databases/(default)/documents`, full = (p) => `${root()}/${p}`, url = (p) => `${HOST}/v1/${root()}/${p.split('/').map(encodeURIComponent).join('/')}`;
async function call(u, body, again) {
  let r; const t = await A.token(again); try { r = await fetch(u, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(25000) }); } catch (_e) { const e = new Error('Could not reach your apps’ data. Check your internet connection.'); e.code = 'net'; throw e; }
  const j = await r.json().catch(() => null); if (r.ok) return j; if (r.status === 401 && !again) return call(u, body, true);
  const x = (Array.isArray(j) ? j[0] : j) || {}, s = (x.error && x.error.status) || '', e = new Error(''); e.code = r.status === 404 ? 'none' : s === 'PERMISSION_DENIED' || r.status === 403 ? 'denied' : s === 'FAILED_PRECONDITION' || s === 'ABORTED' || s === 'ALREADY_EXISTS' ? 'changed' : 'other';
  e.message = e.code === 'denied' ? 'The Firebase security rules did not allow this.' : e.code === 'changed' ? 'This was changed somewhere else at the same moment. Refresh, then try again.' : e.code === 'none' ? 'This was not found. It may have been deleted.' : r.status === 429 ? 'The free daily limit of the database was reached. Try again tomorrow.' : `The database answered with an error (${r.status}).`; throw e;
}
async function get(p) { try { return doc(await call(url(p))); } catch (e) { if (e.code === 'none') return null; throw e; } }
async function list(p) { const out = []; let t = ''; do { const j = (await call(url(p) + '?pageSize=300' + (t ? '&pageToken=' + encodeURIComponent(t) : ''))) || {}; out.push(...(j.documents || []).map(doc)); t = j.nextPageToken || ''; } while (t && out.length < 6000); return out; }
// where: [[field, 'EQUAL' | 'GREATER_THAN_OR_EQUAL' ..., value]]. Also gives the server's own time, so a wrong clock on this PC does not matter.
async function query(parent, col, where, limit) {
  const f = where.map(([k, op, v]) => ({ fieldFilter: { field: { fieldPath: k }, op, value: enc(v) } })), b = { structuredQuery: { from: [{ collectionId: col }], where: f.length === 1 ? f[0] : { compositeFilter: { op: 'AND', filters: f } }, ...(limit ? { limit } : {}) } };
  const j = await call((parent ? url(parent) : `${HOST}/v1/${root()}`) + ':runQuery', b); return { docs: j.filter((x) => x.document).map((x) => doc(x.document)), at: new Date((j.find((x) => x.readTime) || {}).readTime || Date.now()).getTime() };
}
const set = (p, o) => ({ update: { name: full(p), fields: encAll(o) } });
const add = (p, o) => ({ ...set(p, o), currentDocument: { exists: false } });
const update = (p, o, { drop = [], at } = {}) => ({ update: { name: full(p), fields: encAll(o) }, updateMask: { fieldPaths: [...Object.keys(o), ...drop] }, currentDocument: at ? { updateTime: at } : { exists: true } });
// The server's own time (the Inventory App finds changes by it) and adding to a number that others may be changing too.
const stamp = (w, ...f) => ({ ...w, updateTransforms: f.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) });
const more = (w, o) => ({ ...w, updateTransforms: Object.entries(o).map(([fieldPath, n]) => ({ fieldPath, increment: enc(n) })) });
const del = (p) => ({ delete: full(p) });
const commit = (writes) => call(`${HOST}/v1/${root()}:commit`, { writes }); // all of them or none
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', newId = () => Array.from({ length: 20 }, () => ABC[crypto.randomInt(ABC.length)]).join('');
module.exports = { get, list, query, set, add, update, stamp, more, del, commit, newId, dbl, enc, dec };
