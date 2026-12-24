import { CATEGORIES, LISTS, CATALOG, defaultSuggestions, norm, guessCategory, emojiFor, catalogEntry } from './catalog.js';
import { createStore, newId, householdId, setHouseholdId } from './store.js';
import { renderCalendar, calendarTabs } from './calendar.js';
import { renderFamily, familyTabs, familyBadge, editBirthday } from './family.js';
import { renderValentin, valentinTabs } from './valentin.js';
import { renderRecipes, recipeTabs } from './recipes.js';
import { inAppModule, renderModuleNav } from './modules.js';

// Bereiche der Familien-App: siehe modules.js
let mod = localStorage.getItem('ekl-module') || 'einkauf';
if (!inAppModule(mod)) mod = 'einkauf';

// ---------- Helfer ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), 2200); };
const euro = (n) => n == null ? '' : n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const fmtDate = (s) => { try { return new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }); } catch { return ''; } };

// ---------- Zustand ----------
let store; let S = { items: {}, events: {}, notes: {}, kid: {}, recipes: {}, meals: {}, meta: { stats: {}, names: {}, learned: {}, orders: {}, watch: [] } };
let tab = localStorage.getItem('ekl-tab') || 'discounter';
let query = ''; let inputFocused = false; let showDone = false;
let offers = null; let offerFilter = 'fav'; let offerSearch = '';
const me = () => localStorage.getItem('ekl-name') || '';

// ---------- Einladung per Link ----------
const join = new URLSearchParams(location.hash.slice(1)).get('join');
if (join) {
  history.replaceState(null, '', location.pathname);
  if (join !== householdId() && confirm('Der gemeinsamen Einkaufsliste beitreten?')) {
    setHouseholdId(join); localStorage.setItem('ekl-imported', '1');
  }
}

// ---------- Listen-Logik ----------
const orderFor = (list) => {
  const o = S.meta.orders?.[list];
  const base = (LISTS[list] || LISTS.supermarkt).order;
  if (!o) return base;
  return [...o.filter(c => CATEGORIES[c]), ...base.filter(c => !o.includes(c))];
};
// Lebensmittel ohne Ladenwahl stehen in 'lebensmittel' und erscheinen bei Aldi & Co. UND Rewe & Co.
// (ein Eintrag, also einmal abhaken reicht). Mit Ladenwahl stehen sie direkt in 'discounter' bzw. 'supermarkt'.
const SHARED = 'lebensmittel';
const FOOD = ['discounter', 'supermarkt'];
const itemsOf = (view) => Object.values(S.items).filter(i => i.list === view || (FOOD.includes(view) && i.list === SHARED));
const listsForStats = (view) => FOOD.includes(view) || view === SHARED ? [SHARED, ...FOOD] : [view];

function frequentFor(list, limit = 30) {
  const st = {};
  listsForStats(list).forEach(l => Object.entries(S.meta.stats?.[l] || {}).forEach(([k, n]) => { st[k] = (st[k] || 0) + n; }));
  return Object.entries(st).sort((a, b) => b[1] - a[1]).slice(0, limit)
    .map(([k, n]) => ({ name: S.meta.names?.[k] || k, count: n, key: k }));
}

function suggestionsFor(list) {
  const open = new Set(itemsOf(list).filter(i => !i.done).map(i => norm(i.name)));
  const out = []; const seen = new Set();
  const push = (name, count = 0) => { const k = norm(name); if (open.has(k) || seen.has(k)) return; seen.add(k); out.push({ name, count }); };
  frequentFor(list).forEach(f => push(f.name, f.count));
  // zuletzt erledigte Artikel
  itemsOf(list).filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).forEach(i => push(i.name));
  defaultSuggestions(FOOD.includes(list) ? 'food' : list).forEach(c => push(c.name));
  return out.slice(0, 32);
}

function searchMatches(list, q) {
  const n = norm(q); if (!n) return [];
  const names = new Map();
  Object.entries(S.meta.stats || {}).forEach(([l, st]) => Object.entries(st).forEach(([k, c]) => {
    const name = S.meta.names?.[k] || k; const prev = names.get(k);
    names.set(k, { name, score: (prev?.score || 0) + c * (l === list ? 3 : 1) });
  }));
  CATALOG.forEach(c => { const k = norm(c.name); if (!names.has(k)) names.set(k, { name: c.name, score: 0 }); });
  return [...names.entries()].filter(([k]) => k.includes(n))
    .sort((a, b) => (b[0].startsWith(n) - a[0].startsWith(n)) || (b[1].score - a[1].score) || a[0].length - b[0].length)
    .slice(0, 12).map(([, v]) => v.name);
}

