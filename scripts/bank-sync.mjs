// Täglicher Bankabruf: holt neue Umsätze aller verbundenen Konten über Enable Banking (PSD2),
// ordnet sie automatisch Kategorien zu und schreibt sie ins Haushaltsbuch (Firestore).
// Läuft als GitHub Action. Benötigte Secrets: FINANCE_ID, FIREBASE_SERVICE_ACCOUNT, EB_APP_ID, EB_PRIVATE_KEY
import { firestore } from './lib/firestore-rest.mjs';
import { client, toTx } from './lib/enablebanking.mjs';
import { txIdsFor } from '../finance/importers.js';
import { autoCategorize, matchAmazon } from '../finance/logic.js';

const { FINANCE_ID, FIREBASE_SERVICE_ACCOUNT, EB_APP_ID, EB_PRIVATE_KEY } = process.env;
if (!FINANCE_ID || !FIREBASE_SERVICE_ACCOUNT || !EB_APP_ID || !EB_PRIVATE_KEY) {
  console.log('Bankabruf ist noch nicht eingerichtet (Secrets fehlen). Nichts zu tun.');
  process.exit(0);
}
const db = await firestore(FIREBASE_SERVICE_ACCOUNT);
const eb = client({ appId: EB_APP_ID, privateKey: EB_PRIVATE_KEY.replace(/\\n/g, '\n') });
const base = `finance/${FINANCE_ID}`;
const meta = await db.get(base);
if (!meta) throw new Error('Haushaltsbuch nicht gefunden – FINANCE_ID prüfen.');
const links = meta.bank?.links || {};
if (!Object.keys(links).length) { console.log('Noch kein Konto verbunden.'); process.exit(0); }

const txMap = await db.list(`${base}/tx`);
const amazon = await db.list(`${base}/amazon`);
const writes = []; const newLinks = { ...links };
const day = (d) => d.toISOString().slice(0, 10);

for (const [accountId, link] of Object.entries(links)) {
  if (link.validUntil && new Date(link.validUntil) < new Date()) {
    console.log(`⚠️ ${accountId}: Freigabe abgelaufen am ${link.validUntil}. Bitte neu verbinden.`);
    newLinks[accountId] = { ...link, expired: true }; continue;
  }
  const from = link.lastSync ? new Date(new Date(link.lastSync) - 10 * 864e5) : new Date(Date.now() - 365 * 864e5);
  let raw;
  try { raw = await eb.transactions(link.accountUid, day(from)); }
  catch (e) { console.log(`⚠️ ${accountId}: ${e.message}`); newLinks[accountId] = { ...link, error: e.message.slice(0, 200) }; continue; }
  const txs = raw.map(toTx).filter(t => t.date && t.amount && !t.pending && (!t.currency || t.currency === 'EUR'));
  const ids = txIdsFor(accountId, txs);
  const existing = Object.values(txMap).filter(t => t.account === accountId);
  let added = 0;
  txs.forEach((t, i) => {
    if (txMap[ids[i]]) return;
    // schon per CSV importiert? (gleiches Konto, Datum, Betrag)
    const dup = existing.find(e => e.date === t.date && e.amount === t.amount && e.source === 'csv' && !e._matched);
    if (dup) { dup._matched = true; return; }
    const { extId, pending, currency, ...rest } = t;
    const tx = autoCategorize({ ...rest, id: ids[i], account: accountId, source: 'bank', importedAt: Date.now() }, meta);
    txMap[tx.id] = tx; added++;
    writes.push({ path: `${base}/tx/${tx.id}`, data: tx });
  });
  console.log(`✅ ${accountId}: ${txs.length} Umsätze abgerufen, ${added} neu.`);
  newLinks[accountId] = { ...link, lastSync: new Date().toISOString(), error: null, expired: false };
}

// Amazon-Buchungen mit Bestellungen abgleichen
for (const [id, patch] of matchAmazon({ meta, tx: txMap, amazon })) {
  writes.push({ path: `${base}/tx/${id}`, data: patch, merge: true });
}
writes.push({ path: base, data: { bank: { ...(meta.bank || {}), links: newLinks } }, merge: true });
await db.commit(writes);
console.log(`Fertig: ${writes.length - 1} Änderungen geschrieben.`);
