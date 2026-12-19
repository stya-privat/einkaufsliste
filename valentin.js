// Valentin-Bereich: Übersicht, Vorsorge (U-Untersuchungen + Impfungen), Größen, Geschenkideen.
// Termine (Kinderarzt, Kita, Schule …) liegen im Familienkalender und werden hier für Valentin gefiltert angezeigt.
import { expand, today, addDays, parseYmd, timeOf, dayLabel, MONTHS, daysBetween } from './calendar-core.js';
import { editEvent } from './calendar.js';
import {
  KID, VACCINES, EXTRA_NOTE, SIZE_FIELDS, OCCASIONS, CONTACT_ROLES,
  plan, upcoming, pastOpen, ageText, nextBirthday, nextOccasion,
} from './valentin-core.js';

let view = localStorage.getItem('kid-view') || 'start';
let careTab = localStorage.getItem('kid-care') || 'u';
let giftFilter = 'Alle';
let giftDraft = '';

const dm = (s) => { if (!s) return ''; const d = parseYmd(s); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getFullYear()).slice(2)}`; };
const kidDocs = (S) => S.kid || {};
const profile = (S) => kidDocs(S).profile || {};
const kidEvents = (S) => Object.values(S.events || {}).filter(e => !e.deleted && e.who?.includes(KID.id));
const linkedEvent = (S, rec) => { const e = rec?.eventId && S.events?.[rec.eventId]; return e && !e.deleted ? e : null; };
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmtNum = (n, d = 1) => n == null ? '' : n.toLocaleString('de-DE', { maximumFractionDigits: d });

const STATUS = {
  done: { text: 'erledigt', cls: 'ok' },
  due: { text: 'jetzt fällig', cls: 'due' },
  late: { text: 'überfällig', cls: 'late' },
  soon: { text: 'bald', cls: 'soon' },
  later: { text: 'später', cls: '' },
  missed: { text: 'nicht eingetragen', cls: 'late' },
  skip: { text: 'ausgelassen', cls: '' },
};
function when(p) {
  if (p.status === 'done') return p.rec?.date ? `✓ am ${dm(p.rec.date)}` : '✓ erledigt';
  if (p.status === 'skip') return 'ausgelassen';
  const t = today();
  if (p.status === 'soon' || p.status === 'later') { const n = daysBetween(t, p.from); return n <= 60 ? `ab ${dm(p.from)} (in ${n} Tagen)` : `ab ${dm(p.from)}`; }
  if (p.to && p.status === 'due') return `bis ${dm(p.to)}`;
  if (p.status === 'late' && p.tol) return `spätestens ${dm(p.tol)}`;
  return p.to ? `war ${dm(p.from)}–${dm(p.to)}` : `fällig seit ${dm(p.from)}`;
}

export function valentinTabs(ctx) {
  const birth = profile(ctx.S).birth;
  const open = birth ? plan(birth, kidDocs(ctx.S)).filter(p => ['due', 'late'].includes(p.status) && !p.extra && !p.optional).length : 0;
  const imported = profile(ctx.S).imported;
  const go = (v) => () => { view = v; localStorage.setItem('kid-view', v); ctx.render(); window.scrollTo(0, 0); };
  return [
    { id: 'start', icon: '🏠', name: 'Übersicht' },
    { id: 'vorsorge', icon: '🩺', name: 'Vorsorge', badge: imported || !birth ? open : 0 },
    { id: 'groessen', icon: '📏', name: 'Größen' },
    { id: 'ideen', icon: '🎁', name: 'Ideen' },
  ].map(t => ({ ...t, active: t.id === view, onclick: go(t.id) }));
}

export function renderValentin(ctx) {
  const { $, h } = ctx;
  $('#title').textContent = KID.name;
  document.documentElement.style.setProperty('--accent', KID.color);
  const root = $('#view'); root.replaceChildren();
  if (ctx.store?.kidError) root.append(h('p', { class: 'small note pad kid-warn' }, `⚠️ Valentin-Bereich kann nicht synchronisieren (${ctx.store.kidError}). In Firebase müssen die Regeln aus firestore.rules neu veröffentlicht werden.`));
  if (view === 'vorsorge') renderCare(ctx, root);
  else if (view === 'groessen') renderSizes(ctx, root);
  else if (view === 'ideen') renderGifts(ctx, root);
  else renderStart(ctx, root);
}

// ---------- Übersicht ----------
function renderStart(ctx, root) {
  const { h, S } = ctx;
  const p = profile(S); const birth = p.birth;
  if (!birth) {
    const inp = h('input', { type: 'date', max: today() });
    root.append(h('div', { class: 'card kid-hero' },
      h('div', { class: 'kid-avatar' }, '👦'),
      h('div', { class: 'card-head' }, 'Willkommen im Valentin-Bereich'),
      h('p', { class: 'small muted' }, 'Mit dem Geburtsdatum berechnet die App, wann welche U-Untersuchung und Impfung dran ist.'),
      h('label', { class: 'small muted' }, 'Geburtsdatum', inp),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => { if (!inp.value) return ctx.toast('Bitte ein Datum wählen'); saveBirth(ctx, inp.value); } }, 'Speichern'))));
  } else {
    const nb = nextBirthday(birth);
    root.append(h('button', { class: 'card kid-hero', onclick: () => editProfile(ctx) },
      h('div', { class: 'kid-avatar' }, '👦'),
      h('div', { class: 'kid-hero-main' },
        h('div', { class: 'kid-age' }, ageText(birth)),
        h('div', { class: 'small muted' }, `geboren am ${parseYmd(birth).getDate()}. ${MONTHS[parseYmd(birth).getMonth()]} ${parseYmd(birth).getFullYear()}`),
        nb ? h('div', { class: 'small' }, nb.days === 0 ? `🎂 Heute ist sein ${nb.age}. Geburtstag!` : `🎂 ${nb.age}. Geburtstag in ${nb.days} ${nb.days === 1 ? 'Tag' : 'Tagen'}`) : null),
      h('span', { class: 'muted' }, '›')));
  }

  if (birth) importBanner(ctx, root);

  // Als Nächstes
  if (birth) {
    const next = upcoming(birth, kidDocs(S)).slice(0, 4);
    root.append(h('h3', { class: 'sec' }, '🩺 Als Nächstes'));
    if (!next.length) root.append(h('p', { class: 'pad small muted' }, 'Gerade ist keine Vorsorge oder Impfung fällig. 🎉'));
    else root.append(h('div', { class: 'kid-list' }, ...next.map(it => careRow(ctx, it))));
  }

  // Termine aus dem Familienkalender
  root.append(h('h3', { class: 'sec' }, '📅 Termine'));
  const occ = expand(kidEvents(S), today(), addDays(today(), 90)).slice(0, 5);
  const box = h('div', { class: 'agenda' });
  if (!occ.length) box.append(h('p', { class: 'small muted' }, 'Keine Termine in den nächsten 3 Monaten.'));
  for (const o of occ) {
    const t = timeOf(o.start);
    box.append(h('button', { class: 'ev', style: `--ec:${KID.color}`, onclick: () => editEvent(ctx, o.ev, o.date) },
      h('span', { class: 'ev-time' }, dayShort(o.date), h('br'), t || 'ganztägig'),
      h('span', { class: 'ev-main' }, h('span', { class: 'ev-title' }, o.ev.title || '(ohne Titel)'),
        o.ev.location ? h('span', { class: 'ev-sub' }, '📍 ', o.ev.location) : null)));
  }
  box.append(h('div', { class: 'chips flush kid-quick' },
    ...['Kinderarzt', 'Kita', 'Schwimmkurs', 'Zahnarzt', 'Friseur'].map(t => h('button', { class: 'chip', onclick: () => newKidEvent(ctx, t) }, '＋ ', t)),
    h('button', { class: 'chip', onclick: () => newKidEvent(ctx, '') }, '＋ Anderer Termin')));
  root.append(box);

  // Kontakte
  root.append(h('h3', { class: 'sec' }, '☎️ Kontakte'));
  const contacts = p.contacts || [];
  const cbox = h('div', { class: 'card' });
  if (!contacts.length) cbox.append(h('p', { class: 'small muted' }, 'Kinderarzt, Kita & Co. mit Telefonnummer, damit ihr sie schnell anrufen könnt.'));
  contacts.forEach((c, i) => cbox.append(h('div', { class: 'card-row' },
    h('button', { class: 'kid-contact', onclick: () => editContact(ctx, i) },
      h('span', { class: 'card-name' }, c.role), h('span', { class: 'small muted' }, [c.name, c.note].filter(Boolean).join(' · '))),
    h('span', { class: 'card-actions' }, c.phone ? h('a', { class: 'btn sm', href: `tel:${c.phone.replace(/[^\d+]/g, '')}` }, '📞 Anrufen') : null))));
  cbox.append(h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => editContact(ctx, -1) }, '＋ Kontakt')));
  root.append(cbox);

  // Wichtiges
  root.append(h('h3', { class: 'sec' }, '📌 Wichtig'));
  root.append(h('button', { class: 'card kid-notes', onclick: () => editNotes(ctx) },
    p.notes ? h('div', { class: 'kid-pre' }, p.notes) : h('span', { class: 'small muted' }, 'Allergien, Medikamente, Blutgruppe, Krankenkasse … antippen zum Eintragen.')));
  root.append(h('div', { style: 'height:24px' }));
}

const dayShort = (d) => { const n = daysBetween(today(), d); return n === 0 ? 'Heute' : n === 1 ? 'Morgen' : dm(d).slice(0, 6); };

function newKidEvent(ctx, title) {
  const kinderarzt = (profile(ctx.S).contacts || []).find(c => c.role === title);
  editEvent(ctx, null, null, { title, who: [KID.id], location: kinderarzt?.name || '' });
}

function saveBirth(ctx, birth) {
  const p = profile(ctx.S);
  ctx.store.putKid({ id: 'profile', birth, updatedAt: Date.now() });
  // Geburtstag einmalig in den Familienkalender eintragen
  // Gleiches Format wie die Geburtstage im Bereich Familie (kind: 'birthday'), damit er dort nicht doppelt auftaucht.
  const bday = { name: KID.name, year: Number(birth.slice(0, 4)) || null, rel: 'Sohn', person: KID.id };
  const existing = linkedEvent(ctx.S, { eventId: p.bdayEventId })
    || Object.values(ctx.S.events || {}).find(e => !e.deleted && e.kind === 'birthday' && e.bday?.person === KID.id);
  if (existing) {
    ctx.store.putEvent({ id: existing.id, kind: 'birthday', title: `Geburtstag ${KID.name}`, start: birth, end: birth, bday: { ...(existing.bday || {}), ...bday }, updatedAt: Date.now() });
    if (p.bdayEventId !== existing.id) ctx.store.putKid({ id: 'profile', bdayEventId: existing.id });
    ctx.toast('Gespeichert');
  } else {
    const id = ctx.newId();
    ctx.store.putEvent({ id, kind: 'birthday', title: `Geburtstag ${KID.name}`, who: [], start: birth, end: birth, repeat: 'YEARLY', until: '', location: '', notes: '',
      bday, gifts: [], exdates: [], src: 'app', by: ctx.me(), createdAt: Date.now(), updatedAt: Date.now() });
    ctx.store.putKid({ id: 'profile', bdayEventId: id });
    ctx.toast('Gespeichert, Geburtstag steht jetzt im Kalender');
  }
}

function editProfile(ctx) {
  const { h } = ctx; const p = profile(ctx.S);
  const inp = h('input', { type: 'date', value: p.birth || '', max: today() });
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, KID.name), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('label', {}, 'Geburtsdatum', inp),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => { if (!inp.value) return; saveBirth(ctx, inp.value); ctx.closeSheet(); } }, 'Speichern')),
    p.imported ? h('p', { class: 'small muted' }, 'Bisherige Vorsorge wurde beim Einrichten als erledigt übernommen. Einzelne Punkte kannst du unter „Vorsorge“ öffnen und korrigieren.') : null));
}

function editContact(ctx, i) {
  const { h } = ctx; const p = profile(ctx.S); const list = [...(p.contacts || [])];
  const c = i >= 0 ? list[i] : { role: 'Kinderarzt', name: '', phone: '', note: '' };
  const role = h('input', { type: 'text', value: c.role, list: 'kidRoles', placeholder: 'z. B. Kinderarzt' });
  const name = h('input', { type: 'text', value: c.name, placeholder: 'Name, z. B. Dr. Müller' });
  const phone = h('input', { type: 'tel', value: c.phone, placeholder: 'Telefon' });
  const note = h('input', { type: 'text', value: c.note || '', placeholder: 'Notiz, z. B. Sprechzeiten, Gruppe' });
  const save = () => {
    const n = { role: role.value.trim() || 'Kontakt', name: name.value.trim(), phone: phone.value.trim(), note: note.value.trim() };
    if (i >= 0) list[i] = n; else list.push(n);
    ctx.store.putKid({ id: 'profile', contacts: list }); ctx.closeSheet();
  };
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, i >= 0 ? 'Kontakt' : 'Neuer Kontakt'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('datalist', { id: 'kidRoles' }, ...CONTACT_ROLES.map(r => h('option', { value: r }))),
    h('label', {}, 'Wer?', role), h('label', {}, 'Name', name), h('label', {}, 'Telefon', phone), h('label', {}, 'Notiz', note),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Speichern')),
    i >= 0 ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { list.splice(i, 1); ctx.store.putKid({ id: 'profile', contacts: list }); ctx.closeSheet(); } }, 'Löschen')) : null));
}

function editNotes(ctx) {
  const { h } = ctx;
  const ta = h('textarea', { rows: 8, placeholder: 'z. B.\nAllergien: keine\nBlutgruppe: A+\nKrankenkasse: …' }, profile(ctx.S).notes || '');
  ctx.openSheet(h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, '📌 Wichtig'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    ta, h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => { ctx.store.putKid({ id: 'profile', notes: ta.value.trim() }); ctx.closeSheet(); } }, 'Speichern'))));
}

// Beim ersten Einrichten: alles, was laut Plan schon dran war, auf einmal übernehmen
function importBanner(ctx, root) {
  const { h, S } = ctx; const p = profile(S);
  if (p.imported) return;
  const open = pastOpen(p.birth, kidDocs(S));
  if (open.length < 2) return;
  root.append(h('div', { class: 'card kid-import' },
    h('div', { class: 'card-head' }, `${open.length} Vorsorge-Punkte waren schon dran`),
    h('p', { class: 'small' }, 'Wenn alles laut gelbem Heft und Impfpass gemacht ist, übernimm sie auf einmal als erledigt. Einzelne kannst du danach unter „Vorsorge“ wieder öffnen.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => {
        for (const it of open) ctx.store.putKid({ id: it.key, type: it.kind, done: true, date: '', updatedAt: Date.now() });
        ctx.store.putKid({ id: 'profile', imported: Date.now() }); ctx.toast('Übernommen');
      } }, 'Alle als erledigt'),
      h('button', { class: 'btn', onclick: () => { ctx.store.putKid({ id: 'profile', imported: Date.now() }); view = 'vorsorge'; localStorage.setItem('kid-view', view); ctx.render(); } }, 'Einzeln eintragen'))));
}

// ---------- Vorsorge ----------
function careRow(ctx, it) {
  const { h, S } = ctx; const st = STATUS[it.status]; const ev = linkedEvent(S, it.rec);
  return h('button', { class: 'kid-row', onclick: () => openCare(ctx, it) },
    h('span', { class: 'kid-ico' }, it.kind === 'u' ? '🩺' : '💉'),
    h('span', { class: 'ev-main' },
      h('span', { class: 'ev-title' }, it.title, it.kind === 'u' ? h('span', { class: 'muted' }, ' · ', it.sub) : null),
      h('span', { class: 'ev-sub' }, when(it)),
      ev && it.status !== 'done' ? h('span', { class: 'ev-sub kid-ev' }, '📅 Termin am ', dm(ev.start.slice(0, 10)).slice(0, 6), timeOf(ev.start) ? ' um ' + timeOf(ev.start) : '') : null),
    h('span', { class: 'pill ' + st.cls }, st.text));
}

function renderCare(ctx, root) {
  const { h, S } = ctx; const p = profile(S);
  root.append(h('div', { class: 'chips' },
    h('button', { class: 'chip' + (careTab === 'u' ? ' on' : ''), onclick: () => { careTab = 'u'; localStorage.setItem('kid-care', 'u'); ctx.render(); } }, '🩺 U-Untersuchungen'),
    h('button', { class: 'chip' + (careTab === 'v' ? ' on' : ''), onclick: () => { careTab = 'v'; localStorage.setItem('kid-care', 'v'); ctx.render(); } }, '💉 Impfungen')));
  if (!p.birth) { root.append(h('p', { class: 'pad' }, 'Bitte zuerst in der Übersicht das Geburtsdatum eintragen.')); return; }
  importBanner(ctx, root);
  const all = plan(p.birth, kidDocs(S));
  if (careTab === 'u') {
    const list = h('div', { class: 'kid-list' });
    for (const it of all.filter(x => x.kind === 'u')) list.append(careRow(ctx, it));
    root.append(list, h('p', { class: 'small muted pad' }, 'U10, U11 und J2: ', EXTRA_NOTE));
  } else {
    for (const v of VACCINES) {
      const doses = all.filter(x => x.kind === 'vacc' && x.vaccine.id === v.id);
      root.append(h('div', { class: 'card' },
        h('div', { class: 'card-head' }, v.name), h('div', { class: 'small muted' }, v.against),
        h('div', { class: 'chips flush kid-doses' }, ...doses.map(d => h('button', { class: 'chip dose ' + STATUS[d.status].cls, onclick: () => openCare(ctx, d) },
          doses.length > 1 ? `${d.dose.n}. ` : '', d.status === 'done' ? '✓ ' + (d.rec?.date ? dm(d.rec.date) : 'erledigt') : d.status === 'skip' ? 'ausgelassen' : when(d).replace(/ \(in .*\)/, ''))))));
    }
    // Weitere Impfungen (FSME, Grippe, Reise …)
    const extra = Object.values(kidDocs(S)).filter(d => d.type === 'vaccx').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    root.append(h('div', { class: 'card' },
      h('div', { class: 'card-head' }, 'Weitere Impfungen'), h('div', { class: 'small muted' }, 'z. B. FSME, Grippe, Reiseimpfungen'),
      ...extra.map(x => h('button', { class: 'card-row kid-contact', onclick: () => editExtraVacc(ctx, x) }, h('span', { class: 'card-name' }, x.name), h('span', { class: 'small muted' }, dm(x.date)))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => editExtraVacc(ctx, null) }, '＋ Impfung eintragen'))));
  }
  root.append(h('p', { class: 'small muted pad kid-foot' }, careTab === 'u'
    ? 'Zeiträume nach dem gelben Kinder-Untersuchungsheft. „Spätestens“ ist die Toleranzgrenze, bis zu der die Kasse die Untersuchung bezahlt.'
    : 'Nach dem STIKO-Impfkalender 2026 (Standardimpfungen). Maßgeblich sind Impfpass und Kinderarzt. Seit 2026 entfällt die MenC-Impfung im Kleinkindalter.'));
}

function openCare(ctx, it) {
  const { h, S, store } = ctx; const rec = it.rec || {}; const ev = linkedEvent(S, rec);
  const evDate = ev?.start?.slice(0, 10);
  const date = h('input', { type: 'date', value: rec.date || (evDate && evDate <= today() ? evDate : today()), max: today() });
  const notes = h('textarea', { rows: 2, placeholder: it.kind === 'u' ? 'Notiz vom Arzt' : 'Impfstoff / Charge / Arzt' }, rec.notes || '');
  const height = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(rec.height), placeholder: 'Größe cm' });
  const weight = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(rec.weight, 3), placeholder: 'Gewicht kg' });
  const head = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(rec.head), placeholder: 'Kopf cm' });
  const save = () => {
    const d = { id: it.key, type: it.kind, done: true, date: date.value || '', notes: notes.value.trim(), skip: false, updatedAt: Date.now(), by: ctx.me() };
    if (it.kind === 'u') Object.assign(d, { height: num(height.value), weight: num(weight.value), head: num(head.value) });
    store.putKid(d); ctx.toast(`${it.title} eingetragen`); ctx.closeSheet();
  };
  const planEvent = () => {
    const id = ctx.newId();
    const d = it.from > today() ? it.from : addDays(today(), 7);
    const arzt = (profile(S).contacts || []).find(c => c.role === 'Kinderarzt');
    store.putKid({ id: it.key, type: it.kind, eventId: id });
    editEvent(ctx, null, d, { id, title: it.kind === 'u' ? `${it.title}-Untersuchung ${KID.name}` : `Impfung ${KID.name}: ${it.vaccine.name}`,
      who: [KID.id], start: `${d}T09:00`, end: `${d}T09:45`, location: arzt?.name || '', notes: it.kind === 'u' ? 'Gelbes Heft mitnehmen' : 'Impfpass mitnehmen' });
  };
  const range = it.kind === 'u'
    ? (it.from === it.to ? `Am ${dm(it.from)}` : `Empfohlen ${dm(it.from)} – ${dm(it.to)}${it.tol > it.to ? `, spätestens ${dm(it.tol)}` : ''}`)
    : `Ab ${dm(it.from)}${it.to ? ` bis ${dm(it.to)}` : ''}`;
  ctx.openSheet(h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, it.kind === 'u' ? `🩺 ${it.title}` : `💉 ${it.title}`), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('p', { class: 'small muted' }, it.sub, it.extra ? ` · ${EXTRA_NOTE}` : '', it.optional ? ` · ${it.optional}` : ''),
    h('p', { class: 'small' }, range, ' · ', h('span', { class: 'pill ' + STATUS[it.status].cls }, STATUS[it.status].text)),
    ev ? h('button', { class: 'btn kid-evbtn', onclick: () => editEvent(ctx, ev, evDate) }, `📅 Termin: ${dayLabel(evDate)}${timeOf(ev.start) ? ', ' + timeOf(ev.start) : ''}`)
      : it.status !== 'done' ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: planEvent }, '📅 Termin im Kalender eintragen')) : null,
    h('h3', {}, it.status === 'done' ? 'Eingetragen' : 'Erledigt?'),
    h('label', {}, 'Datum', date),
    it.kind === 'u' ? h('div', { class: 'row kid-meas' }, height, weight, head) : null,
    notes,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, it.status === 'done' ? 'Speichern' : '✓ Als erledigt speichern')),
    it.status === 'done' || it.status === 'skip'
      ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { store.putKid({ id: it.key, done: false, date: '', skip: false }); ctx.closeSheet(); } }, 'Wieder als offen markieren'))
      : (it.optional || it.extra || it.status === 'missed')
        ? h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { store.putKid({ id: it.key, type: it.kind, skip: true }); ctx.closeSheet(); } }, 'Nicht gemacht / auslassen'))
        : null));
}

function editExtraVacc(ctx, x) {
  const { h, store } = ctx; const isNew = !x; const d = x || { id: 'vx-' + ctx.newId(), type: 'vaccx', name: '', date: today(), notes: '' };
  const name = h('input', { type: 'text', value: d.name, list: 'kidVx', placeholder: 'z. B. FSME 1. Dosis' });
  const date = h('input', { type: 'date', value: d.date, max: today() });
  const notes = h('input', { type: 'text', value: d.notes || '', placeholder: 'Impfstoff / Charge' });
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, '💉 Impfung'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('datalist', { id: 'kidVx' }, ...['FSME', 'Grippe', 'Hepatitis A', 'COVID-19', 'Tollwut', 'Typhus'].map(v => h('option', { value: v }))),
    h('label', {}, 'Impfung', name), h('label', {}, 'Datum', date), h('label', {}, 'Notiz', notes),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      if (!name.value.trim()) return ctx.toast('Bitte einen Namen eingeben');
      store.putKid({ ...d, name: name.value.trim(), date: date.value, notes: notes.value.trim(), updatedAt: Date.now() }); ctx.closeSheet();
    } }, 'Speichern')),
    !isNew ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { store.deleteKid(d.id); ctx.closeSheet(); } }, 'Löschen')) : null));
}

// ---------- Größen ----------
function renderSizes(ctx, root) {
  const { h, S, store } = ctx; const sizes = profile(S).sizes || {};
  root.append(h('h3', { class: 'sec' }, '👕 Aktuelle Größen'));
  const card = h('div', { class: 'card kid-sizes' });
  for (const f of SIZE_FIELDS) {
    const cur = sizes[f.id] || {};
    const inp = h('input', { type: 'text', 'data-keep': '', value: cur.v || '', placeholder: f.ph, enterkeyhint: 'done' });
    inp.addEventListener('change', () => {
      const v = inp.value.trim();
      store.putKid({ id: 'profile', sizes: { ...(profile(ctx.S).sizes || {}), [f.id]: { v, at: today() } } });
      ctx.toast(`${f.name}: ${v || 'gelöscht'}`);
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    card.append(h('label', { class: 'kid-size' },
      h('span', { class: 'kid-size-name' }, f.icon, ' ', f.name, cur.at && cur.v ? h('span', { class: 'small muted' }, `seit ${MONTHS[parseYmd(cur.at).getMonth()].slice(0, 3)}. ${parseYmd(cur.at).getFullYear()}`) : null),
      inp));
  }
  root.append(card, h('div', { class: 'pad' }, h('button', { class: 'btn', onclick: shareSizes(ctx) }, '📤 Größen teilen (z. B. für Oma)')));

  // Messungen (eigene + aus U-Untersuchungen)
  const docs = Object.values(kidDocs(S));
  const meas = [
    ...docs.filter(d => d.type === 'measure'),
    ...docs.filter(d => d.type === 'u' && d.date && (d.height || d.weight)).map(d => ({ ...d, from: d.id.slice(2) })),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  root.append(h('h3', { class: 'sec' }, '📈 Größe & Gewicht'));
  const box = h('div', { class: 'card' });
  if (!meas.length) box.append(h('p', { class: 'small muted' }, 'Noch nichts gemessen. Werte aus den U-Untersuchungen erscheinen hier automatisch.'));
  meas.forEach((m, i) => {
    const prev = meas.slice(i + 1).find(x => x.height);
    const dh = m.height && prev?.height ? m.height - prev.height : null;
    box.append(h('button', { class: 'card-row kid-contact', onclick: () => m.type === 'measure' ? editMeasure(ctx, m) : openCareByKey(ctx, m.id) },
      h('span', {}, h('span', { class: 'card-name' }, dm(m.date)), m.from ? h('span', { class: 'small muted' }, ' · ', m.from) : null),
      h('span', { class: 'kid-meas-vals' },
        m.height ? `${fmtNum(m.height)} cm` : '', m.height && m.weight ? ' · ' : '', m.weight ? `${fmtNum(m.weight, 3)} kg` : '',
        dh ? h('span', { class: 'small muted' }, ` (+${fmtNum(dh)})`) : null)));
  });
  box.append(h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => editMeasure(ctx, null) }, '＋ Messung')));
  root.append(box, h('div', { style: 'height:24px' }));
}

function openCareByKey(ctx, key) {
  const it = plan(profile(ctx.S).birth, kidDocs(ctx.S)).find(p => p.key === key);
  if (it) openCare(ctx, it);
}

const shareSizes = (ctx) => async () => {
  const sizes = profile(ctx.S).sizes || {};
  const lines = SIZE_FIELDS.filter(f => sizes[f.id]?.v).map(f => `${f.name}: ${sizes[f.id].v}`);
  if (!lines.length) return ctx.toast('Noch keine Größen eingetragen');
  const text = `${KID.name}s Größen (Stand ${dm(today())}):\n` + lines.join('\n');
  try { await navigator.share({ text }); } catch { await navigator.clipboard?.writeText(text); ctx.toast('Kopiert'); }
};

function editMeasure(ctx, m) {
  const { h, store } = ctx; const isNew = !m; const d = m || { id: 'm-' + ctx.newId(), type: 'measure', date: today() };
  const date = h('input', { type: 'date', value: d.date, max: today() });
  const height = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(d.height), placeholder: 'z. B. 92,5' });
  const weight = h('input', { type: 'text', inputmode: 'decimal', value: fmtNum(d.weight, 3), placeholder: 'z. B. 13,4' });
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, '📏 Messung'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('label', {}, 'Datum', date), h('label', {}, 'Größe (cm)', height), h('label', {}, 'Gewicht (kg)', weight),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      const hh = num(height.value); const ww = num(weight.value);
      if (hh == null && ww == null) return ctx.toast('Bitte Größe oder Gewicht eingeben');
      store.putKid({ ...d, date: date.value || today(), height: hh, weight: ww, updatedAt: Date.now() }); ctx.closeSheet();
    } }, 'Speichern')),
    !isNew ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { store.deleteKid(d.id); ctx.closeSheet(); } }, 'Löschen')) : null));
}

// ---------- Geschenkideen ----------
function renderGifts(ctx, root) {
  const { h, S, store } = ctx; const birth = profile(S).birth;
  const add = (title) => {
    const occ = giftFilter === 'Alle' ? soonestOccasion(birth) : giftFilter;
    store.putKid({ id: 'g-' + ctx.newId(), type: 'gift', title, occasion: occ, status: 'idee', by: ctx.me(), createdAt: Date.now() });
    ctx.toast(`Für ${occ} gemerkt`);
    giftDraft = ''; ctx.render(); // Eingabefeld hat data-keep, daher selbst neu zeichnen und Fokus behalten
    setTimeout(() => document.getElementById('giftInput')?.focus(), 0);
  };
  const inp = h('input', { id: 'giftInput', type: 'text', 'data-keep': '', placeholder: 'Neue Idee, z. B. Laufrad', value: giftDraft, enterkeyhint: 'done', autocomplete: 'off' });
  inp.addEventListener('input', () => { giftDraft = inp.value; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && inp.value.trim()) add(inp.value.trim()); });
  root.append(h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '＋'), inp,
    h('button', { class: 'clear-btn', 'aria-label': 'Hinzufügen', onclick: () => { if (inp.value.trim()) add(inp.value.trim()); } }, '›')));

  root.append(h('div', { class: 'chips scroll' }, ...['Alle', ...OCCASIONS].map(o => {
    const d = o === 'Alle' || o === 'Einfach so' ? null : nextOccasion(o, birth);
    const n = d ? daysBetween(today(), d) : null;
    return h('button', { class: 'chip' + (giftFilter === o ? ' on' : ''), onclick: () => { giftFilter = o; ctx.render(); } },
      o, n != null ? h('span', { class: 'chip-sub' }, n === 0 ? ' · heute' : ` · ${n} T.`) : null);
  })));

  const gifts = Object.values(kidDocs(S)).filter(d => d.type === 'gift' && (giftFilter === 'Alle' || d.occasion === giftFilter))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const ideas = gifts.filter(g => g.status === 'idee'); const bought = gifts.filter(g => g.status === 'gekauft'); const given = gifts.filter(g => g.status === 'verschenkt');
  if (!gifts.length) root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '🎁'), h('div', {}, 'Noch keine Ideen.'),
    h('div', { class: 'muted small' }, 'Wenn Valentin sich etwas wünscht oder euch etwas einfällt: oben eintippen.')));
  const row = (g) => h('div', { class: 'kgift' + (g.status !== 'idee' ? ' got' : '') },
    h('button', { class: 'kgift-check', 'aria-label': 'Gekauft', onclick: () => store.putKid({ id: g.id, status: g.status === 'idee' ? 'gekauft' : 'idee', updatedAt: Date.now() }) }, g.status === 'idee' ? '' : '✓'),
    h('button', { class: 'kgift-main', onclick: () => editGift(ctx, g) },
      h('span', { class: 'ev-title' }, g.title),
      h('span', { class: 'ev-sub' }, [giftFilter === 'Alle' ? g.occasion : null, g.price ? `ca. ${g.price} €` : null, g.link ? '🔗 Link' : null, g.by ? `von ${g.by}` : null].filter(Boolean).join(' · '))));
  if (ideas.length) root.append(h('div', { class: 'kid-list' }, ...ideas.map(row)));
  if (bought.length) root.append(h('h3', { class: 'sec' }, '🛍️ Gekauft, liegt bereit'), h('div', { class: 'kid-list' }, ...bought.map(row)));
  if (given.length) root.append(h('h3', { class: 'sec muted' }, `🎉 Verschenkt (${given.length})`), h('div', { class: 'kid-list' }, ...given.slice(-10).reverse().map(row)));
  if (ideas.length) root.append(h('div', { class: 'pad' }, h('button', { class: 'btn', onclick: shareGifts(ctx, ideas) }, '📤 Wunschliste teilen')));
  root.append(h('div', { style: 'height:24px' }));
}

function soonestOccasion(birth) {
  const c = ['Geburtstag', 'Weihnachten', 'Ostern'].map(o => [o, nextOccasion(o, birth)]).filter(x => x[1]).sort((a, b) => a[1].localeCompare(b[1]));
  return c[0]?.[0] || 'Einfach so';
}

const shareGifts = (ctx, ideas) => async () => {
  const sizes = profile(ctx.S).sizes || {};
  const sz = ['kleidung', 'schuhe'].filter(k => sizes[k]?.v).map(k => `${SIZE_FIELDS.find(f => f.id === k).name} ${sizes[k].v}`);
  const text = `Wunschliste ${KID.name}${giftFilter !== 'Alle' ? ` (${giftFilter})` : ''}:\n` + ideas.map(g => `• ${g.title}${g.link ? ' ' + g.link : ''}`).join('\n') + (sz.length ? `\n\nGrößen: ${sz.join(', ')}` : '');
  try { await navigator.share({ text }); } catch { await navigator.clipboard?.writeText(text); ctx.toast('Kopiert'); }
};

function editGift(ctx, g) {
  const { h, store } = ctx;
  const title = h('input', { type: 'text', value: g.title });
  const occ = h('select', {}, ...OCCASIONS.map(o => h('option', { value: o, selected: g.occasion === o }, o)));
  const price = h('input', { type: 'text', inputmode: 'decimal', value: g.price || '', placeholder: 'Preis ca. €' });
  const link = h('input', { type: 'url', value: g.link || '', placeholder: 'Link zum Shop (optional)' });
  const notes = h('input', { type: 'text', value: g.notes || '', placeholder: 'Notiz, z. B. Farbe, wer schenkt' });
  const st = h('select', {}, ...[['idee', '💡 Idee'], ['gekauft', '🛍️ Gekauft'], ['verschenkt', '🎉 Verschenkt']].map(([k, v]) => h('option', { value: k, selected: g.status === k }, v)));
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, '🎁 Geschenkidee'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    title, h('label', {}, 'Anlass', occ), h('label', {}, 'Status', st), h('label', {}, 'Preis', price), h('label', {}, 'Link', link), h('label', {}, 'Notiz', notes),
    g.link ? h('div', { class: 'row' }, h('a', { class: 'btn', href: g.link, target: '_blank', rel: 'noopener' }, '🔗 Link öffnen')) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      store.putKid({ id: g.id, title: title.value.trim() || g.title, occasion: occ.value, status: st.value, price: price.value.trim(), link: link.value.trim(), notes: notes.value.trim(), updatedAt: Date.now() });
      ctx.closeSheet();
    } }, 'Speichern')),
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { store.deleteKid(g.id); ctx.closeSheet(); } }, 'Löschen'))));
}