// Menge: "2 Milch", "Milch 2", "500g Hack", "Milch 1,5 l" -> {name, qty, unit}
const UNITS = ['Stk', 'g', 'kg', 'ml', 'l', 'Pck', 'Fl', 'Dose'];
const UNIT_ALIASES = { x: '', stk: 'Stk', st: 'Stk', stück: 'Stk', g: 'g', gr: 'g', kg: 'kg', l: 'l', ml: 'ml', pck: 'Pck', pk: 'Pck', packung: 'Pck', fl: 'Fl', flasche: 'Fl', flaschen: 'Fl', dose: 'Dose', dosen: 'Dose' };
const Q = '(\\d+(?:[.,]\\d+)?)\\s*(x|stk|st|stück|g|gr|kg|l|ml|pck|pk|packung|fl|flaschen?|dosen?)?\\.?';
function parseInput(raw) {
  let s = raw.trim(); let qty = 0; let unit = '';
  let m = s.match(new RegExp('^' + Q + '\\s+(.+)$', 'i'));
  if (m) { qty = parseFloat(m[1].replace(',', '.')); unit = UNIT_ALIASES[(m[2] || '').toLowerCase()] || ''; s = m[3]; }
  else if ((m = s.match(new RegExp('^(.+?)\\s+' + Q + '$', 'i')))) { s = m[1]; qty = parseFloat(m[2].replace(',', '.')); unit = UNIT_ALIASES[(m[3] || '').toLowerCase()] || ''; }
  const cat = catalogEntry(s); if (cat) s = cat.name;
  return { name: s.charAt(0).toUpperCase() + s.slice(1), qty, unit };
}
const fmtQty = (it) => {
  if (!it.qty || (it.qty === 1 && !it.unit)) return '';
  const n = String(it.qty).replace('.', ',');
  return it.unit ? `${n} ${it.unit}` : `${n}×`;
};

// Mehrere Artikel auf einmal (z. B. Zutaten aus Rezepten): [{ name, qty, unit, note }]
async function addItems(list, items) {
  for (const it of items) await addToList(list, it, { quiet: true });
}

async function addToList(list, raw, { quiet = false } = {}) {
  const parsed = typeof raw === 'string' ? parseInput(raw) : { ...raw, name: catalogEntry(raw.name)?.name || raw.name };
  const { name, qty, unit } = parsed; const note = parsed.note || ''; if (!name) return;
  const pool = list === SHARED ? Object.values(S.items).filter(i => i.list === SHARED || FOOD.includes(i.list)) : itemsOf(list);
  const existing = pool.find(i => norm(i.name) === norm(name) && !i.done) || pool.find(i => norm(i.name) === norm(name));
  if (existing && !existing.done) {
    // schon auf der Liste: Menge erhöhen statt doppelt eintragen
    const sameUnit = (existing.unit || '') === unit;
    const nq = sameUnit ? (existing.qty || 1) + (qty || 1) : (qty || existing.qty || 1);
    await store.updateItem(existing.id, { qty: nq, unit: sameUnit ? existing.unit || '' : unit, ...(note ? { note: [existing.note, note].filter(Boolean).join(' + ') } : {}) });
    if (!quiet) toast(`${name}: ${fmtQty({ qty: nq, unit }) || nq + '×'}`);
    return;
  }
  if (existing) await store.updateItem(existing.id, { done: false, doneAt: null, qty: qty || 1, unit, note, by: me(), list });
  else {
    const cat = guessCategory(name, S.meta.learned);
    await store.addItem({ id: newId(), list, name, qty: qty || 1, unit, note, cat, done: false, by: me(), createdAt: Date.now() });
  }
  if (!quiet) { store.bumpStat(list, name).catch(console.error); toast(`${name} hinzugefügt`); }
}

// ---------- Angebote ----------
async function loadOffers() {
  try {
    const r = await fetch('offers.json?t=' + Math.floor(Date.now() / 600000), { cache: 'no-store' });
    offers = r.ok ? await r.json() : { offers: [] }; offers._loaded = Date.now();
  } catch { offers = { offers: [] }; }
  render();
}
const listForRetailer = (ret) => Object.entries(LISTS).find(([, l]) => l.retailers.some(r => norm(ret).includes(norm(r))))?.[0];

