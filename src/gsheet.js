// Google Sheets access for Records. It signs in with the assistant's own Google address (a service account), which can open only the sheets shared with it.
// Only two things are done here: read cells, and write the exact cells asked for. Nothing here can delete a row, a tab or a file.
const crypto = require('crypto');
const TOKEN = process.env.MA_GOOGLE_TOKEN || 'https://oauth2.googleapis.com/token', API = process.env.MA_GOOGLE_API || 'https://sheets.googleapis.com';
let store, tok = null;
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
function parse(text) {
  let j; try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (_e) { throw new Error('This is not the Google key file. Choose the .json file that Google downloaded.'); }
  if (!j || j.type !== 'service_account') throw new Error(j && (j.installed || j.web) ? 'This is an OAuth file. The app needs a service account key: open Service accounts, then Keys, then Add key.' : 'This is not a service account key file.');
  if (!/^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/.test(j.client_email || '')) throw new Error('The key file has no service account address.');
  try { crypto.createPrivateKey(j.private_key); } catch (_e) { throw new Error('The key inside this file cannot be read. Create a new key.'); }
  return { email: j.client_email, key: j.private_key, kid: j.private_key_id || '' };
}
const setKey = (text) => { const k = parse(text); store.set(k); tok = null; return k.email; };
const email = () => { const k = store.get(); return k ? k.email : ''; };
const forget = () => { store.set(null); tok = null; };
async function go(url, opt) {
  let r; try { r = await fetch(url, { ...opt, signal: AbortSignal.timeout(30000) }); } catch (_e) { const e = new Error('Could not reach Google. Check your internet connection.'); e.net = true; throw e; }
  return { r, j: await r.json().catch(() => null) };
}
async function token() {
  if (tok && Date.now() < tok.until) return tok.t; const k = store.get(); if (!k) throw new Error('Google is not connected yet.');
  const now = Math.floor(Date.now() / 1000), body = b64({ alg: 'RS256', typ: 'JWT', ...(k.kid ? { kid: k.kid } : {}) }) + '.' + b64({ iss: k.email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now - 30, exp: now + 3500 });
  const jwt = body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), k.key).toString('base64url');
  const { r, j } = await go(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }).toString() });
  if (!r.ok || !j || !j.access_token) throw new Error('Google did not accept the key. Check that this PC’s date and time are right. If they are, the key was deleted: create a new one.');
  tok = { t: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 }; return tok.t;
}
async function call(path, body) {
  const { r, j } = await go(API + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + (await token()), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (r.ok) return j; const m = (j && j.error && j.error.message) || '';
  if (r.status === 401) tok = null;
  if (/has not been used|is disabled|SERVICE_DISABLED/i.test(m + JSON.stringify((j && j.error && j.error.details) || ''))) throw new Error('The Google Sheets API is still off in your Google project. Turn it on, wait 2 minutes, then try again.');
  if (/protected/i.test(m)) throw new Error('Those cells are protected in the sheet, so nothing was written.');
  if (r.status === 403) throw new Error(`The sheet is not shared with ${email()} as Editor.`);
  if (r.status === 404) throw new Error('The sheet was not found. Check the link.'); if (r.status === 429) throw new Error('Google is busy. It tries again by itself.');
  throw new Error('Google answered with an error (' + r.status + ')' + (m ? ': ' + m.slice(0, 160) : '.'));
}
const idOf = (link) => { const m = /\/spreadsheets\/d\/([\w-]{20,})/.exec(String(link || '')) || /^\s*([\w-]{30,})\s*$/.exec(String(link || '')); return m ? m[1] : ''; };
async function about(id) { const j = await call(`/v4/spreadsheets/${id}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`); return { title: j.properties.title, tabs: Object.fromEntries((j.sheets || []).map((s) => [s.properties.title, { gid: s.properties.sheetId, rows: (s.properties.gridProperties || {}).rowCount || 0 }])) }; }
// Every range as rows of plain values. Dates and times come as numbers.
async function read(id, ranges) { const j = await call(`/v4/spreadsheets/${id}/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&${ranges.map((r) => 'ranges=' + encodeURIComponent(r)).join('&')}`); return j.valueRanges.map((v) => v.values || []); }
// cells: [{ gid, row (from 1), col (from 0), v (text, number or null = clear), fmt }]. Google writes all of them or none.
async function write(id, cells) {
  const requests = cells.map(({ gid, row, col, v, fmt }) => ({ updateCells: { range: { sheetId: gid, startRowIndex: row - 1, endRowIndex: row, startColumnIndex: col, endColumnIndex: col + 1 }, rows: [{ values: [{ ...(v === null ? {} : { userEnteredValue: typeof v === 'number' ? { numberValue: v } : { stringValue: String(v) } }), ...(fmt ? { userEnteredFormat: { numberFormat: fmt } } : {}) }] }], fields: 'userEnteredValue' + (fmt ? ',userEnteredFormat.numberFormat' : '') } }));
  await call(`/v4/spreadsheets/${id}:batchUpdate`, { requests, includeSpreadsheetInResponse: false });
}
module.exports = { init: (s) => { store = s; tok = null; }, setKey, email, forget, idOf, about, read, write };
