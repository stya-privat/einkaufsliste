// Verträge & Fristen: Versicherungen, Abos, Kündigungsfristen und sonstige Termine (TÜV, Ausweis, Steuer …)
import { createStore, newId, householdId } from './store.js';
import {
  CATEGORIES, catOf, INTERVALS, ACCOUNTS, PEOPLE, RENEWALS, REPEATS,
  today, deDate, relDays, daysBetween, nextCancel, noticeText, monthly, isActive,
  costSummary, agenda, advanceFrist, buildIcs, cancelLetter,
} from './logic.js';

// Bereiche der Familien-App (weitere Seiten werden hier ergänzt)
const MODULES = [
  { href: 'index.html', icon: '🛒', name: 'Einkauf', mod: 'einkauf' },
  { href: 'vertraege.html', icon: '📑', name: 'Verträge', on: true },
];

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
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), 2400); };
const euro = (n) => (Number(n) || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const num = (s) => { const n = parseFloat(String(s).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const numStr = (n) => n == null || n === '' || n === 0 ? '' : Number(n).toFixed(2).replace('.', ',');
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const me = () => localStorage.getItem('ekl-name') || '';

// ---------- Zustand ----------
let store; let S = { items: {} };
let tab = localStorage.getItem('vtr-tab') || 'anstehend';
const all = () => Object.values(S.items);
const contracts = () => all().filter(c => c.kind === 'vertrag');
const fristen = () => all().filter(c => c.kind === 'frist');

// ---------- Vorlagen ----------
const nextDate = (mm, dd) => { const t = today(); let d = `${t.slice(0, 4)}-${mm}-${dd}`; if (d < t) d = `${+t.slice(0, 4) + 1}-${mm}-${dd}`; return d; };
const C_PRESETS = [
  { name: 'Privathaftpflicht', category: 'versicherung', interval: 12, minTerm: 12, renewal: 12, noticeN: 3 },
  { name: 'Hausrat', category: 'versicherung', interval: 12, minTerm: 12, renewal: 12, noticeN: 3 },
  { name: 'Kfz-Versicherung', category: 'mobil', interval: 12, renewal: 12, noticeN: 1, endDate: () => nextDate('12', '31') },
  { name: 'Rechtsschutz', category: 'versicherung', interval: 12, minTerm: 12, renewal: 12, noticeN: 3 },
  { name: 'Zahnzusatz', category: 'versicherung', interval: 1, minTerm: 12, renewal: 12, noticeN: 3 },
  { name: 'Strom', category: 'energie', interval: 1, minTerm: 12, renewal: 0, noticeN: 1 },
  { name: 'Gas', category: 'energie', interval: 1, minTerm: 12, renewal: 0, noticeN: 1 },
  { name: 'Handyvertrag', category: 'telekom', interval: 1, minTerm: 24, renewal: 0, noticeN: 1 },
  { name: 'Internet', category: 'telekom', interval: 1, minTerm: 24, renewal: 0, noticeN: 1 },
  { name: 'Netflix', category: 'abo', interval: 1, renewal: 0, noticeN: 0, account: 'PayPal' },
  { name: 'Spotify', category: 'abo', interval: 1, renewal: 0, noticeN: 0, account: 'PayPal' },
  { name: 'Amazon Prime', category: 'abo', interval: 12, renewal: 12, noticeN: 0 },
  { name: 'Fitnessstudio', category: 'verein', interval: 1, minTerm: 12, renewal: 0, noticeN: 1 },
  { name: 'Rundfunkbeitrag', category: 'wohnen', interval: 3, amount: 55.08, renewal: 0, noticeN: 0 },
  { name: 'Kita', category: 'kind', interval: 1, renewal: 0, noticeN: 3, who: 'Valentin' },
];
const F_PRESETS = [
  { name: 'TÜV / Hauptuntersuchung', repeat: 24, lead: 30 },
  { name: 'Steuererklärung', repeat: 12, lead: 60, date: () => nextDate('07', '31') },
  { name: 'Personalausweis läuft ab', repeat: 0, lead: 90 },
  { name: 'Reisepass läuft ab', repeat: 0, lead: 120 },
  { name: 'Kinderreisepass Valentin', repeat: 0, lead: 90, who: 'Valentin' },
  { name: 'Reifenwechsel', repeat: 6, lead: 14 },
  { name: 'Rauchmelder prüfen', repeat: 12, lead: 7 },
  { name: 'Zahnarzt-Kontrolle (Bonusheft)', repeat: 6, lead: 21 },
  { name: 'Führerschein-Umtausch', repeat: 0, lead: 90 },
];

// ---------- Rendering ----------
function renderModules() {
  $('#modules').replaceChildren(...MODULES.map(m => h('a', {
    href: m.href, class: m.on ? 'on' : null, 'aria-current': m.on ? 'page' : null,
    onclick: m.mod ? () => localStorage.setItem('ekl-module', m.mod) : null,
  }, m.icon, ' ', m.name)));
}

const TABS = [
  { id: 'anstehend', icon: '⏰', name: 'Anstehend' },
  { id: 'vertraege', icon: '📑', name: 'Verträge' },
  { id: 'fristen', icon: '📌', name: 'Fristen' },
  { id: 'kosten', icon: '💶', name: 'Kosten' },
];
function renderTabs(ag) {
  const due = ag.filter(a => a.level !== 'later').length;
  $('#tabbar').replaceChildren(...TABS.map(t => h('button', {
    class: 'tab' + (tab === t.id ? ' active' : ''),
    onclick: () => { tab = t.id; localStorage.setItem('vtr-tab', tab); render(); window.scrollTo(0, 0); },
  }, h('span', { class: 'tab-icon' }, t.icon, t.id === 'anstehend' && due ? h('span', { class: 'badge hot' }, due) : null), h('span', { class: 'tab-label' }, t.name))));
}

function levelText(a) {
  if (a.kind === 'kuendigung') return a.days === 0 ? 'Heute letzter Tag zum Kündigen' : a.days === 1 ? 'Morgen letzter Tag zum Kündigen' : a.days < 60 ? `Noch ${a.days} Tage zum Kündigen` : `Kündigen bis ${deDate(a.date)}`;
  if (a.kind === 'ende') return `Endet ${relDays(a.days)}`;
  return a.days < 0 ? `Überfällig (${relDays(a.days)})` : `Fällig ${relDays(a.days)}`;
}
function agendaRow(a) {
  const [, m, d] = a.date.split('-');
  const sub = a.kind === 'kuendigung' ? `sonst Verlängerung · Ende wäre ${deDate(a.end)}`
    : a.kind === 'ende' ? 'gekündigt · läuft aus'
    : [REPEATS.find(r => r.v === Number(a.c.repeat || 0))?.name, a.c.who && a.c.who !== 'Familie' ? a.c.who : null].filter(Boolean).join(' · ');
  return h('button', { class: `ag lv-box-${a.level}`, onclick: () => openDetail(a.c) },
    h('div', { class: 'ag-date' }, h('div', { class: 'ag-day' }, +d), h('div', { class: 'ag-mon' }, MONTHS[+m - 1])),
    h('div', { class: 'ag-body' },
      h('div', { class: 'ag-title' }, a.kind === 'frist' ? '📌 ' : catOf(a.c.category).icon + ' ', a.c.name),
      h('div', { class: `lv lv-${a.level}` }, a.level === 'later' ? '' : (a.level === 'urgent' || a.level === 'over' ? '⚠️ ' : '⏳ '), levelText(a)),
      h('div', { class: 'ag-sub' }, sub)));
}

function renderAnstehend(ag) {
  const v = $('#view'); v.replaceChildren();
  const sum = costSummary(all());
  v.append(h('div', { class: 'card' },
    h('div', { class: 'muted small' }, 'Fixkosten aus Verträgen'),
    h('div', { class: 'hero-num' }, euro(sum.monthly), h('span', { class: 'muted small' }, ' / Monat')),
    h('div', { class: 'kpis' },
      h('div', {}, h('div', { class: 'muted small' }, 'pro Jahr'), h('div', { class: 'kpi-val' }, euro(sum.yearly))),
      h('div', {}, h('div', { class: 'muted small' }, 'Verträge'), h('div', { class: 'kpi-val' }, sum.count)),
      h('div', {}, h('div', { class: 'muted small' }, 'jetzt handeln'), h('div', { class: 'kpi-val' }, ag.filter(a => a.level !== 'later').length)))));

  if (!all().length) {
    v.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📑'),
      h('p', {}, 'Noch keine Verträge oder Fristen.'),
      h('p', { class: 'muted small' }, 'Trag eure Versicherungen, Abos und Verträge ein. Die App rechnet die Kündigungsfristen aus und erinnert euch rechtzeitig.'),
      h('button', { class: 'btn primary', onclick: openAdd }, '➕ Ersten Eintrag anlegen')));
    return;
  }
  const now = ag.filter(a => a.level !== 'later');
  const soon = ag.filter(a => a.level === 'later' && a.days <= 120);
  const later = ag.filter(a => a.level === 'later' && a.days > 120);
  const sec = (title, list, hint) => {
    if (!list.length) return;
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, title), hint ? h('span', { class: 'muted small' }, hint) : null));
    v.append(h('div', { class: 'ag-list' }, list.map(agendaRow)));
  };
  sec('Jetzt kümmern', now);
  if (!now.length) v.append(h('div', { class: 'info muted small' }, '✅ Gerade steht nichts an.'));
  sec('Nächste 4 Monate', soon);
  sec('Später', later.slice(0, 12), later.length > 12 ? `+${later.length - 12} weitere` : null);
  const anytime = contracts().filter(c => isActive(c) && nextCancel(c).type === 'jederzeit');
  if (anytime.length) {
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, 'Jederzeit kündbar'), h('span', { class: 'muted small' }, euro(anytime.reduce((s, c) => s + monthly(c), 0)) + ' / Monat')));
    v.append(h('div', { class: 'card list' }, anytime.map(contractRow)));
  }
  const unknown = contracts().filter(c => isActive(c) && nextCancel(c).type === 'offen');
  if (unknown.length) {
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, 'Laufzeit fehlt'), h('span', { class: 'muted small' }, 'Beginn oder Ende eintragen')));
    v.append(h('div', { class: 'card list' }, unknown.map(contractRow)));
  }
}

