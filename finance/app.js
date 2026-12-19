// Haushaltsbuch: Oberfläche
import { GROUPS } from './data.js';
import { LocalFinance, CloudFinance } from './store.js';
import { parseStatement, txIdsFor, decodeBytes, parseAmazonOrders, readZip, isAmazonOrderCsv } from './importers.js';
import { rulePatternFor, normText } from './categorize.js';
import {
  summarize, monthOf, addMonths, thisMonth, allCats, catMap, budgetFor, monthProgress, statusOf,
  autoCategorize, prepareOrders, matchAmazon, resplitForOrder, suggestBudgets, partsOf, round2,
} from './logic.js';

// ---------- Helfer ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const toast = (msg, ms = 2600) => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), ms); };
const euro = (n, digits = 2) => (n ?? 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits });
const euro0 = (n) => euro(Math.round(n), 0);
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const monthName = (m, short = false) => { const [y, mo] = m.split('-').map(Number); const n = MONTHS[mo - 1]; return short ? `${n.slice(0, 3)} ${String(y).slice(2)}` : `${n} ${y}`; };
const fmtDay = (d) => new Date(d + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const parseNum = (v) => { const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };

const FB_ERR = {
  'auth/operation-not-allowed': 'Die E-Mail-Anmeldung ist in Firebase noch nicht aktiviert (Authentication → Anmeldemethode → E-Mail/Passwort).',
  'auth/invalid-credential': 'E-Mail oder Passwort stimmt nicht.',
  'auth/wrong-password': 'Passwort stimmt nicht.',
  'auth/user-not-found': 'Zu dieser E-Mail gibt es noch kein Konto.',
  'auth/email-already-in-use': 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.',
  'auth/weak-password': 'Das Passwort muss mindestens 6 Zeichen haben (besser 12+).',
  'auth/invalid-email': 'Die E-Mail-Adresse ist ungültig.',
  'auth/network-request-failed': 'Keine Internetverbindung.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte kurz warten.',
  'permission-denied': 'Keine Berechtigung. Sind die Firestore-Regeln aktuell und ist die E-Mail bestätigt?',
};
const errText = (e) => FB_ERR[e?.code] || e?.message || String(e);

// ---------- Zustand ----------
let store; let S = null;
let tab = localStorage.getItem('hhb-tab') || 'uebersicht';
let month = thisMonth();
let txFilter = { cat: null, account: null, onlyOpen: false, q: '' };

// ---------- Start / Anmeldung ----------
const view = () => $('#view');
function setTitle(t, sub = '') { $('#title').textContent = t; $('#subtitle').textContent = sub; }

async function start() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg?.apiKey || localStorage.getItem('hhb-mode') === 'local') return startLocal();
  store = new CloudFinance(cfg);
  try { await store.boot(); }
  catch (e) { console.error(e); return showMessage('Firebase konnte nicht geladen werden.', errText(e), true); }
  return afterAuth();
}
async function startLocal() {
  store = new LocalFinance(); await store.init();
  store.subscribe(st => { S = st; render(); });
}

async function afterAuth() {
  const u = store.user();
  if (!u) return showLogin();
  if (!u.emailVerified) return showVerify();
  let fid;
  try { fid = await store.findBook(); }
  catch (e) { return showMessage('Haushaltsbuch konnte nicht geladen werden', errText(e), true); }
  if (!fid) return showCreate();
  await store.open(fid);
  store.subscribe(st => { S = st; if (!store.ready) return; renderSoft(); });
}

