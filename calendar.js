// Familienkalender: Oberfläche (Termine, Monat, Bearbeiten).
import {
  PEOPLE, FAMILY_COLOR, REPEAT, personById, namesOf, isFamily, expand, occurrences, quickParse, toICS,
  ymd, today, addDays, dateOf, timeOf, parseYmd, dayLabel, WD_SHORT, MONTHS, daysBetween,
} from './calendar-core.js';

const ACCENT = FAMILY_COLOR;
let view = localStorage.getItem('cal-view') || 'agenda';
let filter = JSON.parse(localStorage.getItem('cal-filter') || '[]');
let month = null; // 'YYYY-MM-01'
let selDay = null;
let quick = '';

const evColor = (ev) => (ev.who?.length === 1 ? personById(ev.who[0])?.color : null) || FAMILY_COLOR;
const visible = (ev) => !filter.length || isFamily(ev.who) || ev.who.some(w => filter.includes(w));
const fmtTime = (o) => {
  const t1 = timeOf(o.start); const t2 = timeOf(o.end);
  if (!t1) return o.date !== o.endDate ? `bis ${parseYmd(o.endDate).getDate()}.${parseYmd(o.endDate).getMonth() + 1}.` : 'ganztägig';
  return t2 && t2 !== t1 ? `${t1}–${t2}` : t1;
};
function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`;
  return `vor ${Math.round(h / 24)} Tagen`;
}

export function renderCalendar(ctx) {
  const { h, $, S } = ctx;
  $('#title').textContent = 'Familienkalender';
  document.documentElement.style.setProperty('--accent', ACCENT);
  const root = $('#view'); root.replaceChildren();
  const events = Object.values(S.events || {}).filter(e => !e.deleted);

  // Schnelleingabe
  const inp = h('input', { id: 'calQuick', 'data-keep': '', type: 'text', placeholder: 'z. B. „Kinderarzt Valentin Mi 10:30“', autocomplete: 'off', enterkeyhint: 'done', value: quick });
  const hint = h('div', { class: 'cal-hint small muted' });
  const showHint = () => {
    quick = inp.value;
    if (!quick.trim()) { hint.textContent = ''; return; }
    const p = quickParse(quick);
    hint.textContent = [p.date ? dayLabel(p.date) : 'Datum: heute', p.time ? (p.endTime ? `${p.time}–${p.endTime}` : p.time) : 'ganztägig', p.who.length ? namesOf(p.who).join(', ') : 'ganze Familie'].join(' · ');
  };
  inp.addEventListener('input', showHint);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) { const v = inp.value; quick = ''; inp.value = ''; showHint(); inp.blur(); openFromQuick(ctx, v); } });
  root.append(h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '＋'), inp,
    h('button', { class: 'clear-btn', 'aria-label': 'Neuer Termin', onclick: () => { const v = inp.value; quick = ''; inp.value = ''; v.trim() ? openFromQuick(ctx, v) : editEvent(ctx, null, selDay); } }, '›')), hint);
  showHint();

  // Personen-Filter
  const chips = h('div', { class: 'chips scroll' },
    h('button', { class: 'chip' + (!filter.length ? ' on' : ''), onclick: () => setFilter(ctx, []) }, '👨‍👩‍👦 Alle'),
    ...PEOPLE.map(p => h('button', { class: 'chip person' + (filter.includes(p.id) ? ' on' : ''), style: `--pc:${p.color}`,
      onclick: () => setFilter(ctx, filter.includes(p.id) ? filter.filter(x => x !== p.id) : [...filter, p.id]) },
      h('span', { class: 'dot', style: `background:${p.color}` }), p.name)));
  root.append(chips);

  const shown = events.filter(visible);
  if (view === 'monat') renderMonth(ctx, root, shown); else renderAgenda(ctx, root, shown);

  // Sync-Status
  const cs = S.meta?.calSync;
  if (ctx.store?.calError) root.append(h('p', { class: 'small note pad' }, `⚠️ Kalender kann nicht synchronisieren (${ctx.store.calError}). In Firebase müssen die Regeln aus firestore.rules neu veröffentlicht werden.`));
  root.append(h('p', { class: 'small muted center cal-sync' }, cs?.at
    ? `🔄 Google Kalender: ${cs.ok ? 'synchronisiert' : 'Fehler'} ${ago(cs.at)}${cs.ok ? '' : ' – ' + (cs.msg || '')}`
    : '🔄 Google-Kalender-Sync noch nicht eingerichtet'));
  root.append(h('button', { class: 'fab', 'aria-label': 'Neuer Termin', onclick: () => editEvent(ctx, null, selDay) }, '＋'));
}

function setFilter(ctx, f) { filter = f; localStorage.setItem('cal-filter', JSON.stringify(f)); ctx.render(); }

export function calendarTabs(ctx) {
  return [
    { id: 'agenda', icon: '📋', name: 'Termine', onclick: () => { view = 'agenda'; localStorage.setItem('cal-view', view); ctx.render(); window.scrollTo(0, 0); } },
    { id: 'monat', icon: '🗓️', name: 'Monat', onclick: () => { view = 'monat'; localStorage.setItem('cal-view', view); ctx.render(); window.scrollTo(0, 0); } },
    { id: 'heute', icon: '📍', name: 'Heute', onclick: () => { selDay = today(); month = null; ctx.render(); window.scrollTo(0, 0); } },
  ].map(t => ({ ...t, active: t.id === view }));
}

function eventRow(ctx, o) {
  const { h } = ctx; const ev = o.ev;
  return h('button', { class: 'ev', style: `--ec:${evColor(ev)}`, onclick: () => ev.kind === 'birthday' && ctx.openBirthday ? ctx.openBirthday(ev) : editEvent(ctx, ev, o.date) },
    h('span', { class: 'ev-time' }, fmtTime(o)),
    h('span', { class: 'ev-main' },
      h('span', { class: 'ev-title' }, ev.repeat === 'YEARLY' && /geburtstag|bday|🎂/i.test(ev.title) ? '🎂 ' : '', ev.title || '(ohne Titel)', ev.bday?.year ? h('span', { class: 'muted' }, ` (wird ${parseYmd(o.date).getFullYear() - ev.bday.year})`) : null, ev.repeat ? h('span', { class: 'muted' }, ' 🔁') : null),
      ev.location ? h('span', { class: 'ev-sub' }, '📍 ', ev.location) : null,
      ev.src === 'import' ? h('span', { class: 'ev-sub' }, '📥 ', ev.srcLabel || 'Google') : null),
    h('span', { class: 'ev-who' }, ...(isFamily(ev.who)
      ? [h('span', { class: 'av fam', title: 'Familie' }, '👨‍👩‍👦')]
      : ev.who.map(id => h('span', { class: 'av', style: `background:${personById(id)?.color}`, title: personById(id)?.name }, personById(id)?.name[0])))));
}

function renderAgenda(ctx, root, events) {
  const { h } = ctx;
  const from = selDay && selDay < today() ? selDay : today();
  const to = addDays(today(), 120);
  const occ = expand(events, from, to);
  if (!occ.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📅'), h('div', {}, 'Keine Termine in den nächsten Monaten.'),
      h('div', { class: 'muted small' }, 'Tipp oben z. B. „Elternabend Marian Do 19 Uhr“ ein.')));
    return;
  }
  // Mehrtägige Termine an jedem Tag zeigen, solange sie laufen
  const byDay = new Map();
  for (const o of occ) {
    for (let d = o.date < from ? from : o.date; d <= o.endDate && d <= to; d = addDays(d, 1)) {
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(o);
    }
  }
  const box = h('div', { class: 'agenda' });
  let n = 0;
  for (const [d, list] of [...byDay].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (n++ > 80) break;
    box.append(h('div', { class: 'day-head' + (d === today() ? ' today' : '') + (d === selDay ? ' sel' : '') }, dayLabel(d)));
    list.sort((a, b) => (timeOf(a.start) || '').localeCompare(timeOf(b.start) || ''));
    for (const o of list) box.append(eventRow(ctx, o));
  }
  root.append(box);
  if (selDay) setTimeout(() => document.querySelector('.day-head.sel, .day-head.today')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
}

function renderMonth(ctx, root, events) {
  const { h } = ctx;
  const t = today();
  if (!month) { const b = parseYmd(selDay || t); month = ymd(new Date(b.getFullYear(), b.getMonth(), 1)); }
  const m0 = parseYmd(month);
  const first = addDays(month, -((m0.getDay() + 6) % 7)); // Montag davor
  const last = addDays(first, 41);
  const occ = expand(events, first, last);
  const byDay = new Map();
  for (const o of occ) for (let d = o.date < first ? first : o.date; d <= o.endDate && d <= last; d = addDays(d, 1)) {
    if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(o);
  }
  const go = (n) => { month = ymd(new Date(m0.getFullYear(), m0.getMonth() + n, 1)); ctx.render(); };
  root.append(h('div', { class: 'month-head' },
    h('button', { class: 'icon-btn', onclick: () => go(-1), 'aria-label': 'Vorheriger Monat' }, '‹'),
    h('strong', {}, `${MONTHS[m0.getMonth()]} ${m0.getFullYear()}`),
    h('button', { class: 'icon-btn', onclick: () => go(1), 'aria-label': 'Nächster Monat' }, '›')));
  const grid = h('div', { class: 'month' }, ...WD_SHORT.map(w => h('div', { class: 'wd' }, w)));
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const list = byDay.get(d) || [];
    const dd = parseYmd(d);
    const cell = h('button', { class: 'mday' + (dd.getMonth() !== m0.getMonth() ? ' other' : '') + (d === t ? ' today' : '') + (d === selDay ? ' sel' : ''),
      onclick: ((day) => () => { selDay = day; ctx.render(); })(d) },
      h('span', { class: 'mnum' }, dd.getDate()),
      h('span', { class: 'mevs' }, ...list.slice(0, 3).map(o => h('span', { class: 'mev', style: `--ec:${evColor(o.ev)}` }, o.ev.title))),
      list.length > 3 ? h('span', { class: 'mmore' }, `+${list.length - 3}`) : null);
    grid.append(cell);
  }
  root.append(grid);
  const day = selDay || t;
  const list = byDay.get(day) || expand(events, day, day);
  const box = h('div', { class: 'agenda' }, h('div', { class: 'day-head' + (day === t ? ' today' : '') }, dayLabel(day)));
  if (!list.length) box.append(h('p', { class: 'muted small pad' }, 'Keine Termine. ', h('button', { class: 'link', onclick: () => editEvent(ctx, null, day) }, 'Termin anlegen')));
  for (const o of list) box.append(eventRow(ctx, o));
  root.append(box);
}

function openFromQuick(ctx, text) {
  const p = quickParse(text);
  const d = p.date || selDay || today();
  editEvent(ctx, null, d, {
    title: p.title, who: p.who,
    start: p.time ? `${d}T${p.time}` : d,
    end: p.time ? `${d}T${p.endTime || plusHour(p.time)}` : d,
  });
}
const plusHour = (t) => { const [a, b] = t.split(':').map(Number); return `${String(Math.min(23, a + 1)).padStart(2, '0')}:${String(b).padStart(2, '0')}`; };

// ---------- Bearbeiten ----------
export function editEvent(ctx, ev, day, preset = {}) {
  const { h, store, toast, openSheet, closeSheet, me, newId } = ctx;
  const isNew = !ev;
  const d0 = day || today();
  const e = ev ? { ...ev } : { id: newId(), title: '', who: [], start: `${d0}T${nowHour()}`, end: `${d0}T${plusHour(nowHour())}`, repeat: '', location: '', notes: '', ...preset };
  if (preset.start && !timeOf(preset.start)) { e.start = preset.start; e.end = preset.end || preset.start; }
  const readonly = e.src === 'import';
  let allDay = !timeOf(e.start);
  let who = [...(e.who || [])];

  const title = h('input', { type: 'text', value: e.title || '', placeholder: 'Titel', disabled: readonly });
  const ad = h('input', { type: 'checkbox', checked: allDay, disabled: readonly });
  const sd = h('input', { type: 'date', value: dateOf(e.start), disabled: readonly });
  const st = h('input', { type: 'time', value: timeOf(e.start) || '09:00', disabled: readonly });
  const ed = h('input', { type: 'date', value: dateOf(e.end || e.start), disabled: readonly });
  const et = h('input', { type: 'time', value: timeOf(e.end) || '10:00', disabled: readonly });
  const rep = h('select', { disabled: readonly || e.gRecurring }, ...Object.entries(REPEAT).map(([k, v]) => h('option', { value: k, selected: (e.repeat || '') === k }, v)));
  const until = h('input', { type: 'date', value: e.until || '', disabled: readonly });
  const loc = h('input', { type: 'text', value: e.location || '', placeholder: 'Ort', disabled: readonly });
  const notes = h('textarea', { rows: 3, placeholder: 'Notiz', disabled: readonly }, e.notes || '');
  const timeRow = h('div', { class: 'row' });
  const untilLbl = h('label', {}, 'Wiederholen bis (optional)', until);
  const syncTimes = () => {
    timeRow.replaceChildren(h('label', { class: 'grow' }, 'Beginn', sd, allDay ? null : st), h('label', { class: 'grow' }, 'Ende', ed, allDay ? null : et));
    untilLbl.classList.toggle('hidden', !rep.value);
  };
  ad.addEventListener('change', () => { allDay = ad.checked; syncTimes(); });
  rep.addEventListener('change', syncTimes);
  sd.addEventListener('change', () => { if (!ed.value || ed.value < sd.value) ed.value = sd.value; });
  st.addEventListener('change', () => { if (sd.value === ed.value && et.value <= st.value) et.value = plusHour(st.value); });
  syncTimes();

  const whoBox = h('div', { class: 'chips flush' });
  const drawWho = () => {
    whoBox.replaceChildren(...PEOPLE.map(p => h('button', { class: 'chip person' + (who.includes(p.id) ? ' on' : ''), style: `--pc:${p.color}`, disabled: readonly,
      onclick: () => { who = who.includes(p.id) ? who.filter(x => x !== p.id) : [...who, p.id]; drawWho(); } }, h('span', { class: 'dot', style: `background:${p.color}` }), p.name)),
      h('span', { class: 'small muted' }, !who.length || who.length === PEOPLE.length ? 'ganze Familie' : ''));
  };
  drawWho();

  const save = async () => {
    const t = title.value.trim(); if (!t) { toast('Bitte einen Titel eingeben'); title.focus(); return; }
    if (!sd.value) { toast('Bitte ein Datum wählen'); return; }
    let start = allDay ? sd.value : `${sd.value}T${st.value || '09:00'}`;
    let end = allDay ? (ed.value || sd.value) : `${ed.value || sd.value}T${et.value || plusHour(st.value || '09:00')}`;
    if (end < start) end = allDay ? sd.value : `${sd.value}T${plusHour(st.value || '09:00')}`;
    const data = { id: e.id, title: t, who: who.length === PEOPLE.length ? [] : who, start, end, repeat: rep.value, until: rep.value ? until.value : '',
      location: loc.value.trim(), notes: notes.value.trim(), exdates: e.exdates || [], src: e.src || 'app', updatedAt: Date.now() };
    if (isNew) { data.by = me(); data.createdAt = Date.now(); }
    await store.putEvent(data);
    toast(isNew ? 'Termin angelegt' : 'Gespeichert'); closeSheet();
  };
  const del = async (only) => {
    if (only) { await store.putEvent({ id: e.id, exdates: [...(e.exdates || []), day], updatedAt: Date.now() }); toast('Termin an diesem Tag entfernt'); closeSheet(); return; }
    if (!confirm(e.repeat ? 'Die ganze Terminserie löschen?' : 'Termin löschen?')) return;
    await store.deleteEvent(e); toast('Gelöscht'); closeSheet();
  };
  const exportIcs = async () => {
    const blob = new Blob([toICS({ ...e, title: title.value || e.title })], { type: 'text/calendar' });
    const file = new File([blob], `${(title.value || 'termin').replace(/[^\wäöüÄÖÜß -]/g, '')}.ics`, { type: 'text/calendar' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  openSheet(h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, isNew ? 'Neuer Termin' : readonly ? 'Termin' : 'Termin bearbeiten'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    readonly ? h('p', { class: 'small note' }, `📥 Aus dem Google-Kalender „${e.srcLabel || 'Google'}“ übernommen. Ändern bitte direkt in Google Kalender.`) : null,
    e.gRecurring ? h('p', { class: 'small muted' }, '🔁 Teil einer Serie aus Google Kalender. Änderungen hier gelten nur für diesen Tag.') : null,
    title,
    h('label', {}, 'Für wen?'), whoBox,
    h('label', { class: 'switch' }, ad, ' Ganztägig'),
    timeRow,
    h('label', {}, 'Wiederholen', rep), untilLbl,
    loc, notes,
    !readonly ? h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Speichern')) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: exportIcs }, '📤 Als .ics'),
      e.location ? h('a', { class: 'btn', href: `https://maps.apple.com/?q=${encodeURIComponent(e.location)}`, target: '_blank', rel: 'noopener' }, '🗺️ Karte') : null),
    !isNew && !readonly && e.repeat && day ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => del(true) }, 'Nur diesen Tag löschen')) : null,
    !isNew && !readonly ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => del(false) }, e.repeat ? 'Ganze Serie löschen' : 'Löschen')) : null,
    !isNew && e.by ? h('p', { class: 'small muted' }, `Angelegt von ${e.by}`) : null));
  if (isNew && !e.title) setTimeout(() => title.focus(), 250);
}
const nowHour = () => { const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); return `${String(Math.min(d.getHours(), 22)).padStart(2, '0')}:00`; };

// Für Hinweise im Einkaufs-Teil o. Ä.: heutige Termine
export function todaysCount(S) {
  const t = today();
  return expand(Object.values(S.events || {}), t, t).length;
}
export { occurrences, daysBetween };