function cancelInfo(c) {
  const nc = nextCancel(c);
  if (nc.type === 'kuendigung') return `kündbar bis ${deDate(nc.deadline)} zum ${deDate(nc.end)}`;
  if (nc.type === 'jederzeit') return nc.end > today() ? `jederzeit kündbar, frühestens zum ${deDate(nc.end)}` : 'jederzeit kündbar';
  if (nc.type === 'ende') return c.status === 'gekuendigt' ? (nc.end ? `gekündigt zum ${deDate(nc.end)}` : 'gekündigt') : `endet am ${deDate(nc.end)}`;
  return 'Laufzeit unbekannt';
}
function contractRow(c) {
  const ended = !isActive(c);
  return h('button', { class: 'ct' + (ended || c.status === 'gekuendigt' ? ' dim' : ''), onclick: () => openDetail(c) },
    h('div', { style: 'font-size:24px' }, catOf(c.category).icon),
    h('div', { class: 'ct-body' },
      h('div', { class: 'ct-name' }, c.name),
      h('div', { class: 'ct-sub' }, [c.provider, c.who && c.who !== 'Familie' ? c.who : null].filter(Boolean).join(' · ')),
      h('div', { class: 'ct-sub' }, cancelInfo(c))),
    c.amount ? h('div', { class: 'ct-cost' }, euro(c.amount), h('small', {}, INTERVALS[c.interval || 1])) : null);
}