function watchTerms() {
  const terms = new Map();
  [...DEFAULT_WATCH, ...(S.meta.watch || [])].forEach(t => terms.set(norm(t), t));
  // Häufigste Artikel aus allen Listen automatisch beobachten
  const all = {};
  Object.values(S.meta.stats || {}).forEach(st => Object.entries(st).forEach(([k, c]) => { all[k] = (all[k] || 0) + c; }));
  Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 30)
    .forEach(([k]) => { if (!terms.has(k)) terms.set(k, S.meta.names?.[k] || k); });
  return [...terms.entries()].filter(([k]) => k.length >= 3);
}
// Eure Lieblingsmärkte (Reihenfolge = Priorität) und Protein-/Milchprodukte, die euch besonders wichtig sind
const FAV_RETAILERS = ['aldi', 'kaufland', 'rewe', 'lidl'];
const retailerRank = (ret) => { const n = norm(ret); const i = FAV_RETAILERS.findIndex(r => n.includes(r)); return i < 0 ? 99 : i; };
const isFavRetailer = (ret) => retailerRank(ret) < 99;
// Nur Titel/Marke prüfen: Beschreibungen erwähnen Milch zu oft (Vollmilchschokolade, Käse aus Milch …)
const PROTEIN_RE = /protein|eiweiss|high pro|muellermilch|skyr|magerquark/;
const MILK_RE = /(^| )(h )?milch$|vollmilch|frischmilch|weidemilch|fettarme milch|haltbare milch|bio milch|h milch|milchdrink|kakaotrunk|mueller milch/;
const NOT_MILK_RE = /schoko|riegel|reis|maeuse|kaese|pulver|broetchen|kondens|kokos|schnitte|kuvert|( |^)eis|creme|kakao trunk pulver/;
const isProtein = (o) => {
  const t = norm(`${o.brand || ''} ${o.title}`);
  return PROTEIN_RE.test(t) || (MILK_RE.test(t) && !NOT_MILK_RE.test(t));
};
const DEFAULT_WATCH = ['Müllermilch', 'Protein', 'Milch', 'Skyr'];
const byPreference = (a, b) => retailerRank(a.retailer) - retailerRank(b.retailer) || (a.price ?? 0) - (b.price ?? 0);
const offerText = (o) => norm(`${o.title} ${o.brand || ''} ${o.description || ''}`);
function matchTerm(o, termKey) {
  const t = offerText(o);
  // lange Begriffe auch in zusammengesetzten Wörtern finden (Milch -> Vollmilch), kurze nur am Wortanfang (Eis ≠ Reis)
  if (termKey.length >= 5) return t.includes(termKey);
  return new RegExp(`(^| )${termKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t);
}
function matchedOffers() {
  if (!offers?.offers?.length) return [];
  const terms = watchTerms(); const out = [];
  for (const o of offers.offers) {
    const hit = terms.find(([k]) => matchTerm(o, k));
    if (hit) out.push({ ...o, matched: hit[1] });
  }
  return out.sort((a, b) => (isProtein(b) - isProtein(a)) || retailerRank(a.retailer) - retailerRank(b.retailer) || a.matched.localeCompare(b.matched) || a.price - b.price);
}
function offerKeysForList(list) {
  // Artikel auf der Liste, die gerade bei einem passenden Händler im Angebot sind
  if (!offers?.offers?.length) return new Map();
  const res = new Map();
  for (const it of itemsOf(list)) {
    const k = norm(it.name); if (k.length < 3) continue;
    const o = offers.offers.find(o => listForRetailer(o.retailer) === list && matchTerm(o, k));
    if (o) res.set(it.id, o);
  }
  return res;
}
const seenOffers = () => new Set(JSON.parse(localStorage.getItem('ekl-seen-offers') || '[]'));
function newOfferCount() { const seen = seenOffers(); return matchedOffers().filter(o => isFavRetailer(o.retailer) && !seen.has(String(o.id))).length; }

// ---------- Rendering ----------
function renderModules() {
  renderModuleNav($('#modules'), mod, {
    badges: { familie: familyBadge(S, me()) },
    onSelect: (id) => { if (mod === id) return; mod = id; localStorage.setItem('ekl-module', mod); render(); window.scrollTo(0, 0); },
  });
  $('#btnCards').classList.toggle('hidden', mod !== 'einkauf');
}

function renderTabs() {
  const nav = $('#tabbar'); nav.replaceChildren();
  const subTabs = { kalender: () => calendarTabs(calCtx()), familie: () => familyTabs(calCtx()), valentin: () => valentinTabs(calCtx()), rezepte: () => recipeTabs(rzCtx()) }[mod];
  if (subTabs) {
    for (const t of subTabs()) nav.append(h('button', { class: 'tab' + (t.active ? ' active' : ''), onclick: t.onclick },
      h('span', { class: 'tab-icon' }, t.icon, t.badge ? h('span', { class: 'badge' + (t.hot || mod === 'valentin' ? ' hot' : '') }, t.badge) : null), h('span', { class: 'tab-label' }, t.name)));
    return;
  }
  const tabs = [...Object.entries(LISTS).map(([id, l]) => ({ id, icon: l.icon, name: l.name, badge: itemsOf(id).filter(i => !i.done).length })),
    { id: 'angebote', icon: '🏷️', name: 'Angebote', badge: newOfferCount(), hot: true }];
  for (const t of tabs) {
    nav.append(h('button', { class: 'tab' + (tab === t.id ? ' active' : ''), onclick: () => { tab = t.id; localStorage.setItem('ekl-tab', tab); query = ''; showDone = false; render(); window.scrollTo(0, 0); } },
      h('span', { class: 'tab-icon' }, t.icon, t.badge ? h('span', { class: 'badge' + (t.hot ? ' hot' : '') }, t.badge > 99 ? '99+' : t.badge) : null),
      h('span', { class: 'tab-label' }, t.name)));
  }
}

function renderList(list) {
  const L = LISTS[list];
  $('#title').textContent = L.name;
  const view = $('#view'); view.replaceChildren();

  // Oben: Hinzufügen-Button, darunter nur die Einkaufsliste. Eingabe & Vorschläge im Pop-up.
  view.append(h('button', { class: 'add-open', onclick: () => openAddSheet(list) }, h('span', { class: 'add-plus' }, '＋'), 'Artikel hinzufügen'));

  // Liste nach Kategorien
  const open = itemsOf(list).filter(i => !i.done);
  const done = itemsOf(list).filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const onOffer = offerKeysForList(list);
  const box = h('div', { id: 'items' });
  if (!open.length) box.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, L.icon), h('div', {}, 'Die Liste ist leer.'), h('div', { class: 'muted small' }, 'Tippe oben auf „Artikel hinzufügen“.')));
  for (const cat of orderFor(list)) {
    const its = open.filter(i => (CATEGORIES[i.cat] ? i.cat : 'sonstiges') === cat).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    if (!its.length) continue;
    box.append(h('div', { class: 'cat-head' }, h('span', {}, CATEGORIES[cat].icon), ' ', CATEGORIES[cat].name, h('span', { class: 'muted' }, ` · ${its.length}`)));
    const grid = h('div', { class: 'tiles' });
    for (const it of its) grid.append(itemTile(it, onOffer.get(it.id)));
    box.append(grid);
  }
  if (done.length) {
    box.append(h('div', { class: 'done-head' },
      h('button', { class: 'link', onclick: () => { showDone = !showDone; render(); } }, `${showDone ? '▾' : '▸'} Erledigt (${done.length})`),
      showDone ? h('button', { class: 'link danger', onclick: async () => { if (confirm('Alle erledigten Artikel entfernen?')) for (const d of done) await store.deleteItem(d.id); } }, 'Alle entfernen') : null));
    if (showDone) {
      const g = h('div', { class: 'tiles done' });
      done.forEach(it => g.append(h('button', { class: 'tile done', onclick: () => store.updateItem(it.id, { done: false, doneAt: null }) },
        h('span', { class: 'tile-emoji' }, emojiFor(it.name, it.cat)), h('span', { class: 'tile-name' }, it.name))));
      box.append(g);
    }
  }
  view.append(box);
}

function itemTile(it, offer) {
  let pressT; let long = false;
  const tile = h('button', { class: 'tile' },
    h('span', { class: 'tile-emoji' }, emojiFor(it.name, it.cat)),
    h('span', { class: 'tile-name' }, it.name),
    fmtQty(it) ? h('span', { class: 'tile-qty' }, fmtQty(it)) : null,
    it.note || it.spec ? h('span', { class: 'tile-spec' }, it.note || it.spec) : null,
    offer ? h('span', { class: 'tile-offer', title: `${offer.retailer}: ${euro(offer.price)}` }, `🏷️ ${euro(offer.price)}`) : null,
    FOOD.includes(it.list) ? h('span', { class: 'tile-only' }, 'nur hier') : null,
    it.by && it.by !== me() ? h('span', { class: 'tile-by' }, it.by.slice(0, 1).toUpperCase()) : null);
  // Tippen = erledigt, lange drücken = bearbeiten
  tile.addEventListener('pointerdown', () => { long = false; pressT = setTimeout(() => { long = true; editItem(it); }, 500); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => tile.addEventListener(ev, () => clearTimeout(pressT)));
  tile.addEventListener('contextmenu', (e) => e.preventDefault());
  tile.addEventListener('click', () => { if (long) return; store.updateItem(it.id, { done: true, doneAt: Date.now() }); toast(`${it.name} ✓`); });
  return tile;
}

function openAddSheet(view) {
  const isFood = FOOD.includes(view);
  let target = isFood ? SHARED : view; let q = '';
  const where = h('div', { class: 'chips flush' });
  const drawWhere = () => where.replaceChildren(...[[SHARED, 'Egal wo'], ['discounter', `nur ${LISTS.discounter.name}`], ['supermarkt', `nur ${LISTS.supermarkt.name}`]]
    .map(([id, label]) => h('button', { class: 'chip' + (target === id ? ' on' : ''), onmousedown: (e) => e.preventDefault(), onclick: () => { target = id; drawWhere(); } }, label)));
  if (isFood) drawWhere();
  const input = h('input', { id: 'addInput', type: 'text', placeholder: 'Was brauchst du? z. B. 2 Milch', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'done' });
  const box = h('div', { class: 'add-sugg' });
  const add = async (v) => { q = ''; input.value = ''; await addToList(target, v); draw(); };
  const draw = () => {
    box.replaceChildren();
    if (q.trim()) {
      const parsed = parseInput(q);
      const matches = searchMatches(view, parsed.name);
      const g = h('div', { class: 'chips flush' });
      if (!matches.some(m => norm(m) === norm(parsed.name))) g.append(h('button', { class: 'chip add', onmousedown: (e) => e.preventDefault(), onclick: () => add(q) }, `＋ „${parsed.name}“${fmtQty(parsed) ? ' · ' + fmtQty(parsed) : ''}`));
      matches.forEach(m => g.append(h('button', { class: 'chip', onmousedown: (e) => e.preventDefault(), onclick: () => add(fmtQty(parsed) ? `${fmtQty(parsed).replace('×', '')} ${m}` : m) }, emojiFor(m, guessCategory(m, S.meta.learned)) + ' ' + m)));
      box.append(g); return;
    }
    const sugg = suggestionsFor(view);
    if (!sugg.length) return;
    box.append(h('div', { class: 'sugg-head muted small' }, sugg.some(x => x.count) ? 'Häufig gekauft' : 'Vorschläge'));
    const g = h('div', { class: 'sugg open' });
    sugg.forEach(x => g.append(h('button', { class: 'sugg-tile', onmousedown: (e) => e.preventDefault(), onclick: () => add(x.name) },
      h('span', { class: 'tile-emoji' }, emojiFor(x.name, guessCategory(x.name, S.meta.learned))), h('span', { class: 'tile-name' }, x.name))));
    box.append(g);
  };
  input.addEventListener('input', () => { q = input.value; draw(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && input.value.trim()) add(input.value); });
  openSheet(h('div', { class: 'add-sheet' },
    h('div', { class: 'row space' }, h('h2', {}, 'Hinzufügen'), h('button', { class: 'btn sm primary', onclick: closeSheet }, 'Fertig')),
    isFood ? h('div', { class: 'muted small' }, 'Wo kaufen? „Egal wo“ steht auf beiden Listen und wird überall abgehakt.') : null,
    isFood ? where : null,
    h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '＋'), input,
      h('button', { class: 'clear-btn', 'aria-label': 'Leeren', onclick: () => { q = ''; input.value = ''; input.focus(); draw(); } }, '✕')),
    box));
  draw();
  // Muss direkt im Antippen passieren (kein setTimeout), sonst öffnet iOS die Tastatur nicht
  input.focus({ preventScroll: true });
}

function editItem(it) {
  let qty = it.qty || 1; let unit = it.unit || '';
  const name = h('input', { type: 'text', value: it.name });
  const note = h('input', { type: 'text', value: it.note || it.spec || '', placeholder: 'Notiz, z. B. Bio, die große Packung' });
  const qtyOut = h('input', { type: 'text', inputmode: 'decimal', class: 'qty-input', value: String(qty).replace('.', ',') });
  qtyOut.addEventListener('input', () => { const v = parseFloat(qtyOut.value.replace(',', '.')); if (v > 0) qty = v; });
  const step = () => (unit === 'g' || unit === 'ml') ? 100 : (unit === 'kg' || unit === 'l') ? 0.5 : 1;
  const setQ = (v) => { qty = Math.max(step() < 1 ? 0.5 : 1, Math.round(v * 10) / 10); qtyOut.value = String(qty).replace('.', ','); };
  const unitChips = h('div', { class: 'chips flush' });
  const drawUnits = () => { unitChips.replaceChildren(...['', ...UNITS].map(u => h('button', { class: 'chip' + (u === unit ? ' on' : ''), onclick: () => {
    const was = unit; unit = u;
    if ((u === 'g' || u === 'ml') && qty < 50) setQ(u === 'g' ? 500 : 500);
    else if (!(u === 'g' || u === 'ml') && (was === 'g' || was === 'ml')) setQ(1);
    drawUnits(); } }, u || 'Anzahl'))); };
  drawUnits();
  const cat = h('select', {}, ...orderFor(it.list).map(c => h('option', { value: c, selected: c === it.cat }, `${CATEGORIES[c].icon} ${CATEGORIES[c].name}`)));
  const move = h('select', {}, h('option', { value: SHARED, selected: it.list === SHARED }, '🍎 Lebensmittel – egal wo (beide Listen)'),
    ...Object.entries(LISTS).map(([id, l]) => h('option', { value: id, selected: id === it.list }, `${l.icon} ${FOOD.includes(id) ? 'nur ' : ''}${l.name}`)));
  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, `${emojiFor(it.name, it.cat)} ${it.name}`), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    h('div', { class: 'stepper' },
      h('button', { class: 'step-btn', onclick: () => setQ(qty - step()) }, '−'),
      qtyOut,
      h('button', { class: 'step-btn', onclick: () => setQ(qty + step()) }, '+')),
    unitChips,
    h('label', {}, 'Notiz', note),
    h('label', {}, 'Name', name),
    h('label', {}, 'Kategorie', cat), h('label', {}, 'Liste', move),
    h('div', { class: 'row' },
      h('button', { class: 'btn danger', onclick: async () => { closeSheet(); await store.deleteItem(it.id); toast('Gelöscht'); } }, 'Löschen'),
      h('button', { class: 'btn primary', onclick: async () => {
        const patch = { name: name.value.trim() || it.name, qty, unit, note: note.value.trim(), spec: '', cat: cat.value, list: move.value };
        closeSheet(); await store.updateItem(it.id, patch);
        if (patch.cat !== it.cat) store.setLearned(patch.name, patch.cat).catch(console.error);
      } }, 'Speichern'))));
}

function offerCard(o, highlight) {
  const list = listForRetailer(o.retailer);
  const disc = o.oldPrice && o.oldPrice > o.price ? Math.round((1 - o.price / o.oldPrice) * 100) : null;
  return h('div', { class: 'offer' + (highlight ? ' hl' : '') },
    o.image ? h('img', { src: o.image, loading: 'lazy', alt: '' }) : h('div', { class: 'offer-noimg' }, '🏷️'),
    h('div', { class: 'offer-body' },
      h('div', { class: 'offer-retailer' }, o.retailer, o.validTo ? h('span', { class: 'muted' }, ` · bis ${fmtDate(o.validTo)}`) : null),
      h('div', { class: 'offer-title' }, o.brand && !o.title.toLowerCase().includes(o.brand.toLowerCase()) ? `${o.brand} ${o.title}` : o.title),
      o.unitInfo ? h('div', { class: 'muted small' }, o.unitInfo) : null,
      h('div', { class: 'offer-price' }, euro(o.price), o.oldPrice && o.oldPrice > o.price ? h('s', { class: 'muted' }, euro(o.oldPrice)) : null, disc ? h('span', { class: 'disc' }, `−${disc} %`) : null),
      o.matched ? h('div', { class: 'small match' }, `passt zu „${o.matched}“`) : null),
    list ? h('button', { class: 'offer-add', title: 'Auf die Liste', onclick: () => addToList(list, o.matched || o.title) }, '＋') : null);
}

function renderOffers() {
  $('#title').textContent = 'Angebote';
  const view = $('#view'); view.replaceChildren();
  if (!offers) { view.append(h('div', { class: 'empty' }, 'Lade Angebote…')); loadOffers(); return; }
  const all = offers.offers || [];
  const mine = matchedOffers();
  // als gesehen markieren
  localStorage.setItem('ekl-seen-offers', JSON.stringify(mine.map(o => String(o.id))));

  view.append(h('div', { class: 'muted small info' }, all.length
    ? `Stand ${new Date(offers.generatedAt).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · PLZ ${offers.zip} · ${all.length} Angebote`
    : 'Noch keine Angebotsdaten vorhanden. Sie werden automatisch jeden Morgen aktualisiert.'));

  // Angebots-Wecker
  const terms = watchTerms();
  const watchBox = h('div', { class: 'card' },
    h('div', { class: 'card-head' }, '⏰ Angebots-Wecker'),
    h('div', { class: 'muted small' }, 'Eure häufigsten Artikel werden automatisch beobachtet. Weitere Begriffe kannst du hier ergänzen.'),
    h('div', { class: 'chips' }, ...terms.map(([k, t]) => h('span', { class: 'chip static' }, t,
      (S.meta.watch || []).some(w => norm(w) === k) ? h('button', { class: 'chip-x', 'aria-label': 'Entfernen', onclick: () => store.setWatch((S.meta.watch || []).filter(w => norm(w) !== k)) }, '✕') : null))),
    (() => { const inp = h('input', { type: 'text', placeholder: 'Begriff hinzufügen, z. B. Lachs', enterkeyhint: 'done' });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { store.setWatch([...(S.meta.watch || []), inp.value.trim()]); inp.value = ''; } });
      return inp; })());
  view.append(watchBox);

  // Protein & Milch bei euren Märkten (Aldi zuerst)
  const protein = all.filter(o => isFavRetailer(o.retailer) && isProtein(o)).sort(byPreference);
  view.append(h('h3', { class: 'sec' }, `💪 Protein & Milch (${protein.length})`));
  view.append(h('div', { class: 'muted small pad' }, 'Proteindrinks, Müllermilch, Skyr, Milch & Co. bei Aldi, Kaufland, REWE und Lidl.'));
  if (!protein.length) view.append(h('div', { class: 'muted small pad' }, all.length ? 'Gerade nichts davon im Angebot.' : '—'));
  const pg = h('div', { class: 'offers' }); protein.slice(0, 40).forEach(o => pg.append(offerCard(o, true))); view.append(pg);

  const mineFav = mine.filter(o => isFavRetailer(o.retailer) && !isProtein(o));
  const mineOther = mine.filter(o => !isFavRetailer(o.retailer) && !isProtein(o));
  view.append(h('h3', { class: 'sec' }, `🔔 Eure Artikel im Angebot (${mineFav.length})`));
  if (!mineFav.length) view.append(h('div', { class: 'muted small pad' }, all.length ? 'Gerade nichts von euren Artikeln bei euren Märkten im Angebot.' : '—'));
  const mg = h('div', { class: 'offers' }); mineFav.slice(0, 60).forEach(o => mg.append(offerCard(o, true))); view.append(mg);
  if (mineOther.length) {
    const more = h('details', { class: 'more-offers' }, h('summary', {}, `Bei anderen Märkten (${mineOther.length})`));
    const og = h('div', { class: 'offers' }); mineOther.slice(0, 60).forEach(o => og.append(offerCard(o))); more.append(og);
    view.append(more);
  }

  if (all.length) {
    view.append(h('h3', { class: 'sec' }, 'Alle Angebote'));
    const retailers = [...new Set(all.map(o => o.retailer))].sort((a, b) => retailerRank(a) - retailerRank(b) || a.localeCompare(b));
    const search = h('input', { type: 'search', placeholder: 'Angebote durchsuchen', value: offerSearch });
    const grid = h('div', { class: 'offers' });
    const fill = () => {
      grid.replaceChildren();
      const n = norm(offerSearch);
      const okRetailer = (o) => offerFilter === 'alle' || (offerFilter === 'fav' ? isFavRetailer(o.retailer) : o.retailer === offerFilter);
      all.filter(o => okRetailer(o) && (!n || offerText(o).includes(n))).sort(byPreference)
        .slice(0, 150).forEach(o => grid.append(offerCard(o)));
    };
    search.addEventListener('input', () => { offerSearch = search.value; fill(); });
    const label = (r) => r === 'alle' ? 'Alle' : r === 'fav' ? '⭐ Unsere Märkte' : r;
    const chips = h('div', { class: 'chips scroll' }, ...['fav', 'alle', ...retailers].map(r =>
      h('button', { class: 'chip' + (offerFilter === r ? ' on' : ''), onclick: () => { offerFilter = r; renderOffers(); } }, label(r))));
    view.append(chips, search, grid); fill();
  }
}

function render() {
  const sub = $('#subtitle');
  sub.textContent = store?.mode === 'cloud' ? `☁️ gemeinsam · ${store.status}` : '📱 nur dieses Gerät';
  renderModules();
  if (mod === 'kalender') renderCalendar(calCtx());
  else if (mod === 'familie') renderFamily(calCtx());
  else if (mod === 'valentin') renderValentin(calCtx());
  else if (mod === 'rezepte') renderRecipes(rzCtx());
  else if (tab === 'angebote') renderOffers(); else renderList(LISTS[tab] ? tab : 'discounter');
  renderTabs();
}
const loading = () => toast('Einen Moment, lädt noch…');
const calCtx = () => ({ h, $, S, store: store || { putEvent: loading, deleteEvent() {}, putNote: loading, deleteNote() {}, putKid: loading, deleteKid() {} }, toast, openSheet, closeSheet, me, newId, render, openBirthday: (ev) => editBirthday(calCtx(), ev) });
const rzCtx = () => ({ h, $, S, store: store || { putRecipe: loading, deleteRecipe() {}, putMeal: loading, deleteMeal() {}, setMeta() {} },
  toast, openSheet, closeSheet, me, newId, render, LISTS, addItems });

// ---------- Sheet / Einstellungen ----------
function openSheet(content) { $('#sheetBody').replaceChildren(content); $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); document.activeElement?.blur?.(); if (store) render(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });

function openSettings() {
  const nameInp = h('input', { type: 'text', value: me(), placeholder: 'z. B. Anna' });
  nameInp.addEventListener('change', () => { localStorage.setItem('ekl-name', nameInp.value.trim()); toast('Name gespeichert'); });
  const hid = householdId();
  const link = `${location.origin}${location.pathname}#join=${hid}`;
  const codeInp = h('input', { type: 'text', placeholder: 'Code eingeben' });

  const syncPart = store.mode === 'cloud'
    ? h('div', {},
        h('p', { class: 'small' }, 'Eure Listen werden zwischen allen Geräten mit demselben Code synchronisiert.'),
        h('div', { class: 'code' }, hid),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: async () => { try { await navigator.share({ title: 'Einkaufsliste', text: 'Tritt unserer Einkaufsliste bei:', url: link }); } catch { await navigator.clipboard?.writeText(link); toast('Link kopiert'); } } }, '📤 Einladen'),
          h('button', { class: 'btn', onclick: async () => { await navigator.clipboard?.writeText(hid); toast('Code kopiert'); } }, 'Code kopieren')),
        h('p', { class: 'small muted' }, 'Auf dem anderen iPhone: App öffnen, hier den Code eingeben.'),
        h('div', { class: 'row' }, codeInp, h('button', { class: 'btn primary', onclick: () => {
          const c = codeInp.value.trim().toLowerCase(); if (c.length < 10) return toast('Code zu kurz');
          if (confirm('Zur Liste mit diesem Code wechseln?')) { setHouseholdId(c); localStorage.setItem('ekl-imported', '1'); location.reload(); }
        } }, 'Beitreten')))
    : h('p', { class: 'small' }, 'Sync ist noch nicht eingerichtet – die Liste liegt nur auf diesem Gerät.');

  const orderBox = h('div', {});
  const renderOrder = (list) => {
    orderBox.replaceChildren();
    const sel = h('select', {}, ...Object.entries(LISTS).map(([id, l]) => h('option', { value: id, selected: id === list }, `${l.icon} ${l.name}`)));
    sel.addEventListener('change', () => renderOrder(sel.value));
    const o = orderFor(list);
    const ul = h('div', { class: 'order' });
    o.forEach((c, i) => ul.append(h('div', { class: 'order-row' }, h('span', {}, `${CATEGORIES[c].icon} ${CATEGORIES[c].name}`),
      h('span', {},
        h('button', { class: 'icon-btn sm', disabled: i === 0, onclick: async () => { const n = [...o]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; await store.setOrder(list, n); setTimeout(() => renderOrder(list), 150); } }, '▲'),
        h('button', { class: 'icon-btn sm', disabled: i === o.length - 1, onclick: async () => { const n = [...o]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; await store.setOrder(list, n); setTimeout(() => renderOrder(list), 150); } }, '▼')))));
    orderBox.append(sel, h('p', { class: 'small muted' }, 'So wie ihr durch den Laden lauft, von oben nach unten.'), ul);
  };
  renderOrder(LISTS[tab] ? tab : 'discounter');

  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, 'Einstellungen'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    h('label', {}, 'Dein Name (wird bei Artikeln angezeigt)', nameInp),
    h('h3', {}, '👫 Gemeinsam nutzen'), syncPart,
    h('h3', {}, '🧭 Reihenfolge im Laden'), orderBox,
    h('h3', {}, '📲 Als App installieren'),
    h('p', { class: 'small' }, 'In Safari auf Teilen ⬆️ tippen, dann „Zum Home-Bildschirm“.'),
    h('h3', {}, '🧹 Vorschläge'),
    h('button', { class: 'btn', onclick: async () => { if (!confirm('Häufigkeiten dieser Liste zurücksetzen?')) return; const l = LISTS[tab] ? tab : 'discounter'; for (const k of Object.keys(S.meta.stats?.[l] || {})) await store.forgetStat(l, k); toast('Zurückgesetzt'); } }, 'Häufig-gekauft dieser Liste zurücksetzen')));
}
$('#btnSettings').addEventListener('click', openSettings);

