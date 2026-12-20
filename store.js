// Datenhaltung: lokal (localStorage) oder geteilt über Firebase Firestore.
import { norm } from './catalog.js';

const emptyMeta = () => ({ stats: {}, names: {}, learned: {}, orders: {}, watch: [] });
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

class LocalStore {
  constructor() {
    this.mode = 'local';
    const raw = JSON.parse(localStorage.getItem('ekl-local') || 'null');
    this.state = raw || { items: {}, meta: emptyMeta() };
    this.state.meta = { ...emptyMeta(), ...this.state.meta };
    this.state.events ||= {};
    this.state.notes ||= {};
    this.state.kid ||= {};
    this.state.recipes ||= {}; this.state.meals ||= {};
    this.subs = new Set();
  }
  async init() { this.emit(); }
  subscribe(cb) { this.subs.add(cb); cb(this.state); return () => this.subs.delete(cb); }
  emit() { localStorage.setItem('ekl-local', JSON.stringify(this.state)); this.subs.forEach(cb => cb(this.state)); }
  async addItem(it) { this.state.items[it.id] = it; this.emit(); }
  async updateItem(id, patch) { if (this.state.items[id]) Object.assign(this.state.items[id], patch); this.emit(); }
  async deleteItem(id) { delete this.state.items[id]; this.emit(); }
  async bumpStat(list, name) {
    const k = norm(name); const m = this.state.meta;
    (m.stats[list] ||= {}); m.stats[list][k] = (m.stats[list][k] || 0) + 1; m.names[k] = name; this.emit();
  }
  async setLearned(name, cat) { this.state.meta.learned[norm(name)] = cat; this.emit(); }
  async setOrder(list, order) { this.state.meta.orders[list] = order; this.emit(); }
  async setWatch(watch) { this.state.meta.watch = watch; this.emit(); }
  async forgetStat(list, key) { delete this.state.meta.stats[list]?.[key]; this.emit(); }
  // Kalender
  async putEvent(ev) { this.state.events[ev.id] = { ...(this.state.events[ev.id] || {}), ...clean(ev) }; this.emit(); }
  async deleteEvent(ev) { delete this.state.events[ev.id]; this.emit(); }
  // Pinnwand
  async putNote(n) { const cur = this.state.notes[n.id] || {}; this.state.notes[n.id] = { ...cur, ...clean(n), hearts: { ...(cur.hearts || {}), ...(n.hearts || {}) } }; this.emit(); }
  async deleteNote(id) { delete this.state.notes[id]; this.emit(); }
  // Valentin-Bereich
  async putKid(doc) { this.state.kid[doc.id] = { ...(this.state.kid[doc.id] || {}), ...clean(doc) }; this.emit(); }
  async deleteKid(id) { delete this.state.kid[id]; this.emit(); }
  // Rezepte & Wochenplan
  async putRecipe(r) { this.state.recipes[r.id] = { ...(this.state.recipes[r.id] || {}), ...clean(r) }; this.emit(); }
  async deleteRecipe(id) { delete this.state.recipes[id]; this.emit(); }
  async putMeal(m) { this.state.meals[m.id] = { ...(this.state.meals[m.id] || {}), ...clean(m) }; this.emit(); }
  async deleteMeal(id) { delete this.state.meals[id]; this.emit(); }
  async setMeta(key, value) { this.state.meta[key] = value; this.emit(); }
}

// Firestore mag keine undefined-Werte
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