function renderVertraege() {
  const v = $('#view'); v.replaceChildren();
  const list = contracts();
  if (!list.length) {
    v.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📑'), h('p', {}, 'Noch keine Verträge.'),
      h('button', { class: 'btn primary', onclick: () => openContract() }, '➕ Vertrag anlegen')));
    return;
  }
  const active = list.filter(c => isActive(c)), old = list.filter(c => !isActive(c));
  for (const cat of CATEGORIES) {
    const cs = active.filter(c => (c.category || 'sonst') === cat.id).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    if (!cs.length) continue;
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, cat.icon, ' ', cat.name), h('span', { class: 'muted small' }, euro(cs.reduce((s, c) => s + monthly(c), 0)) + ' / Monat')));
    v.append(h('div', { class: 'card list' }, cs.map(contractRow)));
  }
  if (old.length) {
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, '🗄️ Beendet')));
    v.append(h('div', { class: 'card list' }, old.map(contractRow)));
  }
  v.append(h('div', { class: 'pad' }, h('button', { class: 'btn primary', style: 'width:100%;margin-top:8px', onclick: () => openContract() }, '➕ Vertrag anlegen')));
}

function renderFristen() {
  const v = $('#view'); v.replaceChildren();
  const list = fristen();
  const open = list.filter(f => !f.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const done = list.filter(f => f.done);
  v.append(h('div', { class: 'info muted small' }, 'TÜV, Ausweise, Steuererklärung, Zahnarzt … Wiederkehrende Fristen rücken nach dem Abhaken automatisch weiter.'));
  if (open.length) {
    const t = today();
    const ag = agenda(open, t);
    v.append(h('div', { class: 'ag-list' }, ag.map(agendaRow)));
    const noDate = open.filter(f => !f.date);
    if (noDate.length) v.append(h('div', { class: 'card list' }, noDate.map(f => h('button', { class: 'ct', onclick: () => openDetail(f) }, h('div', { class: 'ct-body' }, h('div', { class: 'ct-name' }, f.name), h('div', { class: 'ct-sub' }, 'ohne Datum'))))));
  } else v.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📌'), h('p', {}, 'Keine offenen Fristen.')));
  v.append(h('div', { class: 'pad' }, h('button', { class: 'btn primary', style: 'width:100%;margin-top:8px', onclick: () => openFrist() }, '➕ Frist anlegen')));
  if (done.length) {
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, '✅ Erledigt')));
    v.append(h('div', { class: 'card list' }, done.map(f => h('button', { class: 'ct dim', onclick: () => openDetail(f) },
      h('div', { class: 'ct-body' }, h('div', { class: 'ct-name' }, f.name), h('div', { class: 'ct-sub' }, f.doneAt ? 'erledigt am ' + deDate(f.doneAt) : ''))))));
  }
}

