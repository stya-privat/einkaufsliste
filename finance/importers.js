// Import von Kontoauszügen (CSV verschiedener Banken, PayPal, Amex) und Amazon-Bestellverlauf.
// Reines ES-Modul, im Browser und in Node nutzbar (ZIP-Lesen braucht DecompressionStream).

// ---------- Text & CSV ----------
export function decodeBytes(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, ''); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function parseCSV(text, delim) {
  const lines = text.split(/\r?\n/);
  if (!delim) {
    const sample = lines.slice(0, 40).join('\n');
    const count = (c) => (sample.match(new RegExp(c === '\t' ? '\t' : '\\' + c, 'g')) || []).length;
    delim = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  }
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return { rows: rows.map(r => r.map(v => v.trim())).filter(r => r.some(v => v)), delim };
}

const nh = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9#*/]+/g, ' ').trim();

// Zahl: "1.234,56", "-12,30", "12.30", "1,234.56", "12,30 €", "12,30-" (Soll)
export function parseAmount(s, germanHint = true) {
  let v = String(s ?? '').replace(/[€\s]|EUR/gi, '').replace(/\u2212/g, '-');
  if (!v) return NaN;
  let neg = false;
  if (/-$/.test(v)) { neg = true; v = v.slice(0, -1); }
  if (/^\(.*\)$/.test(v)) { neg = true; v = v.slice(1, -1); }
  if (v.startsWith('+')) v = v.slice(1);
  if (v.startsWith('-')) { neg = !neg; v = v.slice(1); }
  const lc = v.lastIndexOf(','); const ld = v.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) v = lc > ld ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '');
  else if (lc >= 0) v = /,\d{3}$/.test(v) && !germanHint ? v.replace(/,/g, '') : v.replace(/\./g, '').replace(',', '.');
  else if (ld >= 0 && germanHint && /^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, '');
  const n = parseFloat(v);
  return isNaN(n) ? NaN : Math.round((neg ? -n : n) * 100) / 100;
}

// Datum -> 'YYYY-MM-DD'
export function parseDate(s) {
  const v = String(s || '').trim();
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = v.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

// ---------- Kontoauszüge ----------
const COLS = {
  date: ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'belegdatum', 'transaktionsdatum', 'date', 'transaction date', 'booking date', 'umsatztag'],
  amount: ['betrag', 'betrag eur', 'betrag (eur)', 'betrag ( )', 'betrag in eur', 'umsatz', 'umsatz in eur', 'brutto', 'amount', 'betrag euro'],
  debit: ['soll', 'belastung', 'ausgang'],
  credit: ['haben', 'gutschrift', 'eingang'],
  sh: ['soll/haben', 's/h', 'soll haben', ''],
  payeeOut: ['zahlungsempfaenger*in', 'zahlungsempfaenger', 'empfaenger'],
  payeeIn: ['zahlungspflichtige*r', 'zahlungspflichtiger', 'auftraggeber'],
  payee: ['beguenstigter/zahlungspflichtiger', 'name zahlungsbeteiligter', 'auftraggeber/empfaenger', 'auftraggeber/zahlungsempfaenger', 'auftraggeber / beguenstigter', 'empfaenger/auftraggeber', 'name', 'beschreibung', 'description', 'haendler', 'merchant', 'payee', 'gegenkonto name'],
  text: ['verwendungszweck', 'buchungstext', 'beschreibung', 'umsatzart', 'typ', 'artikelbezeichnung', 'transaktionsbeschreibung', 'details', 'vorgang', 'reference', 'buchungsdetails'],
  status: ['status', 'info'],
  currency: ['waehrung', 'currency'],
  id: ['transaktionscode', 'referenz', 'transaction id', 'belegnummer'],
};

function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const hs = rows[i].map(nh);
    const hasDate = hs.some(h => COLS.date.includes(h));
    const hasAmount = hs.some(h => COLS.amount.includes(h) || COLS.debit.includes(h));
    if (hasDate && hasAmount && rows[i].length >= 3) return i;
  }
  return -1;
}

function pick(hs, names, exclude = new Set()) {
  for (const n of names) { const i = hs.findIndex((h, j) => h === n && !exclude.has(j)); if (i >= 0) return i; }
  return -1;
}