function shell(title, ...content) {
  $('#tabbar').replaceChildren(); setTitle('Haushaltsbuch', title);
  view().replaceChildren(h('div', { class: 'auth' }, ...content));
}
function showMessage(title, text, retry) {
  shell('', h('h2', {}, title), h('p', {}, text), retry ? h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Nochmal versuchen') : null);
}

function showLogin() {
  const email = h('input', { type: 'email', autocomplete: 'username', placeholder: 'E-Mail', inputmode: 'email' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Passwort' });
  const err = h('div', { class: 'err small' });
  const busy = async (fn) => { err.textContent = ''; try { await fn(); await afterAuth(); } catch (e) { err.textContent = errText(e); } };
  shell('Anmeldung',
    h('div', { class: 'auth-icon' }, '🔐'),
    h('h2', {}, 'Haushaltsbuch'),
    h('p', { class: 'small muted' }, 'Eure Finanzdaten sind durch ein eigenes Konto geschützt. Jede Person meldet sich mit ihrer E-Mail an, die Daten werden zwischen euren Geräten synchronisiert und sind offline verfügbar.'),
    email, pw, err,
    h('button', { class: 'btn primary', onclick: () => busy(() => store.signIn(email.value, pw.value)) }, 'Anmelden'),
    h('button', { class: 'btn', onclick: () => busy(() => store.signUp(email.value, pw.value)) }, 'Neues Konto erstellen'),
    h('button', { class: 'link small', onclick: async () => { try { await store.resetPassword(email.value); toast('E-Mail zum Zurücksetzen verschickt'); } catch (e) { err.textContent = errText(e); } } }, 'Passwort vergessen?'),
    h('hr'),
    h('button', { class: 'link small', onclick: () => { localStorage.setItem('hhb-mode', 'local'); location.reload(); } }, 'Erst ohne Konto ausprobieren (nur auf diesem Gerät)'));
}

function showVerify() {
  const err = h('div', { class: 'err small' });
  shell('E-Mail bestätigen',
    h('div', { class: 'auth-icon' }, '📧'),
    h('p', {}, `Wir haben eine Bestätigungs-E-Mail an ${store.user()?.email || store.auth.currentUser?.email} geschickt. Bitte den Link darin öffnen und dann hier tippen.`),
    err,
    h('button', { class: 'btn primary', onclick: async () => { try { const u = await store.reloadUser(); if (u?.emailVerified) afterAuth(); else err.textContent = 'Noch nicht bestätigt.'; } catch (e) { err.textContent = errText(e); } } }, 'Ich habe bestätigt'),
    h('button', { class: 'btn', onclick: async () => { try { await store.resendVerification(); toast('Erneut gesendet'); } catch (e) { err.textContent = errText(e); } } }, 'E-Mail erneut senden'),
    h('button', { class: 'link small', onclick: async () => { await store.signOut(); location.reload(); } }, 'Abmelden'));
  // Wenn der Link auf demselben Gerät geöffnet wurde: automatisch weiter
  const iv = setInterval(async () => { if (document.hidden) return; try { const u = await store.reloadUser(); if (u?.emailVerified) { clearInterval(iv); afterAuth(); } } catch {} }, 5000);
}

function showCreate() {
  const err = h('div', { class: 'err small' });
  shell('Willkommen',
    h('div', { class: 'auth-icon' }, '📒'),
    h('p', {}, `Angemeldet als ${store.email()}.`),
    h('p', { class: 'small muted' }, 'Für diese E-Mail gibt es noch kein Haushaltsbuch. Lege eins an. Wenn dein Partner schon eins angelegt hat, soll er dich unter ⚙️ → Mitglieder mit deiner E-Mail einladen. Danach hier neu laden.'),
    err,
    h('button', { class: 'btn primary', onclick: async () => { try { await store.createBook(); localStorage.removeItem('hhb-local'); afterAuth(); } catch (e) { err.textContent = errText(e); } } }, 'Haushaltsbuch anlegen'),
    h('button', { class: 'btn', onclick: () => location.reload() }, 'Neu laden'),
    h('button', { class: 'link small', onclick: async () => { await store.signOut(); location.reload(); } }, 'Abmelden'));
}

// ---------- Rendering ----------
const TABS = [
  { id: 'uebersicht', icon: '📊', name: 'Übersicht' },
  { id: 'buchungen', icon: '📋', name: 'Buchungen' },
  { id: 'budgets', icon: '🎯', name: 'Budgets' },
  { id: 'import', icon: '📥', name: 'Import' },
];
function renderTabs() {
  const open = Object.values(S.tx).filter(t => !t.cat && monthOf(t.date) <= thisMonth()).length;
  $('#tabbar').replaceChildren(...TABS.map(t => h('button', { class: 'tab' + (tab === t.id ? ' active' : ''), onclick: () => { tab = t.id; localStorage.setItem('hhb-tab', tab); render(); window.scrollTo(0, 0); } },
    h('span', { class: 'tab-icon' }, t.icon, t.id === 'buchungen' && open ? h('span', { class: 'badge hot' }, open > 99 ? '99+' : open) : null),
    h('span', { class: 'tab-label' }, t.name))));
}

function render() {
  if (!S) return;
  const sub = store.mode === 'cloud' ? `☁️ ${store.status}` : '📱 nur dieses Gerät (Ausprobier-Modus)';
  setTitle(TABS.find(t => t.id === tab)?.name === 'Übersicht' ? 'Haushaltsbuch' : TABS.find(t => t.id === tab).name, sub);
  ({ uebersicht: renderOverview, buchungen: renderTx, budgets: renderBudgets, import: renderImport }[tab] || renderOverview)();
  renderTabs();
}
// Bei Sync-Updates nicht unter den Fingern neu aufbauen
function renderSoft() {
  const a = document.activeElement;
  if (a && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) { renderTabs(); return; }
  render();
}

function monthNav() {
  return h('div', { class: 'month-nav' },
    h('button', { class: 'icon-btn', 'aria-label': 'Vormonat', onclick: () => { month = addMonths(month, -1); render(); } }, '‹'),
    h('button', { class: 'month-name', onclick: () => { month = thisMonth(); render(); } }, monthName(month)),
    h('button', { class: 'icon-btn', 'aria-label': 'Nächster Monat', onclick: () => { month = addMonths(month, 1); render(); } }, '›'));
}

function bar(spent, budget, status, pace) {
  const pct = budget > 0 ? Math.min(100, spent / budget * 100) : (spent > 0 ? 100 : 0);
  return h('div', { class: 'bar' },
    h('div', { class: `bar-fill st-${status}`, style: `width:${pct}%` }),
    pace != null && pace > 0 && pace < 1 ? h('div', { class: 'bar-pace', style: `left:${pace * 100}%`, title: 'Heute' }) : null);
}

// ----- Übersicht -----
function renderOverview() {
  const v = view(); v.replaceChildren(monthNav());
  const s = summarize(S, month);
  const prog = monthProgress(month);
  const spentBudgeted = s.rows.reduce((a, r) => a + Math.max(0, r.spent), 0);
  const total = { budget: s.budgetTotal, spent: spentBudgeted };
  const tst = statusOf(total, prog);

  if (!Object.keys(S.tx).length) {
    v.append(h('div', { class: 'card hint' },
      h('div', { class: 'card-head' }, '👋 Los geht’s'),
      h('p', { class: 'small' }, 'Lade unter „Import“ die Umsätze eurer Konten als CSV hoch (Girokonto, PayPal, Miles & More, Amex). Die Buchungen werden automatisch Kategorien zugeordnet. Unter „Budgets“ legt ihr fest, wie viel pro Monat in jede Kategorie gehen darf.'),
      h('button', { class: 'btn primary', onclick: () => { tab = 'import'; render(); } }, '📥 Umsätze importieren')));
  }

  // Kopf: verbleibendes Budget
  v.append(h('div', { class: 'card hero' },
    h('div', { class: 'muted small' }, prog < 1 && prog > 0 ? `Noch ${Math.ceil((1 - prog) * new Date(...month.split('-').map(Number), 0).getDate())} Tage im Monat` : monthName(month)),
    h('div', { class: 'hero-num' }, euro0(total.budget - total.spent)),
    h('div', { class: 'small' }, total.budget - total.spent >= 0 ? 'vom Budget übrig' : 'über dem Budget', h('span', { class: 'muted' }, ` · ${euro0(total.spent)} von ${euro0(total.budget)} ausgegeben`)),
    bar(total.spent, total.budget, tst.key, prog),
    h('div', { class: 'stats' },
      stat('Einnahmen', euro0(s.income)), stat('Ausgaben', euro0(s.out)), stat('Saldo', euro0(s.income - s.out)))));

  if (s.uncategorized) v.append(h('button', { class: 'card todo', onclick: () => { txFilter = { cat: null, account: null, onlyOpen: true, q: '' }; tab = 'buchungen'; render(); } },
    `❓ ${s.uncategorized} Buchung${s.uncategorized > 1 ? 'en' : ''} ohne Kategorie (${euro(Math.abs(s.uncategorizedSum))}) – jetzt zuordnen ›`));

  // Kategorien nach Gruppen
  const over = s.rows.filter(r => r.spent > r.budget && r.budget >= 0 && r.spent > 0);
  if (over.length) v.append(h('div', { class: 'small pad over-note' }, `▲ Drüber: ${over.map(r => r.name).join(', ')}`));
  for (const [g, gname] of Object.entries(GROUPS)) {
    const rows = s.rows.filter(r => r.group === g && (r.budget > 0 || r.spent !== 0));
    if (!rows.length) continue;
    const gs = rows.reduce((a, r) => a + r.spent, 0); const gb = rows.reduce((a, r) => a + r.budget, 0);
    v.append(h('h3', { class: 'sec row space' }, h('span', {}, gname), h('span', { class: 'muted small' }, `${euro0(gs)} / ${euro0(gb)}`)));
    const box = h('div', { class: 'card list' });
    rows.forEach(r => {
      const st = statusOf(r, prog);
      box.append(h('button', { class: 'cat-row', onclick: () => { txFilter = { cat: r.id, account: null, onlyOpen: false, q: '' }; tab = 'buchungen'; render(); } },
        h('div', { class: 'cat-top' },
          h('span', { class: 'cat-name' }, `${r.icon} ${r.name}`),
          h('span', { class: 'cat-amt' }, euro0(r.spent), h('span', { class: 'muted' }, ` / ${euro0(r.budget)}`))),
        bar(r.spent, r.budget, st.key, prog),
        st.key !== 'none' ? h('div', { class: `cat-status st-text-${st.key}` }, `${st.icon} `,
          r.budget > 0 ? (r.left >= 0 ? `${euro0(r.left)} übrig` : `${euro0(-r.left)} drüber`) : st.label,
          st.key === 'warn' && st.label === 'schnell' ? h('span', { class: 'muted' }, ' · schneller als der Monat') : null) : null));
    });
    v.append(box);
  }
  const yv = yearView(); if (yv) v.append(yv);
}
const stat = (label, val) => h('div', { class: 'stat' }, h('div', { class: 'muted small' }, label), h('div', { class: 'stat-val' }, val));

function yearView() {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(month, -11 + i));
  const sums = months.map(m => { const s = summarize(S, m); const spent = s.rows.reduce((a, r) => a + Math.max(0, r.spent), 0); return { m, spent, budget: s.budgetTotal, over: s.rows.filter(r => r.budget > 0 && r.spent > r.budget).length, income: s.income }; })
    .filter(x => x.spent || x.income || x.m === month);
  if (sums.length < 2) return null;
  const max = Math.max(...sums.map(x => Math.max(x.spent, x.budget)), 1);
  const box = h('div', { class: 'card list' });
  sums.forEach(x => {
    const st = statusOf(x);
    box.append(h('button', { class: 'year-row' + (x.m === month ? ' cur' : ''), onclick: () => { month = x.m; render(); window.scrollTo(0, 0); } },
      h('span', { class: 'year-m' }, monthName(x.m, true)),
      h('span', { class: 'year-bar' },
        h('span', { class: `year-fill st-${st.key}`, style: `width:${x.spent / max * 100}%` }),
        h('span', { class: 'year-budget', style: `left:${Math.min(100, x.budget / max * 100)}%` })),
      h('span', { class: 'year-val' }, euro0(x.spent), h('span', { class: `small st-text-${st.key}` }, ` ${x.spent <= x.budget ? '✓' : '▲'} ${euro0(Math.abs(x.budget - x.spent))}`))));
  });
  // Kategorien im Jahresvergleich
  const catStats = {};
  sums.forEach(x => summarize(S, x.m).rows.forEach(r => {
    const c = (catStats[r.id] ||= { ...r, total: 0, overMonths: 0, n: 0 });
    c.total += r.spent; c.n++; if (r.budget > 0 && r.spent > r.budget) c.overMonths++;
  }));
  const top = Object.values(catStats).filter(c => c.total > 0).sort((a, b) => b.overMonths - a.overMonths || b.total - a.total).slice(0, 8);
  const tbl = h('table', { class: 'tbl' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Kategorie'), h('th', {}, 'Ø/Monat'), h('th', {}, 'Budget'), h('th', {}, 'Monate drüber'))),
    h('tbody', {}, ...top.map(c => h('tr', {}, h('td', {}, `${c.icon} ${c.name}`), h('td', {}, euro0(c.total / c.n)), h('td', {}, euro0(budgetFor(S.meta, month, c.id))),
      h('td', { class: c.overMonths ? 'st-text-over' : '' }, `${c.overMonths ? '▲ ' : ''}${c.overMonths} von ${c.n}`)))));
  return h('div', {}, h('h3', { class: 'sec' }, 'Die letzten Monate'),
    h('div', { class: 'small muted pad' }, 'Balken = Ausgaben, Strich = Budget. Antippen öffnet den Monat.'), box,
    top.length ? h('div', { class: 'card' }, tbl) : null);
}

// ----- Buchungen -----
function txLabel(tx) { return tx.payee || tx.text?.split(' · ')[0] || 'Buchung'; }
function renderTx() {
  const v = view(); v.replaceChildren(monthNav());
  const cm = catMap(S.meta);
  const accounts = S.meta.accounts || [];
  const q = normText(txFilter.q).trim();
  let list = Object.values(S.tx).filter(t => monthOf(t.date) === month);
  if (txFilter.onlyOpen) list = list.filter(t => !t.cat);
  if (txFilter.cat) list = list.filter(t => partsOf(t).some(p => p.cat === txFilter.cat));
  if (txFilter.account) list = list.filter(t => t.account === txFilter.account);
  if (q) list = list.filter(t => normText(`${t.payee} ${t.text} ${t.note || ''}`).includes(q));
  list.sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount);

  const search = h('input', { type: 'search', placeholder: 'Suchen (Händler, Verwendungszweck)', value: txFilter.q });
  search.addEventListener('input', () => { txFilter.q = search.value; clearTimeout(search._t); search._t = setTimeout(() => { renderTx(); const s = $('#view input[type=search]'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250); });
  const chip = (label, on, fn) => h('button', { class: 'chip' + (on ? ' on' : ''), onclick: fn }, label);
  v.append(h('div', { class: 'chips scroll' },
    chip('Alle', !txFilter.onlyOpen && !txFilter.cat && !txFilter.account, () => { txFilter = { cat: null, account: null, onlyOpen: false, q: txFilter.q }; renderTx(); }),
    chip('❓ Ohne Kategorie', txFilter.onlyOpen, () => { txFilter.onlyOpen = !txFilter.onlyOpen; renderTx(); }),
    ...accounts.map(a => chip(`${a.icon} ${a.name}`, txFilter.account === a.id, () => { txFilter.account = txFilter.account === a.id ? null : a.id; renderTx(); })),
    txFilter.cat ? chip(`${cm[txFilter.cat]?.icon || ''} ${cm[txFilter.cat]?.name || txFilter.cat} ✕`, true, () => { txFilter.cat = null; renderTx(); }) : null),
  search);

  const sumIn = list.reduce((a, t) => a + (t.amount > 0 ? t.amount : 0), 0); const sumOut = list.reduce((a, t) => a + (t.amount < 0 ? t.amount : 0), 0);
  v.append(h('div', { class: 'row space pad small muted' }, h('span', {}, `${list.length} Buchungen`), h('span', {}, `+${euro0(sumIn)} · ${euro0(sumOut)}`),
    h('button', { class: 'btn sm', onclick: () => editTx(null) }, '＋ Buchung')));

  if (!list.length) v.append(h('div', { class: 'empty small muted' }, Object.keys(S.tx).length ? 'Keine Buchungen für diese Auswahl.' : 'Noch keine Buchungen. Importiere Umsätze unter „Import“.'));
  let day = '';
  let box;
  for (const t of list) {
    if (t.date !== day) { day = t.date; v.append(h('div', { class: 'day-head' }, fmtDay(day))); box = h('div', { class: 'card list' }); v.append(box); }
    const parts = partsOf(t);
    const acc = accounts.find(a => a.id === t.account);
    const c = cm[t.cat];
    box.append(h('button', { class: 'tx' + (!t.cat ? ' open' : '') + (c?.kind === 'skip' ? ' skip' : ''), onclick: () => editTx(t) },
      h('span', { class: 'tx-icon' }, t.splits?.length ? '🧩' : c?.icon || '❓'),
      h('span', { class: 'tx-main' },
        h('span', { class: 'tx-payee' }, txLabel(t)),
        h('span', { class: 'tx-sub muted small' },
          t.splits?.length ? parts.map(p => cm[p.cat]?.icon || '❓').join(' ') + ' aufgeteilt' : (c?.name || 'Kategorie wählen'),
          t.amazonOrder ? ' · 📦 Amazon' : '', acc ? ` · ${acc.icon}` : '', t.note ? ` · ${t.note}` : '')),
      h('span', { class: 'tx-amt' + (t.amount > 0 ? ' pos' : '') }, euro(t.amount))));
  }
}

function catPicker(selected, onPick, { includeSkip = true } = {}) {
  const cats = allCats(S.meta).filter(c => !c.hidden && (includeSkip || c.kind !== 'skip'));
  const box = h('div', { class: 'cat-grid' });
  const draw = (sel) => {
    box.replaceChildren(...Object.entries(GROUPS).flatMap(([g, gname]) => {
      const cs = cats.filter(c => c.group === g); if (!cs.length) return [];
      return [h('div', { class: 'cat-grid-head small muted' }, gname),
        ...cs.map(c => h('button', { class: 'cat-pick' + (c.id === sel ? ' on' : ''), onclick: () => { draw(c.id); onPick(c.id); } }, h('span', {}, c.icon), h('span', { class: 'small' }, c.name)))];
    }));
  };
  draw(selected);
  return box;
}

function editTx(tx) {
  const isNew = !tx;
  const t = tx ? { ...tx } : { id: newId(), date: new Date().toISOString().slice(0, 10), amount: 0, payee: '', text: '', account: 'bar', manual: true, source: 'manual' };
  let cat = t.cat && t.cat !== 'amazon_split' ? t.cat : null;
  let splits = t.splits ? t.splits.map(s => ({ ...s })) : null;
  const pattern = h('input', { type: 'text', value: rulePatternFor(t) });
  const learn = h('input', { type: 'checkbox', checked: !isNew && !t.manual });
  const note = h('input', { type: 'text', value: t.note || '', placeholder: 'Notiz' });
  const amountIn = h('input', { type: 'text', inputmode: 'decimal', value: isNew ? '' : String(-t.amount).replace('.', ','), placeholder: 'Betrag (Ausgabe positiv)' });
  const payeeIn = h('input', { type: 'text', value: t.payee, placeholder: 'Wofür / bei wem' });
  const dateIn = h('input', { type: 'date', value: t.date });
  const splitBox = h('div', {});
  const cm = catMap(S.meta);

  const drawSplits = () => {
    splitBox.replaceChildren();
    if (!splits) return;
    const rest = round2(t.amount - splits.reduce((a, s) => a + s.amount, 0));
    splits.forEach((s, i) => {
      const sel = h('select', {}, ...allCats(S.meta).filter(c => !c.hidden).map(c => h('option', { value: c.id, selected: c.id === s.cat }, `${c.icon} ${c.name}`)));
      sel.addEventListener('change', () => { s.cat = sel.value; });
      const amt = h('input', { type: 'text', inputmode: 'decimal', class: 'split-amt', value: String(-s.amount).replace('.', ',') });
      amt.addEventListener('change', () => { s.amount = -parseNum(amt.value); drawSplits(); });
      splitBox.append(h('div', { class: 'split-row' }, sel, amt, h('button', { class: 'icon-btn sm', onclick: () => { splits.splice(i, 1); if (!splits.length) splits = null; drawSplits(); } }, '✕')));
    });
    splitBox.append(h('div', { class: 'row space small' }, h('span', { class: rest ? 'st-text-over' : 'muted' }, rest ? `Noch zu verteilen: ${euro(-rest)}` : 'Vollständig aufgeteilt ✓'),
      h('button', { class: 'btn sm', onclick: () => { splits.push({ cat: 'sonstiges', amount: rest }); drawSplits(); } }, '＋ Teil')));
  };
  drawSplits();

  const order = t.amazonOrder ? S.amazon[t.amazonOrder] : null;
  const accSel = h('select', {}, ...[...(S.meta.accounts || []), { id: 'bar', name: 'Bargeld', icon: '💶' }].map(a => h('option', { value: a.id, selected: a.id === t.account }, `${a.icon} ${a.name}`)));

  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, isNew ? 'Neue Buchung' : txLabel(t)), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    isNew ? h('div', {}, h('label', {}, 'Betrag', amountIn), h('label', {}, 'Wofür', payeeIn), h('label', {}, 'Datum', dateIn), h('label', {}, 'Konto', accSel))
      : h('div', { class: 'tx-detail' },
        h('div', { class: 'tx-big' + (t.amount > 0 ? ' pos' : '') }, euro(t.amount)),
        h('div', { class: 'small muted' }, `${fmtDay(t.date)} · ${(S.meta.accounts || []).find(a => a.id === t.account)?.name || t.account}`),
        t.text ? h('div', { class: 'small tx-text' }, t.text) : null,
        t.catBy ? h('div', { class: 'small muted' }, { auto: '🤖 automatisch zugeordnet', regel: '📏 per eigener Regel', amazon: '📦 aus Amazon-Bestellung', hand: '✋ von Hand' }[t.catBy] || '') : null),
    order ? h('div', { class: 'card amz-inline' },
      h('div', { class: 'card-head' }, `📦 Amazon ${order.id}`),
      h('div', { class: 'small muted' }, order.ours ? `Lieferung an ${S.meta.amazonAddress}` : `Andere Lieferadresse: ${order.address || 'unbekannt'}`),
      ...order.items.map(it => h('div', { class: 'small' }, `${cm[it.cat]?.icon || '❓'} ${it.title.slice(0, 70)} · ${euro(it.price)}`))) : null,
    h('h3', {}, 'Kategorie'),
    splits ? null : catPicker(cat, (c) => { cat = c; }),
    splitBox,
    !splits ? h('button', { class: 'link small', onclick: (e) => { splits = [{ cat: cat || 'sonstiges', amount: t.amount }]; e.target.remove(); $('.cat-grid', $('#sheetBody'))?.remove(); drawSplits(); } }, '🧩 Auf mehrere Kategorien aufteilen') : null,
    !isNew ? h('label', { class: 'check' }, learn, ' Künftig immer so zuordnen, wenn der Text enthält:') : null,
    !isNew ? pattern : null,
    h('label', {}, 'Notiz', note),
    h('div', { class: 'row' },
      (isNew || t.manual) && !isNew ? h('button', { class: 'btn danger', onclick: async () => { if (confirm('Buchung löschen?')) { closeSheet(); await store.deleteTx(t.id); } } }, 'Löschen') : null,
      h('button', { class: 'btn primary', onclick: async () => {
        if (splits) {
          const rest = round2(t.amount - splits.reduce((a, s) => a + s.amount, 0));
          if (Math.abs(rest) > 0.009) return toast('Die Teile ergeben nicht den Gesamtbetrag.');
        }
        if (isNew) {
          const amt = parseNum(amountIn.value); if (!amt) return toast('Betrag fehlt');
          const nt = { ...t, amount: -amt, payee: payeeIn.value.trim() || 'Barausgabe', date: dateIn.value, account: accSel.value, cat, catBy: 'hand', note: note.value.trim(), createdAt: Date.now() };
          closeSheet(); await store.putTxs([nt]); month = monthOf(nt.date); render(); return;
        }
        const patch = splits ? { splits, cat: 'amazon_split', catBy: 'hand', manual: true, note: note.value.trim() }
          : { cat, splits: null, catBy: 'hand', manual: true, note: note.value.trim() };
        closeSheet();
        await store.updateTx(t.id, patch);
        if (!splits && cat && learn.checked && pattern.value.trim()) await addRule(pattern.value.trim(), cat, t);
        render();
      } }, 'Speichern'))));
}

async function addRule(pat, cat, tx) {
  const rules = [...(S.meta.rules || []).filter(r => normText(r.pattern).trim() !== normText(pat).trim()), { id: newId(), pattern: pat, cat, dir: tx.amount > 0 ? 'in' : 'out' }];
  await store.setMeta({ rules });
  // Regel gleich auf alle bisher automatisch/ungeordneten Buchungen anwenden
  const n = await reapplyRules();
  toast(`Regel gespeichert${n ? `, ${n} weitere Buchung${n > 1 ? 'en' : ''} zugeordnet` : ''}`);
}
async function reapplyRules() {
  const patches = [];
  for (const t of Object.values(S.tx)) {
    if (t.manual || t.catBy === 'amazon') continue;
    const n = autoCategorize(t, S.meta);
    if (n.cat !== t.cat) patches.push([t.id, { cat: n.cat, catBy: n.catBy }]);
  }
  if (patches.length) await store.updateTxs(patches);
  return patches.length;
}

// ----- Budgets -----
function renderBudgets() {
  const v = view(); v.replaceChildren(monthNav());
  const override = S.meta.budgetMonths?.[month] || {};
  let mode = Object.keys(override).length ? 'month' : 'default';
  const sum = summarize(S, month);
  v.append(h('div', { class: 'card' },
    h('div', { class: 'card-head' }, `Budget gesamt: ${euro0(sum.budgetTotal)} / Monat`),
    h('div', { class: 'small muted' }, `Einnahmen ${monthName(month)}: ${euro0(sum.income)}. Normale Monatsbudgets gelten für jeden Monat. Für einzelne Monate (z. B. Dezember: Geschenke) kannst du abweichende Werte setzen.`),
    h('div', { class: 'row' },
      h('button', { class: 'btn sm', onclick: async () => {
        const sug = suggestBudgets(S, month);
        if (!Object.values(sug).some(Boolean)) return toast('Noch zu wenige Buchungen für einen Vorschlag.');
        if (!confirm('Normale Budgets auf den Durchschnitt der letzten 3 Monate setzen (aufgerundet auf 10 €)?')) return;
        await store.setMeta({ budgets: { ...S.meta.budgets, ...sug } }); toast('Budgets angepasst');
      } }, '✨ Aus den letzten 3 Monaten vorschlagen'))));

  const modeChips = h('div', { class: 'chips' });
  const listBox = h('div', {});
  const draw = () => {
    modeChips.replaceChildren(
      h('button', { class: 'chip' + (mode === 'default' ? ' on' : ''), onclick: () => { mode = 'default'; draw(); } }, 'Normales Monatsbudget'),
      h('button', { class: 'chip' + (mode === 'month' ? ' on' : ''), onclick: () => { mode = 'month'; draw(); } }, `Nur ${monthName(month)}`));
    listBox.replaceChildren();
    for (const [g, gname] of Object.entries(GROUPS)) {
      const cats = allCats(S.meta).filter(c => c.group === g && c.kind === 'out');
      if (!cats.length) continue;
      listBox.append(h('h3', { class: 'sec' }, gname));
      const box = h('div', { class: 'card list' });
      cats.forEach(c => {
        const base = S.meta.budgets?.[c.id] ?? 0; const ov = override[c.id];
        const val = mode === 'month' ? (ov ?? base) : base;
        const inp = h('input', { type: 'text', inputmode: 'decimal', class: 'budget-inp' + (mode === 'month' && ov != null ? ' ov' : ''), value: String(val).replace('.', ',') });
        inp.addEventListener('change', async () => {
          const n = Math.max(0, parseNum(inp.value));
          if (mode === 'default') await store.setMeta({ budgets: { ...S.meta.budgets, [c.id]: n } });
          else await store.setMeta({ budgetMonths: { ...(S.meta.budgetMonths || {}), [month]: { ...(S.meta.budgetMonths?.[month] || {}), [c.id]: n } } });
          toast(`${c.name}: ${euro0(n)}`);
        });
        box.append(h('div', { class: 'budget-row' + (c.hidden ? ' dim' : '') },
          h('span', { class: 'cat-name' }, `${c.icon} ${c.name}`),
          mode === 'month' && ov != null ? h('button', { class: 'icon-btn sm', title: 'Abweichung entfernen', onclick: async () => {
            const m = { ...(S.meta.budgetMonths?.[month] || {}) }; delete m[c.id];
            await store.setMeta({ budgetMonths: { ...(S.meta.budgetMonths || {}), [month]: m } }); render();
          } }, '↺') : null,
          h('span', { class: 'budget-field' }, inp, ' €'),
          h('button', { class: 'icon-btn sm', title: c.hidden ? 'Einblenden' : 'Ausblenden', onclick: async () => {
            const hid = new Set(S.meta.hiddenCats || []); hid.has(c.id) ? hid.delete(c.id) : hid.add(c.id);
            await store.setMeta({ hiddenCats: [...hid] }); render();
          } }, c.hidden ? '👁️‍🗨️' : '👁️')));
      });
      listBox.append(box);
    }
  };
  draw();
  v.append(modeChips, listBox);

  // eigene Kategorie
  const name = h('input', { type: 'text', placeholder: 'Neue Kategorie, z. B. Haustier' });
  const icon = h('input', { type: 'text', placeholder: '🐶', class: 'icon-inp' });
  const grp = h('select', {}, ...Object.entries(GROUPS).filter(([g]) => !['in', 'skip'].includes(g)).map(([g, n]) => h('option', { value: g }, n)));
  v.append(h('h3', { class: 'sec' }, 'Eigene Kategorie'), h('div', { class: 'card' },
    h('div', { class: 'row' }, icon, name), h('div', { class: 'row' }, grp,
      h('button', { class: 'btn primary', onclick: async () => {
        const n = name.value.trim(); if (!n) return;
        const id = 'c_' + normText(n).trim().replace(/[^a-z0-9]+/g, '_').slice(0, 20);
        await store.setMeta({ customCats: [...(S.meta.customCats || []), { id, name: n, icon: icon.value.trim() || '🏷️', group: grp.value, kind: 'out' }], budgets: { ...S.meta.budgets, [id]: 0 } });
        toast('Kategorie angelegt'); render();
      } }, 'Anlegen'))));
}

// ----- Import -----
function renderImport() {
  const v = view(); v.replaceChildren();
  const accounts = S.meta.accounts || [];
  const accSel = h('select', {}, ...accounts.map(a => h('option', { value: a.id }, `${a.icon} ${a.name}`)));
  const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain', multiple: true, style: 'display:none' });
  const result = h('div', { class: 'small' });
  file.addEventListener('change', async () => {
    const acc = accounts.find(a => a.id === accSel.value);
    for (const f of file.files) {
      try { result.append(h('div', {}, `✅ ${f.name}: ${await importStatement(acc, await f.arrayBuffer())}`)); }
      catch (e) { console.error(e); result.append(h('div', { class: 'err' }, `⚠️ ${f.name}: ${e.message}`)); }
    }
    file.value = '';
  });
  const counts = Object.fromEntries(accounts.map(a => [a.id, Object.values(S.tx).filter(t => t.account === a.id)]));
  v.append(h('h3', { class: 'sec' }, '🏦 Kontoumsätze (CSV)'), h('div', { class: 'card' },
    h('div', { class: 'small muted' }, 'Im Online-Banking bzw. bei PayPal/Amex die Umsätze als CSV exportieren und hier hochladen. Doppelte Buchungen werden erkannt, ihr könnt also ruhig überlappende Zeiträume importieren.'),
    h('label', { class: 'lbl' }, 'Konto', accSel),
    h('button', { class: 'btn primary', onclick: () => file.click() }, '📄 CSV-Datei wählen'), file, result,
    h('details', { class: 'small' }, h('summary', {}, 'Wo finde ich den Export?'),
      h('ul', {},
        h('li', {}, h('b', {}, 'Girokonto (Sparkasse/Volksbank/DKB/ING…): '), 'Umsätze → Zeitraum wählen → Export/Download „CSV“ (bei Sparkasse „CSV-CAMT“).'),
        h('li', {}, h('b', {}, 'PayPal: '), 'paypal.com → Aktivitäten → Kontoauszüge → „Aktivitäten herunterladen“ → CSV, „Alle Transaktionen“.'),
        h('li', {}, h('b', {}, 'Miles & More Kreditkarte: '), 'Online-Kartenkonto → Umsätze → Export als CSV.'),
        h('li', {}, h('b', {}, 'American Express: '), 'americanexpress.de → Umsätze → „Herunterladen“ → CSV.'))),
    h('div', { class: 'acc-counts small muted' }, ...accounts.map(a => {
      const l = counts[a.id]; const last = l.map(t => t.date).sort().pop();
      return h('div', {}, `${a.icon} ${a.name}: ${l.length} Buchungen${last ? `, zuletzt ${fmtDay(last)}` : ''}${S.meta.bank?.links?.[a.id]?.lastSync ? ' · 🔄 automatisch' : ''}`);
    }))));

  // Amazon
  const amzFile = h('input', { type: 'file', accept: '.zip,.csv,application/zip,text/csv', style: 'display:none' });
  const amzRes = h('div', { class: 'small' });
  amzFile.addEventListener('change', async () => {
    const f = amzFile.files[0]; if (!f) return;
    try { amzRes.replaceChildren(h('div', {}, '⏳ Lese Datei…')); amzRes.replaceChildren(h('div', {}, `✅ ${await importAmazon(f)}`)); }
    catch (e) { console.error(e); amzRes.replaceChildren(h('div', { class: 'err' }, `⚠️ ${e.message}`)); }
    amzFile.value = '';
  });
  const addr = h('input', { type: 'text', value: S.meta.amazonAddress });
  addr.addEventListener('change', async () => {
    await store.setMeta({ amazonAddress: addr.value.trim() });
    const orders = prepareOrders(Object.values(S.amazon), { ...S.meta, amazonAddress: addr.value.trim() });
    await store.putAmazon(orders); toast('Adresse gespeichert');
  });
  const orders = Object.values(S.amazon).sort((a, b) => b.date.localeCompare(a.date));
  const ours = orders.filter(o => o.ours);
  const linked = new Set(Object.values(S.tx).filter(t => t.amazonOrder).map(t => t.amazonOrder));
  v.append(h('h3', { class: 'sec' }, '📦 Amazon-Bestellungen'), h('div', { class: 'card' },
    h('div', { class: 'small muted' }, 'Auf dem Kontoauszug steht bei Amazon nur „Amazon“. Mit eurem Bestellverlauf teilt die App jede Amazon-Buchung auf die Kategorien der bestellten Artikel auf. Es zählen nur Bestellungen an diese Lieferadresse, alle anderen werden als „Nicht unser Haushalt“ markiert:'),
    h('label', { class: 'lbl' }, 'Lieferadresse des Haushalts', addr),
    h('button', { class: 'btn primary', onclick: () => amzFile.click() }, '📦 Amazon-Datenexport wählen (ZIP oder CSV)'), amzFile, amzRes,
    h('details', { class: 'small' }, h('summary', {}, 'So bekommt ihr den Bestellverlauf'),
      h('ol', {},
        h('li', {}, 'amazon.de → Konto → „Datenschutz“ → „Ihre Daten anfordern“ (oder direkt amazon.de/hz/privacy-central/data-requests/preview.html).'),
        h('li', {}, '„Ihre Bestellungen“ auswählen und Anfrage absenden, per E-Mail bestätigen.'),
        h('li', {}, 'Nach einigen Stunden bis Tagen kommt eine E-Mail mit dem Download. Die ZIP-Datei direkt hier hochladen.'),
        h('li', {}, 'Am besten alle paar Wochen wiederholen. Bestellungen werden nicht doppelt angelegt.'))),
    orders.length ? h('div', { class: 'small muted' }, `${orders.length} Bestellungen, davon ${ours.length} an eure Adresse, ${[...linked].length} mit einer Buchung verknüpft.`) : null));
  if (ours.length) {
    const cm = catMap(S.meta);
    const box = h('div', { class: 'card list' });
    ours.slice(0, 30).forEach(o => box.append(h('div', { class: 'amz-order' },
      h('div', { class: 'row space small' }, h('b', {}, `${fmtDay(o.date)} · ${euro(o.total)}`), h('span', { class: 'muted' }, linked.has(o.id) ? '🔗 verknüpft' : 'noch keine Buchung')),
      ...o.items.map((it, i) => h('button', { class: 'amz-item', onclick: () => pickAmazonCat(o, i) }, h('span', {}, cm[it.cat]?.icon || '❓'), h('span', { class: 'amz-title' }, it.title), h('span', { class: 'muted' }, euro(it.price)))))));
    v.append(h('h3', { class: 'sec' }, 'Letzte Bestellungen (antippen zum Ändern)'), box);
  }

  // Bank-Abruf
  v.append(h('h3', { class: 'sec' }, '🔄 Automatischer Bankabruf'), h('div', { class: 'card small' },
    h('p', {}, 'Vorbereitet: Ein täglicher Abruf über die PSD2-Schnittstelle (Anbieter Enable Banking, Modus „nur eigene Konten“) holt die Umsätze aller Konten und ordnet sie automatisch zu. Die Zugangsdaten liegen nie in der App, sondern nur als geheime Einstellungen im GitHub-Repo.'),
    h('p', { class: 'muted' }, 'Status: ', Object.keys(S.meta.bank?.links || {}).length ? `${Object.keys(S.meta.bank.links).length} Konto/Konten verbunden` : 'noch nicht eingerichtet (siehe EINRICHTUNG.md).'),
    store.fid ? h('p', { class: 'muted' }, 'ID dieses Haushaltsbuchs (Secret FINANCE_ID): ', h('code', { style: 'user-select:all;word-break:break-all' }, store.fid), ' ',
      h('button', { class: 'link', onclick: async () => { try { await navigator.clipboard.writeText(store.fid); toast('ID kopiert'); } catch { toast('Bitte markieren und kopieren'); } } }, 'kopieren')) : null));

  // Sicherung
  v.append(h('h3', { class: 'sec' }, '💾 Sicherung'), h('div', { class: 'card' },
    h('button', { class: 'btn', onclick: () => {
      const blob = new Blob([JSON.stringify(store.exportAll(), null, 1)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(blob), download: `haushaltsbuch-${new Date().toISOString().slice(0, 10)}.json` }); a.click();
    } }, 'Alles als Datei sichern (JSON)')));
}

function pickAmazonCat(order, idx) {
  const it = order.items[idx];
  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, 'Artikel zuordnen'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    h('p', { class: 'small' }, it.title), h('p', { class: 'small muted' }, euro(it.price)),
    catPicker(it.cat, async (c) => {
      const items = order.items.map((x, i) => i === idx ? { ...x, cat: c } : x);
      const updated = { ...order, items };
      await store.updateAmazon(order.id, { items });
      await store.setMeta({ amazonLearned: { ...(S.meta.amazonLearned || {}), [normText(it.title).trim().slice(0, 300)]: c } });
      const patches = resplitForOrder({ ...S, amazon: { ...S.amazon, [order.id]: updated } }, updated);
      if (patches.length) await store.updateTxs(patches);
      closeSheet(); toast('Zugeordnet');
    }, { includeSkip: false })));
}

