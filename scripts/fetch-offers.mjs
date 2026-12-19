// Holt aktuelle Angebote (inoffizielle marktguru-API) für die Begriffe aus offers-config.json
// und schreibt sie nach offers.json. Läuft täglich per GitHub Action, Node 20+, keine Abhängigkeiten.
import { readFile, writeFile } from 'node:fs/promises';

const cfg = JSON.parse(await readFile(new URL('../offers-config.json', import.meta.url), 'utf8'));
const zip = process.env.OFFERS_ZIP || cfg.zip;
const UA = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
const clean = (s) => (s || '').replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
const norm = (s) => (s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');

async function getKeys() {
  const html = await (await fetch('https://www.marktguru.de/', { headers: UA })).text();
  const api = html.match(/"apiKey"\s*:\s*"([^"]+)"/); const client = html.match(/"clientKey"\s*:\s*"([^"]+)"/);
  if (!api || !client) throw new Error('marktguru-Schlüssel nicht gefunden');
  return { 'x-apikey': api[1], 'x-clientkey': client[1] };
}

const keys = await getKeys();
const retailerOk = (adv) => !/foodservice|grosshandel/i.test(adv.name) && cfg.retailers.some(r => norm(adv.name).includes(norm(r)) || norm(adv.uniqueName).includes(norm(r)));
const now = Date.now();
const byId = new Map(); let failed = 0;

for (const term of cfg.terms) {
  const url = new URL('https://api.marktguru.de/api/v1/offers/search');
  url.search = new URLSearchParams({ as: 'web', q: term, limit: '200', offset: '0', zipCode: zip }).toString();
  try {
    const r = await fetch(url, { headers: { ...UA, ...keys, accept: 'application/json' } });
    if (!r.ok) throw new Error(r.status);
    const { results = [] } = await r.json();
    for (const o of results) {
      const adv = (o.advertisers || []).find(retailerOk); if (!adv) continue;
      const v = (o.validityDates || [])[0] || {};
      if (v.to && new Date(v.to).getTime() < now) continue;
      if (byId.has(o.id)) continue;
      byId.set(o.id, {
        id: o.id,
        title: clean(o.product?.name || o.description || term),
        brand: clean(o.brand?.name),
        description: clean(o.description).slice(0, 160),
        price: o.price ?? null,
        oldPrice: o.oldPrice ?? null,
        retailer: adv.name,
        validFrom: v.from || null,
        validTo: v.to || null,
        image: `https://mg2de.b-cdn.net/api/v1/offers/${o.id}/images/default/0/small.jpg`,
        term,
      });
    }
  } catch (e) { failed++; console.warn('Fehler bei', term, e.message); }
  await new Promise(r => setTimeout(r, 400));
}

if (failed === cfg.terms.length) { console.error('Alle Abfragen fehlgeschlagen – offers.json bleibt unverändert.'); process.exit(1); }
const offers = [...byId.values()].sort((a, b) => a.retailer.localeCompare(b.retailer) || a.title.localeCompare(b.title));
await writeFile(new URL('../offers.json', import.meta.url), JSON.stringify({ generatedAt: new Date().toISOString(), zip, offers }) + '\n');
console.log(`${offers.length} Angebote gespeichert (${failed} Fehler).`);
