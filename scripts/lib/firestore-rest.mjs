// Minimaler Firestore-REST-Client mit Dienstkonto (ohne Abhängigkeiten). Nur für GitHub Actions.
import { createSign } from 'node:crypto';

const b64url = (b) => Buffer.from(b).toString('base64url');

export async function firestore(serviceAccountJson) {
  const sa = JSON.parse(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key, 'base64url');
  const tr = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }) });
  if (!tr.ok) throw new Error('Google-Token fehlgeschlagen: ' + await tr.text());
  const { access_token } = await tr.json();
  const root = `projects/${sa.project_id}/databases/(default)/documents`;
  const api = `https://firestore.googleapis.com/v1/${root}`;
  const auth = { authorization: `Bearer ${access_token}` };

  async function get(path) {
    const r = await fetch(`${api}/${path}`, { headers: auth });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Firestore GET ${path}: ${await r.text()}`);
    return fromFields((await r.json()).fields || {});
  }
  async function list(path) {
    const out = {}; let pageToken = '';
    do {
      const r = await fetch(`${api}/${path}?pageSize=300${pageToken ? '&pageToken=' + pageToken : ''}`, { headers: auth });
      if (!r.ok) throw new Error(`Firestore LIST ${path}: ${await r.text()}`);
      const j = await r.json();
      (j.documents || []).forEach(d => { out[d.name.split('/').pop()] = fromFields(d.fields || {}); });
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    return out;
  }
  // writes: [{ path, data, merge: true|false }]
  async function commit(writes) {
    for (let i = 0; i < writes.length; i += 400) {
      const chunk = writes.slice(i, i + 400).map(w => ({
        update: { name: `${root}/${w.path}`, fields: toFields(w.data) },
        ...(w.merge ? { updateMask: { fieldPaths: Object.keys(w.data).map(k => /^[a-zA-Z_][a-zA-Z_0-9]*$/.test(k) ? k : '`' + k + '`') } } : {}),
      }));
      const r = await fetch(`${api.replace('/documents', '/documents:commit')}`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ writes: chunk }) });
      if (!r.ok) throw new Error('Firestore COMMIT: ' + await r.text());
    }
  }
  return { get, list, commit };
}

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  return { mapValue: { fields: toFields(v) } };
}
export function toFields(o) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)])); }
function fromValue(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  return null;
}
export function fromFields(f) { return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromValue(v)])); }