async function importStatement(acc, buf) {
  const text = decodeBytes(buf);
  const { txs, skipped, format } = parseStatement(text, { format: acc.format || 'auto' });
  const ids = txIdsFor(acc.id, txs);
  // Dubletten: gleiche ID, oder gleiche Buchung (Datum+Betrag) schon aus einer anderen Quelle (z. B. Bankabruf)
  const existing = Object.values(S.tx).filter(t => t.account === acc.id);
  const byKey = {}; existing.forEach(t => { const k = `${t.date}|${t.amount.toFixed(2)}`; byKey[k] = (byKey[k] || 0) + 1; });
  const fresh = []; let dupes = 0;
  txs.forEach((t, i) => {
    if (S.tx[ids[i]]) { dupes++; return; }
    const k = `${t.date}|${t.amount.toFixed(2)}`;
    if (byKey[k] > 0 && existing.some(e => e.date === t.date && e.amount === t.amount && e.source !== 'csv')) { byKey[k]--; dupes++; return; }
    const { extId, ...rest } = t;
    fresh.push(autoCategorize({ ...rest, id: ids[i], account: acc.id, source: 'csv', importedAt: Date.now() }, S.meta));
  });
  if (fresh.length) await store.putTxs(fresh);
  let amz = 0;
  if (Object.keys(S.amazon).length) { const p = matchAmazon(S); if (p.length) { await store.updateTxs(p); amz = p.length; } }
  const auto = fresh.filter(t => t.cat).length;
  if (fresh.length) { const last = fresh.map(t => t.date).sort().pop(); month = monthOf(last); }
  return `${fresh.length} neu (${auto} automatisch zugeordnet${amz ? `, ${amz} Amazon` : ''}), ${dupes} schon vorhanden${skipped ? `, ${skipped} übersprungen` : ''}${format !== 'bank' ? ` · Format: ${format}` : ''}`;
}

