// Datenhaltung Haushaltsbuch: lokal (nur dieses Gerät) oder geteilt über Firestore mit echtem E-Mail-Login.
import { DEFAULT_ACCOUNTS, DEFAULT_AMAZON_ADDRESS, CATEGORIES } from './data.js';

export const defaultMeta = () => ({
  name: 'Unser Haushaltsbuch',
  memberEmails: [],
  budgets: Object.fromEntries(CATEGORIES.filter(c => c.kind === 'out').map(c => [c.id, c.budget])),
  budgetMonths: {},
  rules: [],
  accounts: DEFAULT_ACCOUNTS,
  customCats: [],
  hiddenCats: [],
  amazonAddress: DEFAULT_AMAZON_ADDRESS,
  amazonLearned: {},
  bank: { provider: 'enablebanking', links: {} },
});
const withDefaults = (m) => { const d = defaultMeta(); return { ...d, ...m, bank: { ...d.bank, ...(m?.bank || {}) } }; };
const randomId = (n = 20) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''); };
const clean = (o) => JSON.parse(JSON.stringify(o)); // undefined-Felder entfernen (Firestore mag sie nicht)

class Base {
  constructor() { this.state = { meta: defaultMeta(), tx: {}, amazon: {} }; this.subs = new Set(); }
  subscribe(cb) { this.subs.add(cb); cb(this.state); return () => this.subs.delete(cb); }
  emit() { this.subs.forEach(cb => cb(this.state)); }
}

export class LocalFinance extends Base {
  constructor() {
    super(); this.mode = 'local'; this.status = 'nur dieses Gerät';
    const raw = JSON.parse(localStorage.getItem('hhb-local') || 'null');
    if (raw) this.state = { tx: raw.tx || {}, amazon: raw.amazon || {}, meta: withDefaults(raw.meta) };
  }
  async init() { this.ready = true; this.emit(); }
  save() { localStorage.setItem('hhb-local', JSON.stringify(this.state)); this.emit(); }
  async setMeta(patch) { Object.assign(this.state.meta, clean(patch)); this.save(); }
  async putTxs(list) { list.forEach(t => { this.state.tx[t.id] = clean(t); }); this.save(); }
  async updateTx(id, patch) { if (this.state.tx[id]) Object.assign(this.state.tx[id], clean(patch)); this.save(); }
  async updateTxs(patches) { patches.forEach(([id, p]) => { if (this.state.tx[id]) Object.assign(this.state.tx[id], clean(p)); }); this.save(); }
  async deleteTx(id) { delete this.state.tx[id]; this.save(); }
  async putAmazon(list) { list.forEach(o => { this.state.amazon[o.id] = clean(o); }); this.save(); }
  async updateAmazon(id, patch) { if (this.state.amazon[id]) Object.assign(this.state.amazon[id], clean(patch)); this.save(); }
  exportAll() { return clean(this.state); }
}

export class CloudFinance extends Base {
  constructor(config) { super(); this.mode = 'cloud'; this.config = config; this.status = 'verbinde…'; }

  async boot() {
    const appMod = await import('../vendor/firebase-app.js');
    this.A = await import('../vendor/firebase-auth.js');
    this.fs = await import('../vendor/firebase-firestore.js');
    // Eigene Firebase-App-Instanz: getrennte Anmeldung von der Einkaufsliste (die nutzt anonyme Anmeldung)
    this.app = appMod.getApps().find(a => a.name === 'finance') || appMod.initializeApp(this.config, 'finance');
    this.auth = this.A.getAuth(this.app);
    await this.auth.authStateReady();
    try { this.db = this.fs.initializeFirestore(this.app, { localCache: this.fs.persistentLocalCache({ tabManager: this.fs.persistentMultipleTabManager() }) }); }
    catch { this.db = this.fs.getFirestore(this.app); }
    return this.user();
  }
  user() { const u = this.auth?.currentUser; return u && !u.isAnonymous ? u : null; }
  email() { return (this.user()?.email || '').toLowerCase(); }

  async signIn(email, pw) { await this.A.signInWithEmailAndPassword(this.auth, email.trim(), pw); }
  async signUp(email, pw) {
    const cred = await this.A.createUserWithEmailAndPassword(this.auth, email.trim(), pw);
    await this.A.sendEmailVerification(cred.user, { url: location.href.split('#')[0] }).catch(() => this.A.sendEmailVerification(cred.user));
  }
  async resendVerification() { await this.A.sendEmailVerification(this.auth.currentUser); }
  async resetPassword(email) { await this.A.sendPasswordResetEmail(this.auth, email.trim()); }
  async reloadUser() { await this.auth.currentUser?.reload(); await this.auth.currentUser?.getIdToken(true); return this.user(); }
  async signOut() { this.unsubs?.forEach(u => u()); await this.A.signOut(this.auth); localStorage.removeItem('hhb-fid'); }

