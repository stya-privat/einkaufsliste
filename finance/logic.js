// Auswertung: Monatsbudgets, Soll/Ist, Amazon-Abgleich. Reines ES-Modul.
import { CATEGORIES } from './data.js';
import { categorize, categorizeAmazonItem, addressMatches, normText } from './categorize.js';

export const monthOf = (date) => String(date || '').slice(0, 7);
export const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const round2 = (n) => Math.round(n * 100) / 100;

export function allCats(meta) {
  const hidden = new Set(meta.hiddenCats || []);
  return [...CATEGORIES, ...(meta.customCats || [])].map(c => ({ ...c, hidden: hidden.has(c.id) }));
}
export const catMap = (meta) => Object.fromEntries(allCats(meta).map(c => [c.id, c]));

export function budgetFor(meta, month, cat) {
  const o = meta.budgetMonths?.[month];
  if (o && o[cat] != null) return o[cat];
  return meta.budgets?.[cat] ?? 0;
}

// Teilbeträge einer Buchung: [{cat, amount}]
export function partsOf(tx) {
  if (tx.splits?.length) return tx.splits.map(s => ({ cat: s.cat, amount: s.amount }));
  return [{ cat: tx.cat || null, amount: tx.amount }];
}

export function summarize(state, month) {
  const cm = catMap(state.meta);
  const spent = {}; let income = 0; let out = 0; let uncategorized = 0; let uncategorizedSum = 0;
  for (const tx of Object.values(state.tx)) {
    if (monthOf(tx.date) !== month) continue;
    for (const p of partsOf(tx)) {
      const c = cm[p.cat];
      if (!c) { uncategorized++; uncategorizedSum += p.amount; continue; }
      if (c.kind === 'skip') continue;
      if (c.kind === 'in') { income += p.amount; continue; }
      spent[c.id] = (spent[c.id] || 0) - p.amount; // Ausgaben positiv, Erstattungen mindern
      out -= p.amount;
    }
  }
  const rows = allCats(state.meta).filter(c => c.kind === 'out').map(c => {
    const budget = budgetFor(state.meta, month, c.id); const s = round2(spent[c.id] || 0);
    return { ...c, budget, spent: s, left: round2(budget - s), ratio: budget > 0 ? s / budget : (s > 0 ? Infinity : 0) };
  }).filter(r => !r.hidden || r.spent);
  const budgetTotal = rows.reduce((a, r) => a + r.budget, 0);
  return { month, rows, income: round2(income), out: round2(out), budgetTotal: round2(budgetTotal), uncategorized, uncategorizedSum: round2(uncategorizedSum) };
}

// Anteil des Monats, der schon vergangen ist (für die Tempo-Markierung)
export function monthProgress(month, now = new Date()) {
  const [y, m] = month.split('-').map(Number);
  const start = new Date(y, m - 1, 1); const end = new Date(y, m, 1);
  if (now < start) return 0; if (now >= end) return 1;
  return (now - start) / (end - start);
}

// Status je Kategorie (Ampel mit Symbol + Text, nie nur Farbe)
export function statusOf(r, progress = 1) {
  if (r.budget <= 0 && r.spent <= 0) return { key: 'none', icon: '', label: '' };
  if (r.budget <= 0) return { key: 'over', icon: '▲', label: 'ohne Budget' };
  if (r.spent > r.budget) return { key: 'over', icon: '▲', label: 'drüber' };
  if (progress < 1 && r.spent / r.budget > Math.min(1, progress + 0.15) && r.spent / r.budget > 0.5) return { key: 'warn', icon: '●', label: 'schnell' };
  if (r.spent / r.budget >= 0.9) return { key: 'warn', icon: '●', label: 'fast voll' };
  return { key: 'ok', icon: '✓', label: 'im Rahmen' };
}

// ---------- Kategorisierung beim Import ----------
export function autoCategorize(tx, meta) {
  if (tx.manual) return tx;
  const r = categorize(tx, meta.rules || []);
  return { ...tx, cat: r?.cat || null, catBy: r?.by || null };
}

// ---------- Amazon ----------
const ORDER_RE = /\b(\d{3}-\d{7}-\d{7})\b/;
export const isAmazonTx = (tx) => { const t = normText(`${tx.payee} ${tx.text}`); return /amazon|amzn/.test(t) && !/prime|digital|audible|kindle unlimited|music/.test(t); };

export function prepareOrders(orders, meta) {
  return orders.map(o => ({
    ...o,
    ours: addressMatches(o.address, meta.amazonAddress),
    items: o.items.map(it => ({ ...it, cat: it.cat || categorizeAmazonItem(it.title, meta.amazonLearned) })),
  }));
}