function renderKosten() {
  const v = $('#view'); v.replaceChildren();
  const sum = costSummary(all());
  v.append(h('div', { class: 'card' },
    h('div', { class: 'muted small' }, 'Laufende Verträge'),
    h('div', { class: 'hero-num' }, euro(sum.monthly), h('span', { class: 'muted small' }, ' / Monat')),
    h('div', { class: 'muted small' }, `${euro(sum.yearly)} im Jahr · ${sum.count} Verträge`)));
  const block = (title, obj, label) => {
    const rows = Object.entries(obj).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return;
    const max = rows[0][1] || 1;
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, title)));
    v.append(h('div', { class: 'card list' }, rows.map(([k, m]) => h('div', { class: 'cost-row' },
      h('div', { class: 'row' }, h('span', {}, label(k)), h('span', { class: 'kpi-val' }, euro(m), h('span', { class: 'muted small' }, ` · ${euro(m * 12)}/J`))),
      h('div', { class: 'bar' }, h('div', { class: 'bar-fill', style: `width:${Math.max(2, m / max * 100)}%` }))))));
  };
  block('Nach Bereich', sum.byCat, k => `${catOf(k).icon} ${catOf(k).name}`);
  block('Nach Konto (Abbuchung)', sum.byAcc, k => k);
  block('Für wen', sum.byWho, k => k);
  const raised = contracts().filter(c => isActive(c) && c.priceHistory?.length);
  if (raised.length) {
    v.append(h('div', { class: 'sec-row' }, h('h3', {}, '📈 Preisänderungen')));
    v.append(h('div', { class: 'card list' }, raised.map(c => { const p = c.priceHistory[c.priceHistory.length - 1];
      return h('button', { class: 'ct', onclick: () => openDetail(c) }, h('div', { class: 'ct-body' }, h('div', { class: 'ct-name' }, c.name),
        h('div', { class: 'ct-sub' }, `${deDate(p.date)}: ${euro(p.from)} → ${euro(p.to)} (${p.to > p.from ? '+' : ''}${Math.round((p.to - p.from) / (p.from || 1) * 100)} %)`))); })));
  }
  v.append(h('p', { class: 'info muted small' }, 'Monatswerte: Jahresbeiträge sind durch 12 geteilt, Quartalsbeiträge durch 3.'));
}

function render() {
  renderModules();
  $('#title').textContent = { anstehend: 'Verträge & Fristen', vertraege: 'Verträge', fristen: 'Fristen', kosten: 'Fixkosten' }[tab] || 'Verträge';
  $('#subtitle').textContent = store?.mode === 'cloud' ? `☁️ gemeinsam · ${store.status}` : store ? '📱 nur dieses Gerät' : '';
  const ag = agenda(all());
  if (tab === 'vertraege') renderVertraege();
  else if (tab === 'fristen') renderFristen();
  else if (tab === 'kosten') renderKosten();
  else renderAnstehend(ag);
  renderTabs(ag);
  // Zähler am App-Symbol (iOS ab 16.4 bei installierter Web-App)
  const due = ag.filter(a => a.level !== 'later').length;
  try { if (navigator.setAppBadge && localStorage.getItem('vtr-badge') !== '0') (due ? navigator.setAppBadge(due) : navigator.clearAppBadge()).catch(() => {}); } catch {}
}

// ---------- Sheets ----------
function openSheet(content) { $('#sheetBody').replaceChildren(content); $('#sheet').classList.remove('hidden'); $('.sheet-panel').scrollTop = 0; }
function closeSheet() { $('#sheet').classList.add('hidden'); document.activeElement?.blur?.(); render(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });

const field = (label, input, cls) => h('label', { class: cls }, label, input);
const select = (opts, val) => h('select', {}, opts.map(([v, t]) => { const o = h('option', { value: v }, t); if (String(v) === String(val ?? '')) o.selected = true; return o; }));

function openAdd() {
  openSheet(h('div', {},
    h('h2', {}, 'Neu anlegen'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => openContract() }, '📑 Vertrag'),
      h('button', { class: 'btn', onclick: () => openFrist() }, '📌 Frist')),
    h('h3', {}, 'Vertrag aus Vorlage'),
    h('div', { class: 'chips flush' }, C_PRESETS.map(p => h('button', { class: 'chip', onclick: () => openContract(null, p) }, catOf(p.category).icon, ' ', p.name))),
    h('h3', {}, 'Frist aus Vorlage'),
    h('div', { class: 'chips flush' }, F_PRESETS.map(p => h('button', { class: 'chip', onclick: () => openFrist(null, p) }, '📌 ', p.name)))));
}