export function detectFormat(headerRow) {
  const hs = headerRow.map(nh);
  if (hs.includes('karteninhaber') && hs.some(h => h.startsWith('konto'))) return 'amex';
  if (hs.includes('brutto') && hs.includes('typ') && hs.includes('zeitzone')) return 'paypal';
  if (hs.includes('brutto') && hs.includes('netto') && hs.includes('name')) return 'paypal';
  return 'bank';
}

// Liefert { format, txs: [{date, amount, payee, text, extId?}], skipped }
export function parseStatement(text, { format = 'auto' } = {}) {
  const { rows, delim } = parseCSV(text);
  const hi = findHeader(rows);
  if (hi < 0) throw new Error('Keine Kopfzeile mit Datum und Betrag gefunden. Ist das ein CSV-Umsatzexport?');
  const header = rows[hi]; const hs = header.map(nh);
  const fmt = format === 'auto' ? detectFormat(header) : format;
  const german = delim === ';';
  const used = new Set();
  const take = (names) => { const i = pick(hs, names, used); if (i >= 0) used.add(i); return i; };
  const c = {};
  c.date = take(COLS.date);
  c.amount = fmt === 'paypal' ? take(['brutto', 'betrag']) : take(COLS.amount);
  c.debit = c.amount < 0 ? take(COLS.debit) : -1;
  c.credit = c.amount < 0 ? take(COLS.credit) : -1;
  c.payeeOut = take(COLS.payeeOut); c.payeeIn = take(COLS.payeeIn);
  c.payee = take(COLS.payee);
  c.text = take(COLS.text);
  c.text2 = take(COLS.text);
  c.status = take(COLS.status);
  c.currency = take(COLS.currency);
  c.id = take(COLS.id);
  // Volksbank-Altformat: Spalte ohne Namen mit S/H direkt nach dem Umsatz
  c.sh = hs.findIndex((h, j) => (h === 'soll/haben' || h === 's/h') && !used.has(j));
  if (c.sh < 0 && c.amount >= 0 && hs[c.amount + 1] === '') c.sh = c.amount + 1;

  const txs = []; let skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    const date = parseDate(r[c.date]);
    let amount;
    if (c.amount >= 0) amount = parseAmount(r[c.amount], german || fmt === 'paypal');
    else {
      const d = parseAmount(r[c.debit], german); const k = parseAmount(r[c.credit], german);
      amount = (isNaN(k) ? 0 : Math.abs(k)) - (isNaN(d) ? 0 : Math.abs(d));
    }
    if (!date || isNaN(amount) || amount === 0) { skipped++; continue; }
    if (c.sh >= 0 && /^s/i.test(r[c.sh] || '')) amount = -Math.abs(amount);
    const status = nh(r[c.status]);
    if (/vorgemerkt|ausstehend|pending|storniert|abgelehnt/.test(status)) { skipped++; continue; }
    if (c.currency >= 0 && r[c.currency] && !/^(eur|€)?$/i.test(r[c.currency].trim())) { skipped++; continue; }
    let payee = (amount < 0 ? r[c.payeeOut] : r[c.payeeIn]) || r[c.payee] || r[c.payeeOut] || r[c.payeeIn] || '';
    let txt = [r[c.text], r[c.text2]].filter(Boolean).join(' · ');
    if (fmt === 'amex') amount = -amount; // Amex: Belastungen positiv
    if (fmt === 'paypal') {
      // Ohne Gegenüber sind es Bankabbuchungen/Umrechnungen: die zählen über das Girokonto bzw. gar nicht
      if (!String(r[c.payee] || '').trim()) { skipped++; continue; }
      payee = r[c.payee];
    }
    if (payee && txt.startsWith(payee)) txt = txt.slice(payee.length).replace(/^\s*·\s*/, '');
    txs.push({ date, amount, payee: payee.trim(), text: txt.trim(), extId: c.id >= 0 ? r[c.id] : undefined });
  }
  if (!txs.length) throw new Error('Keine Buchungen in der Datei gefunden.');
  return { format: fmt, txs, skipped };
}

// Stabile ID je Buchung (gleiche Buchung beim erneuten Import -> gleiche ID)
export function hashStr(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const ch = s.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
}
export function txIdsFor(account, txs) {
  const seen = {};
  return txs.map(t => {
    const base = t.extId ? `${account}|x|${t.extId}` : `${account}|${t.date}|${t.amount.toFixed(2)}|${(t.payee || '').toLowerCase()}|${(t.text || '').toLowerCase()}`;
    seen[base] = (seen[base] || 0) + 1;
    return 't' + hashStr(base + '|' + seen[base]);
  });
}