async function importAmazon(file) {
  const buf = await file.arrayBuffer();
  let texts = [];
  if (/\.zip$/i.test(file.name) || new Uint8Array(buf.slice(0, 2))[0] === 0x50) {
    const files = await readZip(buf, isAmazonOrderCsv);
    if (!files.length) throw new Error('In der ZIP-Datei wurde kein Bestellverlauf (Retail.OrderHistory…csv) gefunden.');
    texts = files.map(f => decodeBytes(f.bytes));
  } else texts = [decodeBytes(buf)];
  let orders = texts.flatMap(t => parseAmazonOrders(t));
  orders = prepareOrders(orders, S.meta);
  // bereits geänderte Artikel-Kategorien nicht überschreiben
  orders = orders.map(o => { const old = S.amazon[o.id]; if (!old) return o; return { ...o, items: o.items.map((it, i) => old.items?.[i]?.title === it.title ? { ...it, cat: old.items[i].cat } : it) }; });
  await store.putAmazon(orders);
  const p = matchAmazon(S);
  if (p.length) await store.updateTxs(p);
  const ours = orders.filter(o => o.ours).length;
  return `${orders.length} Bestellungen gelesen: ${ours} an eure Adresse, ${orders.length - ours} an andere Adressen (werden ignoriert). ${p.length} Amazon-Buchungen zugeordnet.`;
}

