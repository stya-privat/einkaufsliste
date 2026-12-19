// Automatische Zuordnung von Buchungen und Amazon-Artikeln zu Kategorien.
// Reines ES-Modul (Browser und Node).
import { BUILTIN_RULES, AMAZON_RULES } from './data.js';

// Kleinschreibung, Umlaute ausschreiben, Sonderzeichen vereinheitlichen
export function normText(s) {
  return ' ' + String(s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[\u00a0\s]+/g, ' ').trim() + ' ';
}

// Lange Begriffe auch in zusammengesetzten Wörtern (Kinderwagen), kurze nur am Wortanfang (atu ≠ Datum)
export function termMatches(text, term) {
  const t = normText(term).trim();
  if (!t) return false;
  if (t.length >= 6) return text.includes(t);
  let i = text.indexOf(t);
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(text[i - 1])) return true;
    i = text.indexOf(t, i + 1);
  }
  return false;
}

export const txText = (tx) => normText(`${tx.payee || ''} ${tx.text || ''}`);

// Eigene Regel: { id, pattern, cat, account?, dir? ('in'|'out') }
function userRuleMatches(rule, tx, text) {
  if (rule.account && rule.account !== tx.account) return false;
  if (rule.dir === 'in' && tx.amount < 0) return false;
  if (rule.dir === 'out' && tx.amount > 0) return false;
  return String(rule.pattern || '').split('|').some(p => p.trim() && termMatches(text, p));
}

// Liefert { cat, by } oder null. by: 'regel' (eigene) / 'auto' (eingebaut)
export function categorize(tx, userRules = []) {
  const text = txText(tx);
  for (const r of userRules) if (userRuleMatches(r, tx, text)) return { cat: r.cat, by: 'regel', rule: r.id };
  for (const r of BUILTIN_RULES) {
    if (r.dir === 'in' && tx.amount < 0) continue;
    if (r.any.some(term => termMatches(text, term))) return { cat: r.cat, by: 'auto' };
  }
  if (tx.amount > 0) return null; // unbekannte Eingänge lieber prüfen lassen
  return null;
}

// Vorschlag für eine neue eigene Regel aus einer Buchung: der Empfängername ohne Filial-/Belegnummern
export function rulePatternFor(tx) {
  let p = String(tx.payee || '').trim();
  if (!p) p = String(tx.text || '').trim().split(/\s{2,}|,|\//)[0];
  p = p.replace(/\b(gmbh|ag|se|kg|ohg|e\.?k\.?|co\.?|sagt danke|fil\.?|filiale)\b.*$/i, '')
    .replace(/[0-9]{3,}.*/, '').replace(/[*#].*$/, '').trim();
  return p.slice(0, 40);
}

export function categorizeAmazonItem(title, learned = {}) {
  const key = normText(title).trim();
  if (learned[key]) return learned[key];
  const text = normText(title);
  for (const r of AMAZON_RULES) if (r.any.some(term => termMatches(text, term))) return r.cat;
  return 'sonstiges';
}

// Adresse vergleichen: "Fürstenbergstr. 13, 72762 Reutlingen" passt zu "Fürstenbergstraße 13, Reutlingen"
export function normAddress(s) {
  return normText(s).replace(/strasse|str\./g, 'str').replace(/[^a-z0-9]+/g, ' ').trim();
}
export function addressMatches(shipTo, wanted) {
  if (!shipTo) return false;
  const a = normAddress(shipTo); const w = normAddress(wanted);
  // Alle Wörter der gewünschten Adresse müssen vorkommen (Hausnummer als ganzes Wort)
  return w.split(' ').filter(Boolean).every(part => /^\d+$/.test(part)
    ? new RegExp(`(^| )${part}( |[a-z]|$)`).test(a)
    : a.includes(part));
}