// ---------- Amazon ----------
const ACOLS = {
  order: ['order id', 'bestellnummer', 'order number'],
  date: ['order date', 'bestelldatum', 'datum'],
  title: ['product name', 'produktname', 'artikel', 'title', 'titel', 'artikelbezeichnung'],
  qty: ['quantity', 'menge', 'anzahl'],
  total: ['total owed', 'gesamtbetrag', 'betrag', 'item total', 'summe'],
  unit: ['unit price', 'einzelpreis', 'preis'],
  address: ['shipping address', 'lieferadresse', 'versandadresse', 'ship to'],
  status: ['order status', 'status', 'bestellstatus'],
  shipDate: ['ship date', 'versanddatum'],
  currency: ['currency', 'waehrung'],
  website: ['website'],
};

// Liefert Bestellungen: [{ id, date, total, address, items: [{ title, qty, price }], shipments: { 'YYYY-MM-DD': summe } }]
export function parseAmazonOrders(text) {
  const { rows } = parseCSV(text, text.split('\n')[0].includes(';') ? ';' : ',');
  const hi = rows.findIndex(r => r.map(nh).some(h => ACOLS.order.includes(h)));
  if (hi < 0) throw new Error('Keine Amazon-Bestellliste erkannt (Spalte „Order ID“ fehlt).');
  const hs = rows[hi].map(nh);
  const c = Object.fromEntries(Object.entries(ACOLS).map(([k, names]) => [k, pick(hs, names)]));
  const orders = new Map();
  for (const r of rows.slice(hi + 1)) {
    const id = r[c.order]; if (!id) continue;
    if (c.status >= 0 && /cancel|storn/i.test(r[c.status] || '')) continue;
    if (c.currency >= 0 && r[c.currency] && !/eur/i.test(r[c.currency])) continue;
    if (c.website >= 0 && r[c.website] && !/amazon\.de|amazon\.(com|fr|it|es|nl|at)|^$/i.test(r[c.website]) && /panda|whole/i.test(r[c.website])) continue;
    const qty = parseInt(r[c.qty], 10) || 1;
    let price = parseAmount(r[c.total], false);
    if (isNaN(price) || price === 0) price = (parseAmount(r[c.unit], false) || 0) * qty;
    const o = orders.get(id) || { id, date: parseDate(r[c.date]), total: 0, address: r[c.address] || '', items: [], shipments: {} };
    if (!o.address && r[c.address]) o.address = r[c.address];
    const sd = parseDate(r[c.shipDate]);
    o.items.push({ title: r[c.title] || 'Artikel', qty, price: Math.round(price * 100) / 100, ship: sd || '' });
    o.total = Math.round((o.total + price) * 100) / 100;
    if (sd) o.shipments[sd] = Math.round(((o.shipments[sd] || 0) + price) * 100) / 100;
    orders.set(id, o);
  }
  if (!orders.size) throw new Error('Keine Bestellungen in der Datei gefunden.');
  return [...orders.values()];
}

// ---------- ZIP (für den Amazon-Datenexport) ----------
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(out);
}

// Gibt alle Dateien zurück, deren Name auf test() passt: [{ name, bytes }]. Verschachtelte ZIPs werden mit durchsucht.
export async function readZip(buf, test, depth = 0) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gültige ZIP-Datei.');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true); const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true); const xlen = dv.getUint16(p + 30, true); const clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    const isZip = /\.zip$/i.test(name) && depth < 2;
    if (!test(name) && !isZip) continue;
    const lnlen = dv.getUint16(lho + 26, true); const lxlen = dv.getUint16(lho + 28, true);
    const data = b.subarray(lho + 30 + lnlen + lxlen, lho + 30 + lnlen + lxlen + csize);
    const bytes = method === 0 ? data : method === 8 ? await inflateRaw(data) : null;
    if (!bytes) continue;
    if (isZip) out.push(...await readZip(bytes, test, depth + 1));
    else out.push({ name, bytes });
  }
  return out;
}

export const isAmazonOrderCsv = (name) => /order.?history.*\.csv$|bestell.*\.csv$/i.test(name.split('/').pop()) && !/digital|return|refund|cart/i.test(name);