// ---------- Einstellungen ----------
function openSettings() {
  const accBox = h('div', { class: 'card list' });
  const drawAcc = () => {
    accBox.replaceChildren(...(S.meta.accounts || []).map((a, i) => h('div', { class: 'budget-row' },
      h('span', { class: 'cat-name' }, `${a.icon} ${a.name}`), h('span', { class: 'muted small' }, a.type),
      h('button', { class: 'icon-btn sm', onclick: async () => {
        const n = prompt('Name des Kontos', a.name); if (!n) return;
        const accounts = S.meta.accounts.map((x, j) => j === i ? { ...x, name: n.trim() } : x);
        await store.setMeta({ accounts }); drawAcc();
      } }, '✏️'),
      h('button', { class: 'icon-btn sm', onclick: async () => {
        if (Object.values(S.tx).some(t => t.account === a.id)) return toast('Konto hat Buchungen und kann nicht gelöscht werden.');
        if (!confirm(`${a.name} entfernen?`)) return;
        await store.setMeta({ accounts: S.meta.accounts.filter(x => x.id !== a.id) }); drawAcc();
      } }, '🗑️'))));
  };
  drawAcc();
  const newAccName = h('input', { type: 'text', placeholder: 'z. B. Tagesgeld, Barclaycard' });
  const newAccType = h('select', {}, h('option', { value: 'giro' }, 'Bankkonto'), h('option', { value: 'kreditkarte' }, 'Kreditkarte'), h('option', { value: 'paypal' }, 'PayPal'), h('option', { value: 'sonstiges' }, 'Sonstiges'));

  const cm = catMap(S.meta);
  const rulesBox = h('div', { class: 'card list' });
  const drawRules = () => {
    const rules = S.meta.rules || [];
    rulesBox.replaceChildren(...(rules.length ? rules : []).map(r => h('div', { class: 'budget-row' },
      h('span', { class: 'cat-name small' }, `„${r.pattern}“ → ${cm[r.cat]?.icon || ''} ${cm[r.cat]?.name || r.cat}`),
      h('button', { class: 'icon-btn sm', onclick: async () => { await store.setMeta({ rules: S.meta.rules.filter(x => x.id !== r.id) }); drawRules(); } }, '🗑️'))));
    if (!rules.length) rulesBox.append(h('div', { class: 'small muted' }, 'Noch keine eigenen Regeln. Sie entstehen, wenn du bei einer Buchung „Künftig immer so zuordnen“ anhakst.'));
  };
  drawRules();

  const members = store.mode === 'cloud' ? (() => {
    const inv = h('input', { type: 'email', placeholder: 'E-Mail des Partners' });
    return h('div', {},
      h('h3', {}, '👫 Mitglieder'),
      h('div', { class: 'card list' }, ...(S.meta.memberEmails || []).map(e => h('div', { class: 'budget-row' }, h('span', { class: 'cat-name small' }, e + (e === store.email() ? ' (du)' : '')),
        e !== store.email() ? h('button', { class: 'icon-btn sm', onclick: async () => { if (confirm(`${e} entfernen?`)) { await store.removeMember(e); closeSheet(); } } }, '🗑️') : null))),
      h('div', { class: 'row' }, inv, h('button', { class: 'btn primary', onclick: async () => { try { await store.invite(inv.value); toast('Eingeladen. Jetzt mit dieser E-Mail ein Konto erstellen.'); closeSheet(); } catch (e) { toast(errText(e)); } } }, 'Einladen')),
      h('p', { class: 'small muted' }, 'Die eingeladene Person öffnet die App, erstellt mit genau dieser E-Mail ein Konto und bestätigt die E-Mail. Danach sieht sie dasselbe Haushaltsbuch.'),
      h('p', { class: 'small' }, `Angemeldet als ${store.email()}`),
      h('button', { class: 'btn', onclick: async () => { if (confirm('Abmelden? Die Daten bleiben gespeichert.')) { await store.signOut(); location.reload(); } } }, 'Abmelden'));
  })() : h('div', {},
    h('h3', {}, '☁️ Gemeinsam nutzen'),
    h('p', { class: 'small' }, 'Gerade liegen die Daten nur auf diesem Gerät. Mit einem Konto werden sie geschützt zwischen euren iPhones synchronisiert. Bereits eingegebene Daten werden übernommen.'),
    window.FIREBASE_CONFIG?.apiKey ? h('button', { class: 'btn primary', onclick: () => { localStorage.removeItem('hhb-mode'); location.reload(); } }, 'Konto anlegen / anmelden') : h('p', { class: 'small muted' }, 'Firebase ist nicht eingerichtet.'));

  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, 'Einstellungen'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    members,
    h('h3', {}, '🏦 Konten'), accBox,
    h('div', { class: 'row' }, newAccName, newAccType),
    h('button', { class: 'btn', onclick: async () => {
      const n = newAccName.value.trim(); if (!n) return;
      const icon = { giro: '🏦', kreditkarte: '💳', paypal: '🅿️', sonstiges: '👛' }[newAccType.value];
      await store.setMeta({ accounts: [...(S.meta.accounts || []), { id: newId(), name: n, icon, type: newAccType.value, format: newAccType.value === 'paypal' ? 'paypal' : 'auto' }] });
      newAccName.value = ''; drawAcc();
    } }, '＋ Konto hinzufügen'),
    h('h3', {}, '📏 Eigene Zuordnungsregeln'), rulesBox,
    h('button', { class: 'btn', onclick: async () => { const n = await reapplyRules(); const p = matchAmazon(S); if (p.length) await store.updateTxs(p); toast(`${n + p.length} Buchungen neu zugeordnet`); } }, 'Regeln auf alle Buchungen neu anwenden'),
    h('p', { class: 'small muted' }, 'Von Hand gesetzte Kategorien bleiben dabei unverändert.')));
}

// ---------- Sheet ----------
function openSheet(content) { $('#sheetBody').replaceChildren(content); $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); document.activeElement?.blur?.(); if (S) render(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });
$('#btnSettings').addEventListener('click', () => { if (S) openSettings(); });

// Rückkehr von der Bank-Freigabe (Enable Banking leitet mit ?code=…&state=eb-… hierher zurück)
const qs = new URLSearchParams(location.search);
if (qs.get('code') && (qs.get('state') || '').startsWith('eb-')) {
  const code = qs.get('code'); history.replaceState(null, '', location.pathname);
  openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, '🏦 Bankfreigabe erteilt'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    h('p', { class: 'small' }, 'Kopiere diesen Code und starte in GitHub die Aktion „Bank verbinden“ mit mode = finish (oder schick ihn Claude). Der Code gilt nur kurz.'),
    h('div', { class: 'code' }, code),
    h('button', { class: 'btn primary', onclick: async () => { await navigator.clipboard?.writeText(code); toast('Code kopiert'); } }, 'Code kopieren')));
}

start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