// ---------- Vertrag bearbeiten ----------
function openContract(c, preset) {
  const isNew = !c;
  const p = preset ? Object.fromEntries(Object.entries(preset).map(([k, v]) => [k, typeof v === 'function' ? v() : v])) : {};
  const d = c ? { ...c } : { kind: 'vertrag', category: 'sonst', interval: 1, renewal: 12, noticeN: 3, noticeUnit: 'm', lead: 30, who: 'Familie', account: 'Girokonto', ...p };

  const f = {
    name: h('input', { type: 'text', value: d.name || '', placeholder: 'z. B. Privathaftpflicht', required: true }),
    provider: h('input', { type: 'text', value: d.provider || '', placeholder: 'z. B. HUK-Coburg' }),
    category: select(CATEGORIES.map(x => [x.id, `${x.icon} ${x.name}`]), d.category),
    who: select(PEOPLE.map(x => [x, x]), d.who),
    amount: h('input', { type: 'text', inputmode: 'decimal', value: numStr(d.amount), placeholder: '0,00' }),
    interval: select(Object.entries(INTERVALS), d.interval || 1),
    account: select(ACCOUNTS.map(x => [x, x]), d.account),
    start: h('input', { type: 'date', value: d.start || '' }),
    minTerm: select([[0, 'keine'], [1, '1 Monat'], [3, '3 Monate'], [6, '6 Monate'], [12, '12 Monate'], [24, '24 Monate'], [36, '36 Monate'], [60, '5 Jahre']], d.minTerm || 0),
    endDate: h('input', { type: 'date', value: d.endDate || '' }),
    renewal: select(RENEWALS.map(r => [r.v, r.name]), d.renewal ?? 12),
    noticeN: h('input', { type: 'number', inputmode: 'numeric', min: 0, value: d.noticeN ?? 0 }),
    noticeUnit: select([['m', 'Monate'], ['w', 'Wochen'], ['d', 'Tage']], d.noticeUnit || 'm'),
    lead: select([[7, '1 Woche vorher'], [14, '2 Wochen vorher'], [30, '1 Monat vorher'], [60, '2 Monate vorher'], [90, '3 Monate vorher']], d.lead ?? 30),
    contractNo: h('input', { type: 'text', value: d.contractNo || '' }),
    customerNo: h('input', { type: 'text', value: d.customerNo || '' }),
    cancelVia: h('input', { type: 'text', value: d.cancelVia || '', placeholder: 'Link, E-Mail oder Adresse' }),
    note: h('textarea', { rows: 3, style: 'width:100%;border-radius:10px;border:1px solid var(--line);padding:10px;background:var(--card);color:var(--text)' }, d.note || ''),
  };
  const preview = h('div', { class: 'preview' });
  const read = () => ({
    ...d,
    name: f.name.value.trim(), provider: f.provider.value.trim(), category: f.category.value, who: f.who.value,
    amount: num(f.amount.value), interval: Number(f.interval.value), account: f.account.value,
    start: f.start.value || '', minTerm: Number(f.minTerm.value), endDate: f.endDate.value || '',
    renewal: Number(f.renewal.value), noticeN: Math.max(0, parseInt(f.noticeN.value) || 0), noticeUnit: f.noticeUnit.value, lead: Number(f.lead.value),
    contractNo: f.contractNo.value.trim(), customerNo: f.customerNo.value.trim(), cancelVia: f.cancelVia.value.trim(), note: f.note.value.trim(),
  });
  const upd = () => {
    const x = read(); const nc = nextCancel(x);
    preview.replaceChildren(
      h('div', {}, '🗓️ ', nc.type === 'kuendigung' ? h('span', {}, 'Nächste Kündigung: ', h('b', {}, `bis ${deDate(nc.deadline)}`), ` zum ${deDate(nc.end)}`)
        : nc.type === 'jederzeit' ? 'Jederzeit kündbar' + (nc.end > today() ? `, frühestens zum ${deDate(nc.end)}` : '')
        : nc.type === 'ende' ? `Endet am ${deDate(nc.end)}` : 'Bitte Vertragsbeginn mit Mindestlaufzeit oder das aktuelle Laufzeitende eintragen.'),
      x.amount ? h('div', { class: 'muted' }, `💶 ${euro(monthly(x))} im Monat · ${euro(monthly(x) * 12)} im Jahr`) : null);
  };
  Object.values(f).forEach(el => { el.addEventListener('input', upd); el.addEventListener('change', upd); });
  upd();

  const save = () => {
    const x = read();
    if (!x.name) { f.name.focus(); toast('Bitte einen Namen eingeben'); return; }
    if (!isNew && c.amount && x.amount && Math.abs(c.amount - x.amount) > 0.001) {
      x.priceHistory = [...(c.priceHistory || []), { date: today(), from: c.amount, to: x.amount }];
    }
    if (!isNew && (x.endDate !== c.endDate || x.start !== c.start || x.minTerm !== c.minTerm || x.renewal !== c.renewal)) delete x.ackEnd;
    if (isNew) { x.id = newId(); x.createdAt = Date.now(); x.createdBy = me(); }
    x.updatedAt = Date.now();
    store.put(x);
    toast(isNew ? 'Vertrag angelegt' : 'Gespeichert');
    closeSheet();
  };

  openSheet(h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
    h('h2', {}, isNew ? 'Neuer Vertrag' : 'Vertrag bearbeiten'),
    h('div', { class: 'form-grid' },
      field('Was', f.name, 'full'), field('Anbieter', f.provider), field('Bereich', f.category),
      field('Betrag (€)', f.amount), field('zahlbar', f.interval), field('Konto', f.account), field('Für wen', f.who)),
    h('h3', {}, 'Laufzeit & Kündigung'),
    h('div', { class: 'form-grid' },
      field('Vertragsbeginn', f.start), field('Mindestlaufzeit', f.minTerm),
      field('oder: aktuelle Laufzeit endet am', f.endDate, 'full'),
      field('Danach', f.renewal, 'full'),
      field('Kündigungsfrist', f.noticeN), field('\u00a0', f.noticeUnit),
      field('Erinnern', f.lead, 'full')),
    h('p', { class: 'hint' }, 'Tipp: Strom, Gas, Handy und Internet sind seit März 2022 nach der Mindestlaufzeit meist monatlich kündbar. Versicherungen verlängern sich meist um ein Jahr, mit 3 Monaten Frist (Kfz: 1 Monat zum 31.12.).'),
    preview,
    h('h3', {}, 'Details'),
    h('div', { class: 'form-grid' }, field('Vertragsnummer', f.contractNo), field('Kundennummer', f.customerNo), field('Kündigen über', f.cancelVia, 'full'), field('Notiz', f.note, 'full')),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: () => (isNew ? closeSheet() : openDetail(c)) }, 'Abbrechen'),
      h('button', { type: 'submit', class: 'btn primary' }, 'Speichern'))));
  if (isNew && !p.name) setTimeout(() => f.name.focus(), 150);
}