// ---------- Start ----------
(async () => {
  render();
  store = await createStore();
  store.subscribe((st) => {
    S = st;
    // Eingabefeld nicht unter den Fingern neu aufbauen
    const active = document.activeElement;
    if (active && active.id === 'addInput' && tab !== 'angebote' && mod === 'einkauf') { renderList(LISTS[tab] ? tab : 'discounter'); renderTabs(); }
    else if (active?.hasAttribute?.('data-keep')) { renderTabs(); }
    else if (!$('#sheet').classList.contains('hidden') && active?.closest?.('#sheet') && /INPUT|SELECT|TEXTAREA/.test(active.tagName)) { renderTabs(); }
    else render();
  });
  loadOffers();
  if (!me()) setTimeout(() => { const n = prompt('Wie heißt du? (wird bei Artikeln angezeigt, die du hinzufügst)'); if (n) localStorage.setItem('ekl-name', n.trim()); }, 600);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden && offers && Date.now() - (offers._loaded || 0) > 3600e3) loadOffers(); });
})();


// ---------- Kundenkarten & Händler-Apps ----------
const APP = (id) => `https://apps.apple.com/de/app/id${id}`;
const SEARCH = (t) => `https://apps.apple.com/de/search?term=${encodeURIComponent(t)}`;
const CARDS = [
  { id: 'lidl', name: 'Lidl Plus', lists: ['discounter'], url: APP('1238611143') },
  { id: 'aldi', name: 'ALDI', lists: ['discounter'], url: SEARCH('ALDI SÜD') },
  { id: 'penny', name: 'PENNY', lists: ['discounter'], url: SEARCH('PENNY') },
  { id: 'netto', name: 'Netto', lists: ['discounter'], url: SEARCH('Netto Marken-Discount') },
  { id: 'rewe', name: 'REWE', lists: ['supermarkt'], url: APP('714121079') },
  { id: 'edeka', name: 'EDEKA', lists: ['supermarkt'], url: SEARCH('EDEKA') },
  { id: 'kaufland', name: 'Kaufland', lists: ['supermarkt'], url: APP('1087780386') },
  { id: 'marktkauf', name: 'Marktkauf', lists: ['supermarkt'], url: APP('6749637822') },
  { id: 'payback', name: 'PAYBACK', lists: ['supermarkt', 'drogerie', 'discounter'], url: APP('363126964') },
  { id: 'dm', name: 'Mein dm', lists: ['drogerie'], url: APP('1186271926') },
  { id: 'rossmann', name: 'Rossmann', lists: ['drogerie'], url: SEARCH('Rossmann') },
  { id: 'obi', name: 'OBI', lists: ['baumarkt'], url: SEARCH('OBI') },
  { id: 'hornbach', name: 'Hornbach', lists: ['baumarkt'], url: SEARCH('Hornbach') },
];
const cardImg = (id) => localStorage.getItem('ekl-card-' + id);

function shrinkImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const max = 900; const sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

function showCode(card) {
  openSheet(h('div', { class: 'code-view' },
    h('div', { class: 'row space' }, h('h2', {}, card.name), h('button', { class: 'icon-btn', onclick: () => openCards() }, '✕')),
    h('img', { src: cardImg(card.id), alt: 'Kundenkarte' }),
    h('p', { class: 'small muted' }, 'Tipp: Bildschirmhelligkeit hochdrehen, dann scannt die Kasse besser.')));
}

function openCards() {
  const list = LISTS[tab] ? tab : null;
  const sorted = [...CARDS].sort((a, b) => (list ? (b.lists.includes(list) - a.lists.includes(list)) : 0));
  const rows = sorted.map(card => {
    const file = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      try { localStorage.setItem('ekl-card-' + card.id, await shrinkImage(f)); toast('Code gespeichert'); openCards(); }
      catch { toast('Bild konnte nicht gespeichert werden'); }
    });
    const has = !!cardImg(card.id);
    return h('div', { class: 'card-row' + (list && card.lists.includes(list) ? '' : ' dim') },
      h('div', { class: 'card-name' }, card.name),
      h('div', { class: 'card-actions' },
        has ? h('button', { class: 'btn sm primary', onclick: () => showCode(card) }, 'Code') : null,
        h('button', { class: 'btn sm', onclick: () => file.click() }, has ? '📷 neu' : '📷 Code-Foto'),
        has ? h('button', { class: 'btn sm', onclick: () => { localStorage.removeItem('ekl-card-' + card.id); openCards(); } }, '🗑') : null,
        h('a', { class: 'btn sm', href: card.url, target: '_blank', rel: 'noopener' }, 'App ↗')),
      file);
  });
  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, '💳 Kundenkarten'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    h('p', { class: 'small muted' }, 'Mach in der Händler-App einen Screenshot vom Kundenkarten-Code und füge ihn hier hinzu. Er bleibt nur auf diesem Gerät und funktioniert auch offline. Für Coupons bitte die Händler-App öffnen.'),
    ...rows));
}
$('#btnCards').addEventListener('click', openCards);
