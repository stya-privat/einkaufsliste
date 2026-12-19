// Startet einen Sync-Durchlauf. Wird von .github/workflows/calendar-sync.yml alle 10 Minuten aufgerufen.
// Benötigte Umgebungsvariablen (als GitHub-Secrets hinterlegt):
//   GOOGLE_SERVICE_ACCOUNT  – JSON-Schlüssel des Dienstkontos (Firebase → Projekteinstellungen → Dienstkonten)
//   HOUSEHOLD_ID            – Haushalts-Code aus der App (⚙️ Einstellungen)
//   GCAL_FAMILY_ID          – Kalender-ID des Google-Kalenders „Familie“
//   GCAL_IMPORTS (optional) – JSON-Liste weiterer Kalender, z. B.
//                             [{"calendarId":"name@gmail.com","label":"Nadja","tag":"#familie","who":["nadja"]}]
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { GoogleAuth } from 'google-auth-library';
import { syncOnce } from './lib.mjs';

const need = (k) => { const v = process.env[k]; if (!v) { console.log(`${k} fehlt – Kalender-Sync ist noch nicht eingerichtet.`); process.exit(0); } return v.trim(); };
const sa = JSON.parse(need('GOOGLE_SERVICE_ACCOUNT'));
const hid = need('HOUSEHOLD_ID');
const cfg = { familyCalendarId: need('GCAL_FAMILY_ID'), imports: process.env.GCAL_IMPORTS ? JSON.parse(process.env.GCAL_IMPORTS) : [] };

initializeApp({ credential: cert(sa), projectId: sa.project_id });
const fs = getFirestore();
const hh = fs.collection('households').doc(hid);
const col = hh.collection('events');

const db = {
  async list() { return (await col.get()).docs.map(d => ({ ...d.data(), id: d.id })); },
  set: (id, data) => col.doc(id).set(data),
  patch: (id, data) => col.doc(id).set(data, { merge: true }),
  remove: (id) => col.doc(id).delete(),
};

const auth = new GoogleAuth({ credentials: sa, scopes: ['https://www.googleapis.com/auth/calendar'] });
async function api(method, path, { query, body } = {}) {
  const token = await auth.getAccessToken();
  const url = new URL(`https://www.googleapis.com/calendar/v3${path}`);
  if (query) for (const [k, v] of Object.entries(query)) if (v != null) url.searchParams.set(k, String(v));
  const res = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) { const err = new Error(`Google ${method} ${path}: ${res.status} ${await res.text()}`); err.status = res.status; throw err; }
  return res.status === 204 ? null : res.json();
}
const E = (cal) => `/calendars/${encodeURIComponent(cal)}/events`;
const gcal = {
  async list(cal, { timeMin, timeMax, singleEvents, showDeleted }) {
    const out = []; let pageToken;
    do {
      const r = await api('GET', E(cal), { query: { timeMin, timeMax, singleEvents, showDeleted, maxResults: 2500, pageToken } });
      out.push(...(r.items || [])); pageToken = r.nextPageToken;
    } while (pageToken);
    return out;
  },
  get: (cal, id) => api('GET', `${E(cal)}/${encodeURIComponent(id)}`),
  insert: (cal, body) => api('POST', E(cal), { body }),
  update: (cal, id, body) => api('PATCH', `${E(cal)}/${encodeURIComponent(id)}`, { body }),
  remove: (cal, id) => api('DELETE', `${E(cal)}/${encodeURIComponent(id)}`),
};

try {
  const stats = await syncOnce({ db, gcal, cfg, log: (s) => console.log('Sync ok', s) });
  await hh.set({ calSync: { at: Date.now(), ok: true, msg: '', ...stats } }, { merge: true });
} catch (e) {
  console.error(e);
  const msg = e.status === 403 || e.status === 404 ? 'Kein Zugriff auf den Google-Kalender (freigegeben für das Dienstkonto?)' : String(e.message).slice(0, 200);
  await hh.set({ calSync: { at: Date.now(), ok: false, msg } }, { merge: true }).catch(() => {});
  process.exit(1);
}