// ---------- Frist bearbeiten ----------
function openFrist(fr, preset) {
  const isNew = !fr;
  const p = preset ? Object.fromEntries(Object.entries(preset).map(([k, v]) => [k, typeof v === 'function' ? v() : v])) : {};
  const d = fr ? { ...fr } : { kind: 'frist', repeat: 0, lead: 30, who: 'Familie', ...p };
  const f = {
    name: h('input', { type: 'text', value: d.name || '', placeholder: 'z. B. TÜV Golf' }),
    date: h('input', { type: 'date', value: d.date || '' }),
    repeat: select(REPEATS.map(r => [r.v, r.name]), d.repeat || 0),
    lead: select([[3, '3 Tage vorher'], [7, '1 Woche vorher'], [14, '2 Wochen vorher'], [30, '1 Monat vorher'], [60, '2 Monate vorher'], [90, '3 Monate vorher'], [120, '4 Monate vorher']], d.lead ?? 30),
    who: select(PEOPLE.map(x => [x, x]), d.who),
    note: h('textarea', { rows: 3, style: 'width:100%;border-radius:10px;border:1px solid var(--line);padding:10px;background:var(--card);color:var(--text)' }, d.note || ''),
  };
  const save = () => {
    const x = { ...d, name: f.name.value.trim(), date: f.date.value || '', repeat: Number(f.repeat.value), lead: Number(f.lead.value), who: f.who.value, note: f.note.value.trim(), updatedAt: Date.now() };
    if (!x.name) { f.name.focus(); toast('Bitte einen Namen eingeben'); return; }
    if (!x.date) { f.date.focus(); toast('Bitte ein Datum wählen'); return; }
    if (isNew) { x.id = newId(); x.createdAt = Date.now(); x.createdBy = me(); }
    if (x.done && x.date >= today()) { x.done = false; delete x.doneAt; }
    store.put(x); toast(isNew ? 'Frist angelegt' : 'Gespeichert'); closeSheet();
  };
  openSheet(h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
    h('h2', {}, isNew ? 'Neue Frist' : 'Frist bearbeiten'),
    h('div', { class: 'form-grid' },
      field('Was', f.name, 'full'), field('Fällig am', f.date), field('Wiederholen', f.repeat),
      field('Erinnern', f.lead), field('Für wen', f.who), field('Notiz', f.note, 'full')),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: () => (isNew ? closeSheet() : openDetail(fr)) }, 'Abbrechen'),
      h('button', { type: 'submit', class: 'btn primary' }, 'Speichern'))));
  if (isNew && !p.name) setTimeout(() => f.name.focus(), 150);
}