function splitsFor(order, amount, shipDate) {
  // Artikel nach Kategorie bündeln und auf den Buchungsbetrag skalieren (Versand/Rabatte anteilig)
  let items = order.items;
  if (shipDate && order.shipments?.[shipDate] != null) {
    const sub = items.filter(i => i.ship === shipDate); if (sub.length) items = sub;
  }
  const by = {}; let sum = 0;
  for (const it of items) { by[it.cat] = (by[it.cat] || 0) + it.price; sum += it.price; }
  const entries = Object.entries(by);
  if (!sum || entries.length === 0) return [{ cat: 'sonstiges', amount }];
  const out = entries.map(([cat, v]) => ({ cat, amount: round2(amount * v / sum) }));
  const diff = round2(amount - out.reduce((a, s) => a + s.amount, 0));
  out[out.length - 1].amount = round2(out[out.length - 1].amount + diff);
  return out.filter(s => s.amount !== 0);
}

const dayDiff = (a, b) => Math.round((new Date(a) - new Date(b)) / 864e5);

// Findet für Amazon-Buchungen die passende Bestellung. Liefert [[txId, patch], ...]
export function matchAmazon(state) {
  const orders = Object.values(state.amazon);
  if (!orders.length) return [];
  const used = new Set(Object.values(state.tx).filter(t => t.amazonOrder).map(t => `${t.amazonOrder}|${t.amazonShip || ''}`));
  const patches = [];
  for (const tx of Object.values(state.tx)) {
    if (tx.amazonOrder || tx.manual || !isAmazonTx(tx)) continue;
    const amt = -tx.amount;
    let order = null; let ship = '';
    const m = `${tx.text} ${tx.payee}`.match(ORDER_RE);
    if (m) order = state.amazon[m[1]] || null;
    if (!order) {
      // gleiche Summe (ganze Bestellung oder eine Teillieferung), Buchung 0–14 Tage nach Bestellung
      const cands = [];
      for (const o of orders) {
        const d = dayDiff(tx.date, o.date); if (d < -1 || d > 14) continue;
        if (Math.abs(o.total - Math.abs(amt)) < 0.011 && !used.has(`${o.id}|`)) cands.push({ o, ship: '', d });
        for (const [sd, v] of Object.entries(o.shipments || {})) {
          if (Object.keys(o.shipments).length > 1 && Math.abs(v - Math.abs(amt)) < 0.011 && !used.has(`${o.id}|${sd}`)) cands.push({ o, ship: sd, d: Math.abs(dayDiff(tx.date, sd)) });
        }
      }
      cands.sort((a, b) => a.d - b.d);
      if (cands[0]) { order = cands[0].o; ship = cands[0].ship; }
    }
    if (!order) continue;
    used.add(`${order.id}|${ship}`);
    if (order.ours) {
      const splits = splitsFor(order, tx.amount, ship);
      patches.push([tx.id, splits.length > 1
        ? { amazonOrder: order.id, amazonShip: ship, splits, cat: 'amazon_split', catBy: 'amazon' }
        : { amazonOrder: order.id, amazonShip: ship, splits: null, cat: splits[0].cat, catBy: 'amazon' }]);
    } else {
      patches.push([tx.id, { amazonOrder: order.id, amazonShip: ship, splits: null, cat: 'fremd', catBy: 'amazon', note: tx.note || 'Amazon-Lieferung an andere Adresse' }]);
    }
  }
  return patches;
}

// Nach Änderung einer Artikel-Kategorie: verknüpfte Buchungen neu aufteilen
export function resplitForOrder(state, order) {
  return Object.values(state.tx).filter(t => t.amazonOrder === order.id && t.catBy === 'amazon' && order.ours).map(tx => {
    const splits = splitsFor(order, tx.amount, tx.amazonShip);
    return [tx.id, splits.length > 1 ? { splits, cat: 'amazon_split' } : { splits: null, cat: splits[0].cat }];
  });
}

// Budgetvorschlag: Durchschnitt der letzten n vollständigen Monate, auf 10 € gerundet
export function suggestBudgets(state, month, n = 3) {
  const sums = {};
  for (let i = 1; i <= n; i++) {
    const s = summarize(state, addMonths(month, -i));
    s.rows.forEach(r => { sums[r.id] = (sums[r.id] || 0) + r.spent; });
  }
  return Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, Math.ceil(v / n / 10) * 10]));
}