  // Haushaltsbuch dieses Nutzers suchen (über einen Verweis je E-Mail-Adresse)
  async findBook() {
    const { doc, getDoc } = this.fs;
    const cached = localStorage.getItem('hhb-fid');
    if (cached) return cached;
    const snap = await getDoc(doc(this.db, 'financeIndex', this.email()));
    const fid = snap.exists() ? snap.data().fid : null;
    if (fid) localStorage.setItem('hhb-fid', fid);
    return fid;
  }
  async createBook() {
    const { doc, setDoc, serverTimestamp } = this.fs;
    const fid = randomId();
    const meta = { ...defaultMeta(), memberEmails: [this.email()], createdAt: serverTimestamp(), createdBy: this.email() };
    await setDoc(doc(this.db, 'finance', fid), meta);
    await setDoc(doc(this.db, 'financeIndex', this.email()), { fid });
    localStorage.setItem('hhb-fid', fid);
    // Daten aus dem Ausprobier-Modus mitnehmen
    const local = JSON.parse(localStorage.getItem('hhb-local') || 'null');
    if (local) {
      await this.open(fid);
      const { memberEmails, ...m } = local.meta || {};
      await this.setMeta(m);
      await this.putTxs(Object.values(local.tx || {}));
      await this.putAmazon(Object.values(local.amazon || {}));
    }
    return fid;
  }
  async invite(email) {
    const e = email.trim().toLowerCase(); if (!e.includes('@')) throw new Error('Ungültige E-Mail-Adresse');
    const { doc, setDoc, updateDoc, arrayUnion } = this.fs;
    await updateDoc(this.metaRef, { memberEmails: arrayUnion(e) });
    await setDoc(doc(this.db, 'financeIndex', e), { fid: this.fid });
  }
  async removeMember(email) {
    const { doc, updateDoc, deleteDoc, arrayRemove } = this.fs;
    await updateDoc(this.metaRef, { memberEmails: arrayRemove(email) });
    await deleteDoc(doc(this.db, 'financeIndex', email)).catch(() => {});
  }

  async open(fid) {
    if (this.fid === fid) return;
    const { doc, collection, onSnapshot } = this.fs;
    this.fid = fid;
    this.metaRef = doc(this.db, 'finance', fid);
    this.txCol = collection(this.db, 'finance', fid, 'tx');
    this.amzCol = collection(this.db, 'finance', fid, 'amazon');
    this.unsubs = [
      onSnapshot(this.metaRef, (s) => { this.state.meta = withDefaults(s.data() || {}); this.emit(); }, (e) => this.fail(e)),
      onSnapshot(this.txCol, { includeMetadataChanges: true }, (qs) => {
        const tx = {}; qs.forEach(d => { tx[d.id] = { ...d.data(), id: d.id }; });
        this.state.tx = tx; this.status = qs.metadata.fromCache ? 'offline' : (qs.metadata.hasPendingWrites ? 'synchronisiere…' : 'synchron');
        this.ready = true; this.emit();
      }, (e) => this.fail(e)),
      onSnapshot(this.amzCol, (qs) => { const a = {}; qs.forEach(d => { a[d.id] = { ...d.data(), id: d.id }; }); this.state.amazon = a; this.emit(); }, (e) => this.fail(e)),
    ];
  }
  fail(e) { console.error(e); this.status = 'Fehler: ' + (e.code || e.message); this.emit(); }
  w(p) { p.catch(e => this.fail(e)); }

  async batched(ops) {
    // Firestore erlaubt max. 500 Schreibvorgänge pro Batch. Nicht abwarten: offline landen sie in der Warteschlange.
    const { writeBatch } = this.fs;
    for (let i = 0; i < ops.length; i += 400) {
      const b = writeBatch(this.db);
      ops.slice(i, i + 400).forEach(fn => fn(b));
      this.w(b.commit());
    }
  }
  async setMeta(patch) {
    Object.assign(this.state.meta, clean(patch)); this.emit();
    this.w(this.fs.setDoc(this.metaRef, clean(patch), { merge: true }));
  }
  async putTxs(list) {
    list.forEach(t => { this.state.tx[t.id] = t; }); this.emit();
    await this.batched(list.map(t => (b) => b.set(this.fs.doc(this.txCol, t.id), clean(t))));
  }
  async updateTx(id, patch) { return this.updateTxs([[id, patch]]); }
  async updateTxs(patches) {
    patches.forEach(([id, p]) => { if (this.state.tx[id]) Object.assign(this.state.tx[id], p); }); this.emit();
    await this.batched(patches.map(([id, p]) => (b) => b.set(this.fs.doc(this.txCol, id), clean(p), { merge: true })));
  }
  async deleteTx(id) { delete this.state.tx[id]; this.emit(); this.w(this.fs.deleteDoc(this.fs.doc(this.txCol, id))); }
  async putAmazon(list) {
    list.forEach(o => { this.state.amazon[o.id] = o; }); this.emit();
    await this.batched(list.map(o => (b) => b.set(this.fs.doc(this.amzCol, o.id), clean(o))));
  }
  async updateAmazon(id, patch) {
    if (this.state.amazon[id]) Object.assign(this.state.amazon[id], patch); this.emit();
    this.w(this.fs.setDoc(this.fs.doc(this.amzCol, id), clean(patch), { merge: true }));
  }
  exportAll() { return clean(this.state); }
}