// ---------- Details ----------
function openDetail(c) {
  c = S.items[c.id] || c;
  if (c.kind === 'frist') return openFristDetail(c);
  const nc = nextCancel(c);
  const dl = (k, v) => v ? [h('dt', {}, k), h('dd', {}, v)] : [];
  const link = /^https?:\/\//.test(c.cancelVia || '') ? h('a', { href: c.cancelVia, target: '_blank', rel: 'noopener' }, c.cancelVia)
    : /@/.test(c.cancelVia || '') ? h('a', { href: 'mailto:' + c.cancelVia }, c.cancelVia) : c.cancelVia;
  const actions = [];
  if (nc.type === 'kuendigung') {
    actions.push(h('button', { class: 'btn', onclick: () => { store.update(c.id, { ackEnd: nc.end }); toast(`Behalten – nächste Erinnerung für ${deDate(nextCancel({ ...c, ackEnd: nc.end }).deadline || '')}`); closeSheet(); } }, '👍 Behalten'));
  }
  if (c.status !== 'gekuendigt') actions.push(h('button', { class: 'btn', onclick: () => openCancelled(c, nc) }, '✂️ Gekündigt'));
  else actions.push(h('button', { class: 'btn', onclick: () => { store.update(c.id, { status: undefined, cancelledTo: undefined, cancelledAt: undefined }); toast('Kündigung zurückgenommen'); closeSheet(); } }, '↩️ Doch nicht gekündigt'));

  openSheet(h('div', { class: 'detail' },
    h('div', { class: 'row space' }, h('h2', {}, catOf(c.category).icon, ' ', c.name), h('button', { class: 'link', onclick: () => openContract(c) }, 'Bearbeiten')),
    h('div', { class: 'preview' }, '🗓️ ', cancelInfo(c),
      nc.type === 'kuendigung' ? h('div', { class: 'muted small' }, `${relDays(daysBetween(today(), nc.deadline))} · Kündigungsfrist ${noticeText(c.noticeN, c.noticeUnit)}`) : null),
    h('dl', {},
      dl('Anbieter', c.provider), dl('Kosten', c.amount ? `${euro(c.amount)} ${INTERVALS[c.interval || 1]} (${euro(monthly(c))} / Monat)` : ''),
      dl('Konto', c.account), dl('Für wen', c.who), dl('Beginn', deDate(c.start)), dl('Mindestlaufzeit', c.minTerm ? `${c.minTerm} Monate` : ''),
      dl('Laufzeit', RENEWALS.find(r => r.v === Number(c.renewal ?? 12))?.name), dl('Vertragsnr.', c.contractNo), dl('Kundennr.', c.customerNo),
      dl('Kündigen über', link), dl('Notiz', c.note),
      dl('Preis', (c.priceHistory || []).map(p => `${deDate(p.date)}: ${euro(p.from)} → ${euro(p.to)}`).join('\n'))),
    h('div', { class: 'row' }, actions),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => openLetter(c, nc) }, '✉️ Kündigung schreiben'),
      nc.type === 'kuendigung' || nc.type === 'ende' ? h('button', { class: 'btn', onclick: () => exportIcs(agenda([c])) }, '📅 In Kalender') : null),
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { if (confirm(`„${c.name}“ löschen?`)) { store.remove(c.id); toast('Gelöscht'); closeSheet(); } } }, 'Löschen'))));
}

function openCancelled(c, nc) {
  const end = h('input', { type: 'date', value: nc.end || '' });
  const sent = h('input', { type: 'date', value: today() });
  openSheet(h('form', { onsubmit: (e) => { e.preventDefault(); store.update(c.id, { status: 'gekuendigt', cancelledTo: end.value || '', cancelledAt: sent.value || today() }); toast('Als gekündigt markiert'); closeSheet(); } },
    h('h2', {}, '✂️ ', c.name, ' gekündigt'),
    field('Gekündigt am', sent), field('Vertrag endet am', end),
    h('p', { class: 'hint' }, 'Bis zum Vertragsende bleibt der Vertrag in den Fixkosten, danach wandert er zu „Beendet“. Tipp: Kündigungsbestätigung abwarten und in der Notiz vermerken.'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: () => openDetail(c) }, 'Abbrechen'), h('button', { type: 'submit', class: 'btn primary' }, 'Speichern'))));
}

function openLetter(c, nc) {
  const ta = h('textarea', { class: 'letter' }, cancelLetter(c, nc, me()));
  const mail = /@/.test(c.cancelVia || '') && !/^https?:/.test(c.cancelVia) ? c.cancelVia : '';
  openSheet(h('div', {},
    h('h2', {}, '✉️ Kündigung'),
    h('p', { class: 'hint' }, 'Vorlage prüfen und ergänzen (Name, Adresse). Am sichersten per E-Mail mit Bestätigung, über den Kündigungsbutton auf der Website oder per Einschreiben.'),
    ta,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(ta.value); toast('Text kopiert'); } catch { ta.select(); toast('Bitte markieren und kopieren'); } } }, '📋 Kopieren'),
      h('a', { class: 'btn primary', href: `mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(ta.value.split('\n')[0])}&body=${encodeURIComponent(ta.value.split('\n').slice(2).join('\n'))}` }, '📧 E-Mail')),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => openDetail(c) }, 'Zurück'))));
}

