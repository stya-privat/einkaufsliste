// Konto mit dem Haushaltsbuch verbinden (über die GitHub Action „Bank verbinden“ oder lokal).
//   MODE=banks  SEARCH="Kreissparkasse"             -> passende Banknamen auflisten
//   MODE=start  BANK="<Name aus der Liste>"          -> Freigabe-Link erzeugen (im Browser öffnen, bei der Bank bestätigen)
//   MODE=finish CODE="<Code>" ACCOUNT=giro [PICK=0]  -> Freigabe abschließen und Konto im Haushaltsbuch hinterlegen
// ACCOUNT ist die Konto-ID im Haushaltsbuch: giro, paypal, milesmore, amex (oder eigene)
import { firestore } from './lib/firestore-rest.mjs';
import { client } from './lib/enablebanking.mjs';

const env = process.env;
const eb = client({ appId: env.EB_APP_ID, privateKey: (env.EB_PRIVATE_KEY || '').replace(/\\n/g, '\n') });
const redirectUrl = env.REDIRECT_URL || 'https://stya-privat.github.io/einkaufsliste/haushalt.html';

if (env.MODE === 'banks') {
  const s = (env.SEARCH || '').toLowerCase();
  const list = (await eb.banks(env.COUNTRY || 'DE')).filter(b => !s || b.name.toLowerCase().includes(s));
  list.forEach(b => console.log(`• ${b.name}${b.psu_types ? ` (${b.psu_types.join(', ')})` : ''}${b.maximum_consent_validity ? `, Freigabe max. ${Math.round(b.maximum_consent_validity / 86400)} Tage` : ''}`));
  if (!list.length) console.log('Keine Bank gefunden. Anderen Suchbegriff probieren.');
} else if (env.MODE === 'start') {
  const r = await eb.startAuth({ bank: env.BANK, country: env.COUNTRY || 'DE', redirectUrl, state: 'eb-' + Date.now(), days: Number(env.DAYS || 180) });
  console.log('\nDiesen Link öffnen und bei der Bank freigeben:\n\n' + r.url + '\n\nDanach zeigt das Haushaltsbuch den Code an. Mit MODE=finish abschließen.');
} else if (env.MODE === 'finish') {
  const s = await eb.createSession(env.CODE);
  console.log('Konten in dieser Freigabe:');
  (s.accounts || []).forEach((a, i) => console.log(`  [${i}] ${a.name || ''} ${a.account_id?.iban || a.account_id?.other?.identification || ''} ${a.product || ''}`));
  const acc = (s.accounts || [])[Number(env.PICK || 0)];
  if (!acc) throw new Error('Kein Konto in der Freigabe.');
  if (!env.FINANCE_ID || !env.FIREBASE_SERVICE_ACCOUNT) { console.log('FINANCE_ID/FIREBASE_SERVICE_ACCOUNT fehlen, Konto-UID:', acc.uid); process.exit(0); }
  const db = await firestore(env.FIREBASE_SERVICE_ACCOUNT);
  const path = `finance/${env.FINANCE_ID}`;
  const meta = await db.get(path);
  const links = { ...(meta?.bank?.links || {}), [env.ACCOUNT]: { accountUid: acc.uid, sessionId: s.session_id, validUntil: s.access?.valid_until || null, bank: s.aspsp?.name || env.BANK || '', iban: (acc.account_id?.iban || '').replace(/^(.{4}).*(.{4})$/, '$1 …$2'), lastSync: null } };
  await db.commit([{ path, data: { bank: { ...(meta?.bank || {}), provider: 'enablebanking', links } }, merge: true }]);
  console.log(`✅ Verbunden: ${env.ACCOUNT} -> Konto [${env.PICK || 0}]. Der tägliche Abruf holt ab jetzt die Umsätze.`);
} else {
  console.log('MODE muss banks, start oder finish sein.');
}
