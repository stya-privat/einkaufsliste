// Dropbox-Anbindung direkt aus dem Browser (OAuth mit PKCE, ohne Server und ohne App-Geheimnis).
// Das Zugangs-Token bleibt nur auf diesem Gerät (localStorage), es landet weder im Repo noch in Firestore.

const TOKEN_KEY = 'doc-dbx-token';
const PKCE_KEY = 'doc-dbx-pkce';
const API = 'https://api.dropboxapi.com/2/';
const CONTENT = 'https://content.dropboxapi.com/2/';
export const SCOPES = 'account_info.read files.metadata.read files.content.read files.content.write';

export class DropboxError extends Error {
  constructor(message, status, summary) { super(message); this.status = status; this.summary = summary || ''; }
}

// Dropbox-API-Arg ist ein HTTP-Header: Zeichen außerhalb von ASCII (ä, ö, ü, ß …) müssen als \uXXXX stehen.
export function headerJson(obj) {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function randomVerifier(len = 64) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const r = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(r, b => abc[b % abc.length]).join('');
}
export async function challengeFor(verifier) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(d));
}

export const redirectUri = () => location.origin + location.pathname;
const loadToken = () => { try { return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); } catch { return null; } };
const saveToken = (t) => localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
export const isConnected = () => !!loadToken()?.refresh;
export function disconnect() { localStorage.removeItem(TOKEN_KEY); }

// Schritt 1: zur Dropbox-Anmeldung. manual = Code wird angezeigt und hier eingefügt (falls die Rückleitung im
// Home-Bildschirm-Modus von iOS nicht klappt).
export async function authUrl(appKey, { manual = false } = {}) {
  const verifier = randomVerifier();
  const state = randomVerifier(16);
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, manual }));
  localStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state, manual })); // iOS: sessionStorage überlebt den Umweg nicht immer
  const p = new URLSearchParams({
    client_id: appKey, response_type: 'code', code_challenge: await challengeFor(verifier), code_challenge_method: 'S256',
    token_access_type: 'offline', scope: SCOPES, state,
  });
  if (!manual) p.set('redirect_uri', redirectUri());
  return 'https://www.dropbox.com/oauth2/authorize?' + p;
}

async function tokenRequest(body) {
  const res = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: new URLSearchParams(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new DropboxError(j.error_description || j.error || 'Anmeldung fehlgeschlagen', res.status, j.error);
  return j;
}

function pkce() {
  try { return JSON.parse(sessionStorage.getItem(PKCE_KEY) || localStorage.getItem(PKCE_KEY) || 'null'); } catch { return null; }
}

// Schritt 2: Code gegen Tokens tauschen. Gibt true zurück, wenn eine Rückleitung verarbeitet wurde.
export async function finishAuth(appKey, { code, state } = {}) {
  const p = pkce();
  if (!p || !code) return false;
  if (state && p.state !== state) throw new DropboxError('Anmeldung passt nicht zusammen, bitte nochmal versuchen.');
  const body = { code, grant_type: 'authorization_code', code_verifier: p.verifier, client_id: appKey };
  if (!p.manual) body.redirect_uri = redirectUri();
  const t = await tokenRequest(body);
  saveToken({ access: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000, refresh: t.refresh_token, account: t.account_id });
  sessionStorage.removeItem(PKCE_KEY); localStorage.removeItem(PKCE_KEY);
  return true;
}

async function accessToken(appKey) {
  const t = loadToken();
  if (!t?.refresh) throw new DropboxError('Nicht mit Dropbox verbunden', 401, 'not_connected');
  if (t.access && t.exp > Date.now()) return t.access;
  const n = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: appKey });
  saveToken({ ...t, access: n.access_token, exp: Date.now() + (n.expires_in - 60) * 1000 });
  return n.access_token;
}

export function createClient(appKey) {
  async function call(url, init, retry = true) {
    const token = await accessToken(appKey);
    const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: 'Bearer ' + token } });
    if (res.status === 401 && retry) { const t = loadToken(); if (t) saveToken({ ...t, exp: 0 }); return call(url, init, false); }
    if (!res.ok) {
      const txt = await res.text();
      let summary = txt; try { summary = JSON.parse(txt).error_summary || txt; } catch {}
      throw new DropboxError(friendly(summary, res.status), res.status, summary);
    }
    return res;
  }
  const rpc = async (ep, args) => (await call(API + ep, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: args == null ? 'null' : JSON.stringify(args),
  })).json();

  return {
    account: () => rpc('users/get_current_account'),
    async listFolder(path) {
      let r = await rpc('files/list_folder', { path: path === '/' ? '' : path, limit: 2000 });
      const entries = [...r.entries];
      while (r.has_more) { r = await rpc('files/list_folder/continue', { cursor: r.cursor }); entries.push(...r.entries); }
      return entries;
    },
    async search(query, path) {
      const r = await rpc('files/search_v2', { query, options: { path: path === '/' ? '' : path, max_results: 60, file_status: 'active' } });
      return r.matches.map(m => m.metadata?.metadata).filter(Boolean);
    },
    metadata: (path) => rpc('files/get_metadata', { path }),
    tempLink: async (path) => (await rpc('files/get_temporary_link', { path })).link,
    async download(path) {
      const res = await call(CONTENT + 'files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': headerJson({ path }) } });
      const meta = JSON.parse(res.headers.get('Dropbox-API-Result') || '{}');
      return { meta, blob: await res.blob() };
    },
    async upload(path, data, { overwrite = false } = {}) {
      const res = await call(CONTENT + 'files/upload', {
        method: 'POST', body: data,
        headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': headerJson({ path, mode: overwrite ? 'overwrite' : 'add', autorename: !overwrite, mute: true }) },
      });
      return res.json();
    },
  };
}

function friendly(summary, status) {
  if (/not_found/.test(summary)) return 'Nicht gefunden (verschoben oder gelöscht?)';
  if (/missing_scope/.test(summary)) return 'Der Dropbox-App fehlt eine Berechtigung. Bitte neu verbinden.';
  if (/insufficient_space/.test(summary)) return 'Die Dropbox ist voll.';
  if (status === 429) return 'Dropbox bremst gerade, bitte kurz warten.';
  if (status >= 500) return 'Dropbox antwortet gerade nicht.';
  return 'Dropbox-Fehler: ' + summary;
}