function openFristDetail(f) {
  const ag = agenda([f])[0];
  openSheet(h('div', { class: 'detail' },
    h('div', { class: 'row space' }, h('h2', {}, '📌 ', f.name), h('button', { class: 'link', onclick: () => openFrist(f) }, 'Bearbeiten')),
    h('div', { class: 'preview' }, f.done ? `✅ erledigt${f.doneAt ? ' am ' + deDate(f.doneAt) : ''}` : `🗓️ fällig am ${deDate(f.date, true)} (${relDays(daysBetween(today(), f.date))})`),
    h('dl', {},
      [h('dt', {}, 'Wiederholung'), h('dd', {}, REPEATS.find(r => r.v === Number(f.repeat || 0))?.name)],
      f.who ? [h('dt', {}, 'Für wen'), h('dd', {}, f.who)] : [],
      f.lastDone ? [h('dt', {}, 'Zuletzt'), h('dd', {}, deDate(f.lastDone))] : [],
      f.note ? [h('dt', {}, 'Notiz'), h('dd', {}, f.note)] : []),
    f.done ? null : h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => { const patch = advanceFrist(f); store.update(f.id, patch); toast(patch.done ? 'Erledigt' : `Erledigt – nächste Fälligkeit ${deDate(patch.date)}`); closeSheet(); } }, '✅ Erledigt'),
      ag ? h('button', { class: 'btn', onclick: () => exportIcs([ag]) }, '📅 In Kalender') : null),
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { if (confirm(`„${f.name}“ löschen?`)) { store.remove(f.id); toast('Gelöscht'); closeSheet(); } } }, 'Löschen'))));
}

// ---------- Kalender-Export ----------
async function exportIcs(items) {
  if (!items.length) { toast('Keine Termine zum Exportieren'); return; }
  const file = new File([buildIcs(items)], items.length === 1 ? 'frist.ics' : 'vertraege-fristen.ics', { type: 'text/calendar' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Fristen' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ---------- Einstellungen ----------
function openSettings() {
  const nameInp = h('input', { type: 'text', value: me(), placeholder: 'für das Kündigungsschreiben' });
  nameInp.addEventListener('change', () => { localStorage.setItem('ekl-name', nameInp.value.trim()); toast('Name gespeichert'); });
  const badge = h('input', { type: 'checkbox', style: 'width:auto;margin-right:8px' }); badge.checked = localStorage.getItem('vtr-badge') !== '0';
  badge.addEventListener('change', () => { localStorage.setItem('vtr-badge', badge.checked ? '1' : '0'); if (!badge.checked) navigator.clearAppBadge?.().catch(() => {}); render(); });
  openSheet(h('div', {},
    h('h2', {}, 'Einstellungen'),
    field('Dein Name', nameInp),
    h('label', { style: 'display:flex;align-items:center;color:var(--text)' }, badge, 'Zahl fälliger Fristen am App-Symbol zeigen'),
    h('h3', {}, '📅 Erinnerungen im Kalender'),
    h('p', { class: 'small' }, 'Die App zeigt fällige Fristen beim Öffnen an. Damit das iPhone auch ohne Öffnen erinnert, könnt ihr alle Kündigungsfristen und Termine mit Erinnerung in euren Kalender übernehmen. Bei Änderungen einfach erneut exportieren.'),
    h('button', { class: 'btn primary', style: 'width:100%', onclick: () => exportIcs(agenda(all())) }, 'Alle Fristen in den Kalender'),
    h('h3', {}, '☁️ Gemeinsam nutzen'),
    h('p', { class: 'small' }, store.mode === 'cloud'
      ? 'Verträge und Fristen nutzen denselben Haushalts-Code wie die Einkaufsliste. Wer die Einkaufsliste teilt, sieht automatisch auch diese Daten.'
      : 'Ohne Verbindung zu Firebase bleiben die Daten nur auf diesem Gerät.'),
    store.mode === 'cloud' ? h('div', { class: 'code' }, householdId()) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: closeSheet }, 'Fertig'))));
}

$('#btnAdd').addEventListener('click', () => {
  if (!store) return toast('Einen Moment, lädt noch…');
  if (tab === 'vertraege') openContract(); else if (tab === 'fristen') openFrist(); else openAdd();
});
$('#btnSettings').addEventListener('click', () => store && openSettings());

// ---------- Start ----------
(async () => {
  render();
  store = await createStore();
  store.subscribe((st) => {
    S = st;
    const active = document.activeElement;
    if (!$('#sheet').classList.contains('hidden') && active?.closest?.('#sheet')) return; // Formular nicht unter den Fingern neu aufbauen
    if ($('#sheet').classList.contains('hidden')) render();
    else renderTabs(agenda(all()));
  });
  // Mitternacht / Rückkehr in die App: Fristen neu berechnen
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#sheet').classList.contains('hidden')) render(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