class CloudStore {
  constructor(config, householdId) {
    this.mode = 'cloud'; this.config = config; this.hid = householdId;
    this.state = { items: {}, meta: emptyMeta(), events: {}, notes: {}, kid: {}, recipes: {}, meals: {} };
    this.subs = new Set(); this.ready = false; this.status = 'verbinde…';
  }
  async init() {
    const appMod = await import('./vendor/firebase-app.js');
    const authMod = await import('./vendor/firebase-auth.js');
    const fs = await import('./vendor/firebase-firestore.js');
    this.fs = fs;
    const app = appMod.initializeApp(this.config);
    const auth = authMod.getAuth(app);
    await auth.authStateReady();
    if (!auth.currentUser) await authMod.signInAnonymously(auth); // offline: gespeicherte Anmeldung wird weiterverwendet
    let db;
    try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch { db = fs.getFirestore(app); }
    this.db = db;
    this.metaRef = fs.doc(db, 'households', this.hid);
    this.itemsCol = fs.collection(db, 'households', this.hid, 'items');
    fs.setDoc(this.metaRef, { touchedAt: fs.serverTimestamp() }, { merge: true }).catch(() => {});
    fs.onSnapshot(this.metaRef, (snap) => {
      const d = snap.data() || {};
      this.state.meta = { ...emptyMeta(), ...d };
      this.emit();
    }, (e) => this.fail(e));
    fs.onSnapshot(this.itemsCol, (qs) => {
      const items = {};
      qs.forEach(d => { items[d.id] = { ...d.data(), id: d.id }; });
      this.state.items = items;
      this.status = qs.metadata.fromCache ? 'offline' : 'synchron';
      this.ready = true;
      this.emit();
    }, (e) => this.fail(e));
    this.eventsCol = fs.collection(db, 'households', this.hid, 'events');
    fs.onSnapshot(this.eventsCol, (qs) => {
      const events = {};
      qs.forEach(d => { events[d.id] = { ...d.data(), id: d.id }; });
      this.state.events = events; this.calError = null;
      this.emit();
    }, (e) => { console.error(e); this.calError = e.code || e.message; this.emit(); }); // z. B. Regeln noch nicht aktualisiert
    this.notesCol = fs.collection(db, 'households', this.hid, 'notes');
    fs.onSnapshot(this.notesCol, (qs) => {
      const notes = {};
      qs.forEach(d => { notes[d.id] = { ...d.data(), id: d.id }; });
      this.state.notes = notes; this.famError = null;
      this.emit();
    }, (e) => { console.error(e); this.famError = e.code || e.message; this.emit(); });
    this.kidCol = fs.collection(db, 'households', this.hid, 'valentin');
    fs.onSnapshot(this.kidCol, (qs) => {
      const kid = {};
      qs.forEach(d => { kid[d.id] = { ...d.data(), id: d.id }; });
      this.state.kid = kid; this.kidError = null;
      this.emit();
    }, (e) => { console.error(e); this.kidError = e.code || e.message; this.emit(); });
    // Rezepte und Wochenplan (inkl. Meal-Prep-Vorrat)
    for (const [name, key] of [['recipes', 'recipes'], ['meals', 'meals']]) {
      const col = fs.collection(db, 'households', this.hid, name); this[name + 'Col'] = col;
      fs.onSnapshot(col, (qs) => {
        const out = {}; qs.forEach(d => { out[d.id] = { ...d.data(), id: d.id }; });
        this.state[key] = out; this.recipeError = null; this.emit();
      }, (e) => { console.error(e); this.recipeError = e.code || e.message; this.emit(); });
    }
  }
  fail(e) { console.error(e); this.status = 'Fehler: ' + (e.code || e.message); this.emit(); }
  subscribe(cb) { this.subs.add(cb); cb(this.state); return () => this.subs.delete(cb); }
  emit() { this.subs.forEach(cb => cb(this.state)); }
  // Optimistisch lokal anwenden. Schreibvorgänge nicht abwarten: ohne Empfang landen sie
  // in der Offline-Warteschlange von Firestore und werden später automatisch synchronisiert.
  w(promise) { promise.catch(e => this.fail(e)); }
  async addItem(it) { this.state.items[it.id] = it; this.emit(); this.w(this.fs.setDoc(this.fs.doc(this.itemsCol, it.id), it)); }
  async updateItem(id, patch) {
    if (this.state.items[id]) Object.assign(this.state.items[id], patch); this.emit();
    this.w(this.fs.updateDoc(this.fs.doc(this.itemsCol, id), patch));
  }
  async deleteItem(id) { delete this.state.items[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.itemsCol, id))); }
  async bumpStat(list, name) {
    const { updateDoc, FieldPath, increment } = this.fs; const k = norm(name);
    this.w(updateDoc(this.metaRef, new FieldPath('stats', list, k), increment(1), new FieldPath('names', k), name));
  }
  async setLearned(name, cat) { this.w(this.fs.updateDoc(this.metaRef, new this.fs.FieldPath('learned', norm(name)), cat)); }
  async setOrder(list, order) { this.w(this.fs.updateDoc(this.metaRef, new this.fs.FieldPath('orders', list), order)); }
  async setWatch(watch) { this.w(this.fs.updateDoc(this.metaRef, { watch })); }
  async forgetStat(list, key) { this.w(this.fs.updateDoc(this.metaRef, new this.fs.FieldPath('stats', list, key), this.fs.deleteField())); }

  // Kalender. Das Feld "gcal" gehört dem Google-Sync und wird von der App nie überschrieben (merge).
  async putEvent(ev) {
    const { gcal, ...data } = clean(ev);
    this.state.events[ev.id] = { ...(this.state.events[ev.id] || {}), ...data }; this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.eventsCol, ev.id), data, { merge: true }));
  }
  // Schon mit Google synchronisierte Termine als gelöscht markieren, damit der Sync sie dort auch entfernt.
  async deleteEvent(ev) {
    const cur = this.state.events[ev.id] || ev;
    if (cur.gcal?.id) {
      cur.deleted = true; this.emit();
      this.w(this.fs.setDoc(this.fs.doc(this.eventsCol, ev.id), { deleted: true, updatedAt: Date.now() }, { merge: true }));
    } else {
      delete this.state.events[ev.id]; this.emit();
      this.w(this.fs.deleteDoc(this.fs.doc(this.eventsCol, ev.id)));
    }
  }

  // Pinnwand. merge: Herzchen anderer bleiben erhalten.
  async putNote(n) {
    const cur = this.state.notes[n.id] || {};
    this.state.notes[n.id] = { ...cur, ...clean(n), hearts: { ...(cur.hearts || {}), ...(n.hearts || {}) } }; this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.notesCol, n.id), clean(n), { merge: true }));
  }
  async deleteNote(id) { delete this.state.notes[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.notesCol, id))); }
  // Valentin-Bereich: ein Dokument pro Eintrag (Profil, U-Untersuchung, Impfung, Messung, Geschenkidee …)
  async putKid(doc) {
    const data = clean(doc);
    this.state.kid[doc.id] = { ...(this.state.kid[doc.id] || {}), ...data }; this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.kidCol, doc.id), data, { merge: true }));
  }
  async deleteKid(id) { delete this.state.kid[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.kidCol, id))); }
  // Rezepte & Wochenplan
  async putRecipe(r) {
    const data = clean(r); this.state.recipes[r.id] = { ...(this.state.recipes[r.id] || {}), ...data }; this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.recipesCol, r.id), data, { merge: true }));
  }
  async deleteRecipe(id) { delete this.state.recipes[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.recipesCol, id))); }
  async putMeal(m) {
    const data = clean(m); this.state.meals[m.id] = { ...(this.state.meals[m.id] || {}), ...data }; this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.mealsCol, m.id), data, { merge: true }));
  }
  async deleteMeal(id) { delete this.state.meals[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.mealsCol, id))); }
  async setMeta(key, value) { this.state.meta[key] = value; this.emit(); this.w(this.fs.updateDoc(this.metaRef, new this.fs.FieldPath(key), value)); }

  // Lokale Daten beim ersten Verbinden hochladen
  async importLocal(local) {
    for (const it of Object.values(local.items || {})) this.fs.setDoc(this.fs.doc(this.itemsCol, it.id), it);
    const m = local.meta || {};
    const { setDoc } = this.fs;
    setDoc(this.metaRef, { stats: m.stats || {}, names: m.names || {}, learned: m.learned || {}, orders: m.orders || {}, watch: m.watch || [] }, { merge: true });
  }
}

export function householdId() { return localStorage.getItem('ekl-household'); }
export function setHouseholdId(id) { localStorage.setItem('ekl-household', id); }
export function makeHouseholdId() {
  const a = new Uint8Array(20); crypto.getRandomValues(a);
  return Array.from(a, b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('').replace(/(.{5})(?!$)/g, '$1-');
}

export async function createStore() {
  const cfg = window.FIREBASE_CONFIG;
  if (cfg && cfg.apiKey) {
    let hid = householdId();
    const fresh = !hid;
    if (!hid) { hid = makeHouseholdId(); setHouseholdId(hid); }
    const s = new CloudStore(cfg, hid);
    try {
      await s.init();
      const local = JSON.parse(localStorage.getItem('ekl-local') || 'null');
      if (fresh && local && Object.keys(local.items || {}).length && !localStorage.getItem('ekl-imported')) {
        await s.importLocal(local); localStorage.setItem('ekl-imported', '1');
      }
      return s;
    } catch (e) {
      console.error('Cloud nicht verfügbar, nutze lokale Daten', e);
    }
  }
  const l = new LocalStore(); await l.init(); return l;
}
