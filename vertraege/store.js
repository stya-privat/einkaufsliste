// Datenhaltung für Verträge & Fristen: households/{Haushalts-Code}/contracts – gleicher Code wie die Einkaufsliste,
// damit beide Partner automatisch dieselben Daten sehen. Ohne Firebase: nur auf diesem Gerät.
import { householdId, setHouseholdId, makeHouseholdId, newId } from '../store.js';
export { newId, householdId };

class LocalStore {
  constructor() { this.mode = 'local'; this.state = { items: JSON.parse(localStorage.getItem('vtr-local') || '{}') }; this.subs = new Set(); this.status = ''; }
  async init() { this.emit(); }
  subscribe(cb) { this.subs.add(cb); cb(this.state); }
  emit() { localStorage.setItem('vtr-local', JSON.stringify(this.state.items)); this.subs.forEach(cb => cb(this.state)); }
  put(it) { this.state.items[it.id] = it; this.emit(); }
  update(id, patch) { if (this.state.items[id]) Object.assign(this.state.items[id], patch); this.emit(); }
  remove(id) { delete this.state.items[id]; this.emit(); }
}

class CloudStore {
  constructor(config, hid) { this.mode = 'cloud'; this.config = config; this.hid = hid; this.state = { items: {} }; this.subs = new Set(); this.status = 'verbinde…'; this.ready = false; }
  async init() {
    const appMod = await import('../vendor/firebase-app.js');
    const authMod = await import('../vendor/firebase-auth.js');
    const fs = await import('../vendor/firebase-firestore.js');
    this.fs = fs;
    const app = appMod.initializeApp(this.config);
    const auth = authMod.getAuth(app);
    await auth.authStateReady();
    if (!auth.currentUser) await authMod.signInAnonymously(auth);
    let db;
    try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch { db = fs.getFirestore(app); }
    this.col = fs.collection(db, 'households', this.hid, 'contracts');
    fs.onSnapshot(this.col, { includeMetadataChanges: true }, (qs) => {
      const items = {};
      qs.forEach(d => { items[d.id] = { ...d.data(), id: d.id }; });
      this.state.items = items; this.ready = true;
      this.status = qs.metadata.fromCache ? 'offline' : 'synchron';
      this.emit();
    }, (e) => { console.error(e); this.status = 'Fehler: ' + (e.code || e.message); this.emit(); });
  }
  subscribe(cb) { this.subs.add(cb); cb(this.state); }
  emit() { this.subs.forEach(cb => cb(this.state)); }
  // Optimistisch: ohne Empfang landet der Schreibvorgang in der Offline-Warteschlange
  w(p) { p.catch(e => { console.error(e); this.status = 'Fehler: ' + (e.code || e.message); this.emit(); }); }
  clean(o) { return JSON.parse(JSON.stringify(o)); }
  put(it) { this.state.items[it.id] = it; this.emit(); this.w(this.fs.setDoc(this.fs.doc(this.col, it.id), this.clean(it))); }
  update(id, patch) {
    if (this.state.items[id]) Object.assign(this.state.items[id], patch); this.emit();
    const p = {}; for (const [k, v] of Object.entries(patch)) p[k] = v === undefined ? this.fs.deleteField() : v;
    this.w(this.fs.updateDoc(this.fs.doc(this.col, id), p));
  }
  remove(id) { delete this.state.items[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.col, id))); }
}

export async function createStore() {
  const cfg = window.FIREBASE_CONFIG;
  if (cfg && cfg.apiKey) {
    let hid = householdId();
    if (!hid) { hid = makeHouseholdId(); setHouseholdId(hid); }
    const s = new CloudStore(cfg, hid);
    try { await s.init(); return s; } catch (e) { console.error('Cloud nicht verfügbar, nutze lokale Daten', e); }
  }
  const l = new LocalStore(); await l.init(); return l;
}
