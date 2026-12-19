// Familien-Bereich: Pinnwand, Geburtstage und Geschenkideen.
// Geburtstage sind jährliche Termine im Familienkalender (kind: 'birthday') und werden damit
// automatisch im Kalender angezeigt und mit Google Kalender synchronisiert.
// Geschenkideen hängen am Geburtstag (Feld gifts) und gehen nicht zu Google.
import { PEOPLE, personById, expand, today, parseYmd, ymd, daysBetween, timeOf, MONTHS } from './calendar-core.js';

const ACCENT = '#e8590c';
let view = localStorage.getItem('fam-view') || 'pinnwand';
let giftFilter = 'offen';
let showOld = false;
let noteDraft = '';
let bdayDraft = '';

export const NOTE_COLORS = {
  gelb: { bg: '#fff3bf', dark: '#5c4d00' },
  rosa: { bg: '#ffdeeb', dark: '#5f1d3a' },
  blau: { bg: '#d0ebff', dark: '#0b3a5e' },
  gruen: { bg: '#d3f9d8', dark: '#1b4d23' },
  lila: { bg: '#e5dbff', dark: '#3b2a75' },
  orange: { bg: '#ffe8cc', dark: '#663c00' },
};
const STATUS = {
  idee: { icon: '💡', name: 'Idee' },
  gekauft: { icon: '🛍️', name: 'Gekauft' },
  verschenkt: { icon: '🎁', name: 'Verschenkt' },
};
const OCCASIONS = { geburtstag: '🎂 Geburtstag', weihnachten: '🎄 Weihnachten', sonstiges: '✨ Sonstiges' };

// ---------- Geburtstage: Logik ----------
export const isBirthday = (ev) => !ev.deleted && (ev.kind === 'birthday' || (ev.repeat === 'YEARLY' && /geburtstag|🎂/i.test(ev.title || '')));
export function bdayName(ev) {
  if (ev.bday?.name) return ev.bday.name;
  return (ev.title || '').replace(/🎂/g, '').replace(/geburtstag(\s+(von|of))?/i, '').replace(/[´'’]s\b/, '').replace(/\s+/g, ' ').trim() || ev.title;
}
const md = (ev) => { const d = parseYmd(ev.start); return [d.getMonth(), d.getDate()]; };
export const birthYear = (ev) => ev.bday?.year || null;

// Nächster Geburtstag ab ref (inklusive). Am 29.02. in Nicht-Schaltjahren wird am 28.02. erinnert.
export function nextBirthday(ev, ref = today()) {
  const [m, d] = md(ev); const r = parseYmd(ref);
  for (const y of [r.getFullYear(), r.getFullYear() + 1]) {
    let x = new Date(y, m, d); if (x.getMonth() !== m) x = new Date(y, m + 1, 0);
    const s = ymd(x);
    if (s >= ref) return { date: s, days: daysBetween(ref, s), age: birthYear(ev) ? y - birthYear(ev) : null };
  }
}
export const birthdays = (S) => Object.values(S.events || {}).filter(isBirthday)
  .map(ev => ({ ev, name: bdayName(ev), ...nextBirthday(ev) }))
  .sort((a, b) => a.days - b.days || a.name.localeCompare(b.name, 'de'));
export const upcoming = (S, days = 14) => birthdays(S).filter(b => b.days <= days);

const inDays = (n) => n === 0 ? 'heute' : n === 1 ? 'morgen' : n === 2 ? 'übermorgen' : `in ${n} Tagen`;
const shortDate = (s) => { const d = parseYmd(s); return `${d.getDate()}. ${MONTHS[d.getMonth()].slice(0, 3)}`; };

// "Oma Gisela 12.3.1955", "Valentin 5. Mai 2021", "Tante Eva 1.10."
export function parseBirthday(input, ref = new Date()) {
  let s = ` ${input.trim()} `; let day = null; let month = null; let year = null;
  s = s.replace(/\s(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?(?=\s)/, (_, d, m, y) => { day = +d; month = +m; year = y ? +y : null; return ' '; });
  if (!day) s = s.replace(/\s(\d{1,2})\.?\s*([a-zäöü]{3,9})\.?(?:\s+(\d{4}))?(?=\s)/i, (all, d, mon, y) => {
    const i = MONTHS.findIndex(x => x.toLowerCase().startsWith(mon.toLowerCase().replace('ae', 'ä').slice(0, 3)));
    if (i < 0) return all; day = +d; month = i + 1; year = y ? +y : null; return ' ';
  });
  if (year && year < 100) year += year > ref.getFullYear() % 100 ? 1900 : 2000;
  const name = s.replace(/geburtstag(\s+von)?/i, '').replace(/\s+/g, ' ').trim();
  const valid = day && month && day <= 31 && month <= 12;
  return { name: name ? name[0].toUpperCase() + name.slice(1) : '', day: valid ? day : null, month: valid ? month : null, year: valid ? year : null };
}

// ---------- Pinnwand: Logik ----------
const notesOf = (S) => Object.values(S.notes || {});
const isOld = (n) => n.until && n.until < today();
const seenAt = () => Number(localStorage.getItem('fam-seen') || 0);
export const unreadNotes = (S, me) => notesOf(S).filter(n => !isOld(n) && (n.createdAt || 0) > seenAt() && n.by !== me).length;
// Kennzahl für den Bereichs-Umschalter: ungelesene Notizen + heutige Geburtstage
export const familyBadge = (S, me) => unreadNotes(S, me) + upcoming(S, 0).length;

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'gerade eben'; if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60); if (h < 24) return `vor ${h} Std.`;
  const d = Math.round(h / 24); if (d === 1) return 'gestern';
  return d < 7 ? `vor ${d} Tagen` : new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' });
}
const defaultColor = (me) => {
  const i = PEOPLE.findIndex(p => p.name.toLowerCase() === (me || '').toLowerCase());
  return ['rosa', 'blau', 'orange'][i] || 'gelb';
};

// ---------- Rendering ----------
export function familyTabs(ctx) {
  const go = (v) => () => { view = v; localStorage.setItem('fam-view', v); ctx.render(); window.scrollTo(0, 0); };
  const n = unreadNotes(ctx.S, ctx.me());
  const soon = upcoming(ctx.S, 7).length;
  const open = birthdays(ctx.S).reduce((a, b) => a + (b.ev.gifts || []).filter(g => g.status === 'idee').length, 0);
  return [
    { id: 'pinnwand', icon: '📌', name: 'Pinnwand', badge: view === 'pinnwand' ? 0 : n, hot: true },
    { id: 'geburtstage', icon: '🎂', name: 'Geburtstage', badge: soon },
    { id: 'geschenke', icon: '🎁', name: 'Geschenke', badge: open },
  ].map(t => ({ ...t, active: t.id === view, onclick: go(t.id) }));
}

export function renderFamily(ctx) {
  const { $ } = ctx;
  document.documentElement.style.setProperty('--accent', ACCENT);
  $('#title').textContent = { pinnwand: 'Pinnwand', geburtstage: 'Geburtstage', geschenke: 'Geschenkideen' }[view] || 'Familie';
  const root = $('#view'); root.replaceChildren();
  if (ctx.store?.famError) root.append(ctx.h('p', { class: 'small note pad' }, `⚠️ Pinnwand kann nicht synchronisieren (${ctx.store.famError}). In Firebase müssen die Regeln aus firestore.rules neu veröffentlicht werden.`));
  if (view === 'geburtstage') renderBirthdays(ctx, root);
  else if (view === 'geschenke') renderGifts(ctx, root);
  else renderBoard(ctx, root);
}

// ----- Pinnwand -----
function renderBoard(ctx, root) {
  const { h, S, me } = ctx;
  // "Heute"-Karte: Termine und anstehende Geburtstage auf einen Blick
  const t = today();
  const evs = expand(Object.values(S.events || {}).filter(e => !e.deleted && !isBirthday(e)), t, t);
  const soon = upcoming(S, 14);
  const d = new Date();
  root.append(h('div', { class: 'card today-card' },
    h('div', { class: 'card-head' }, `${['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`),
    evs.length
      ? h('div', { class: 'today-list' }, ...evs.slice(0, 4).map(o => h('div', { class: 'small' }, '📅 ', timeOf(o.start) ? h('strong', {}, timeOf(o.start), ' ') : null, o.ev.title)),
          evs.length > 4 ? h('div', { class: 'small muted' }, `+ ${evs.length - 4} weitere`) : null)
      : h('div', { class: 'small muted' }, '📅 Heute keine Termine'),
    ...soon.slice(0, 3).map(b => h('button', { class: 'link small today-bday', onclick: () => editBirthday(ctx, b.ev) },
      `🎂 ${b.name} ${inDays(b.days)}${b.age ? ` · wird ${b.age}` : ''}${giftHint(b.ev)}`))));

  // Neue Notiz
  const inp = h('textarea', { id: 'noteInput', 'data-keep': '', rows: 1, placeholder: 'Notiz für die Familie …', enterkeyhint: 'send' }, noteDraft);
  const post = () => {
    const text = inp.value.trim(); if (!text) return;
    noteDraft = ''; inp.value = ''; inp.blur();
    ctx.store.putNote({ id: ctx.newId(), text, by: me(), color: defaultColor(me()), to: [], pinned: false, until: '', hearts: {}, createdAt: Date.now() });
    localStorage.setItem('fam-seen', String(Date.now()));
  };
  inp.addEventListener('input', () => { noteDraft = inp.value; inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 140) + 'px'; });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); post(); } });
  root.append(h('div', { class: 'add-bar note-bar' }, h('span', { class: 'add-plus' }, '📝'), inp,
    h('button', { class: 'clear-btn send', 'aria-label': 'Anheften', onclick: post }, '➤')));

  const all = notesOf(S);
  const live = all.filter(n => !isOld(n)).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0));
  const old = all.filter(isOld).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const seen = seenAt();
  if (!live.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📌'), h('div', {}, 'Noch nichts angepinnt.'),
      h('div', { class: 'muted small' }, 'Zum Beispiel „Paket für Marian liegt beim Nachbarn“ oder „Valentin hat morgen Turnen, Sachen gepackt?“')));
  } else {
    root.append(h('div', { class: 'board' }, ...live.map(n => noteCard(ctx, n, (n.createdAt || 0) > seen && n.by !== me()))));
  }
  if (old.length) {
    root.append(h('div', { class: 'center' }, h('button', { class: 'link small', onclick: () => { showOld = !showOld; ctx.render(); } },
      showOld ? 'Abgelaufene ausblenden' : `${old.length} abgelaufene anzeigen`)));
    if (showOld) root.append(h('div', { class: 'board old' }, ...old.map(n => noteCard(ctx, n, false))));
  }
  root.append(h('div', { class: 'spacer' }));
  // Gesehen-Markierung erst nach dem Zeichnen setzen, damit "neu" einmal sichtbar ist
  clearTimeout(renderBoard._t);
  renderBoard._t = setTimeout(() => { if (view === 'pinnwand' && document.visibilityState === 'visible') localStorage.setItem('fam-seen', String(Date.now())); }, 1500);
}

function noteCard(ctx, n, fresh) {
  const { h, me } = ctx;
  const c = NOTE_COLORS[n.color] || NOTE_COLORS.gelb;
  const hearts = Object.keys(n.hearts || {}).filter(k => n.hearts[k]);
  const mine = !!n.hearts?.[me()];
  const to = (n.to || []).map(id => personById(id)?.name).filter(Boolean);
  return h('div', { class: 'pin' + (n.pinned ? ' pinned' : '') + (fresh ? ' fresh' : ''), style: `--nb:${c.bg};--nt:${c.dark}`, onclick: () => editNote(ctx, n) },
    n.pinned ? h('span', { class: 'pin-pin' }, '📌') : null,
    fresh ? h('span', { class: 'pin-new' }, 'neu') : null,
    to.length ? h('div', { class: 'pin-to' }, 'für ', to.join(', ')) : null,
    h('div', { class: 'pin-text' }, n.text),
    h('div', { class: 'pin-foot' },
      h('span', {}, n.by ? `${n.by} · ` : '', ago(n.createdAt || Date.now()), n.until ? ` · bis ${shortDate(n.until)}` : ''),
      h('button', { class: 'pin-heart' + (mine ? ' on' : ''), 'aria-label': 'Gefällt mir', onclick: (e) => {
        e.stopPropagation();
        if (!me()) { ctx.toast('Bitte erst in den Einstellungen deinen Namen eintragen'); return; }
        ctx.store.putNote({ id: n.id, hearts: { ...(n.hearts || {}), [me()]: !mine } });
      } }, mine ? '❤️' : '🤍', hearts.length ? ` ${hearts.length}` : '')));
}

function editNote(ctx, n) {
  const { h, store, toast, openSheet, closeSheet } = ctx;
  let color = n.color || 'gelb'; let to = [...(n.to || [])];
  const text = h('textarea', { rows: 4 }, n.text || '');
  const pinned = h('input', { type: 'checkbox', checked: !!n.pinned });
  const until = h('input', { type: 'date', value: n.until || '' });
  const colors = h('div', { class: 'swatches' });
  const drawColors = () => colors.replaceChildren(...Object.entries(NOTE_COLORS).map(([k, c]) =>
    h('button', { class: 'swatch' + (k === color ? ' on' : ''), style: `background:${c.bg}`, 'aria-label': k, onclick: () => { color = k; drawColors(); } })));
  drawColors();
  const whoBox = h('div', { class: 'chips flush' });
  const drawWho = () => whoBox.replaceChildren(...PEOPLE.map(p => h('button', { class: 'chip person' + (to.includes(p.id) ? ' on' : ''), style: `--pc:${p.color}`,
    onclick: () => { to = to.includes(p.id) ? to.filter(x => x !== p.id) : [...to, p.id]; drawWho(); } }, h('span', { class: 'dot', style: `background:${p.color}` }), p.name)));
  drawWho();
  const hearts = Object.keys(n.hearts || {}).filter(k => n.hearts[k]);
  openSheet(h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, 'Notiz'), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    text,
    h('label', {}, 'Farbe'), colors,
    h('label', {}, 'Für wen? (optional)'), whoBox,
    h('label', { class: 'switch' }, pinned, ' Oben anpinnen'),
    h('label', {}, 'Anzeigen bis (optional, danach wird sie ausgeblendet)', until),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      const t = text.value.trim(); if (!t) { toast('Notiz ist leer'); return; }
      store.putNote({ id: n.id, text: t, color, to, pinned: pinned.checked, until: until.value || '', editedAt: Date.now() });
      closeSheet();
    } }, 'Speichern')),
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: () => { if (!confirm('Notiz abnehmen?')) return; store.deleteNote(n.id); toast('Abgenommen'); closeSheet(); } }, '🗑️ Abnehmen')),
    h('p', { class: 'small muted' }, n.by ? `Von ${n.by}, ${ago(n.createdAt || Date.now())}` : '', hearts.length ? ` · ❤️ ${hearts.join(', ')}` : '')));
}

// ----- Geburtstage -----
const giftHint = (ev) => { const n = (ev.gifts || []).filter(g => g.status !== 'verschenkt').length; return n ? ` · 🎁 ${n}` : ''; };

function renderBirthdays(ctx, root) {
  const { h, S } = ctx;
  const inp = h('input', { id: 'bdayQuick', 'data-keep': '', type: 'text', placeholder: 'z. B. „Oma Gisela 12.3.1955“', autocomplete: 'off', enterkeyhint: 'done', value: bdayDraft });
  const hint = h('div', { class: 'cal-hint small muted' });
  const showHint = () => {
    bdayDraft = inp.value;
    if (!bdayDraft.trim()) { hint.textContent = ''; return; }
    const p = parseBirthday(bdayDraft);
    hint.textContent = [p.name || 'Name?', p.day ? `${p.day}. ${MONTHS[p.month - 1]}${p.year ? ' ' + p.year : ''}` : 'Datum?'].join(' · ');
  };
  const open = () => { const p = parseBirthday(inp.value); bdayDraft = ''; inp.value = ''; inp.blur(); editBirthday(ctx, null, p); };
  inp.addEventListener('input', showHint);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  root.append(h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '＋'), inp, h('button', { class: 'clear-btn', 'aria-label': 'Geburtstag anlegen', onclick: open }, '›')), hint);
  showHint();

  const list = birthdays(S);
  // Familienmitglieder, deren Geburtstag noch fehlt
  const missing = PEOPLE.filter(p => !list.some(b => b.ev.bday?.person === p.id || b.name.toLowerCase() === p.name.toLowerCase()));
  if (missing.length) root.append(h('div', { class: 'chips' }, h('span', { class: 'small muted', style: 'align-self:center' }, 'Noch eintragen:'),
    ...missing.map(p => h('button', { class: 'chip', onclick: () => editBirthday(ctx, null, { name: p.name, person: p.id }) }, '＋ ', p.name))));

  if (!list.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '🎂'), h('div', {}, 'Noch keine Geburtstage.'),
      h('div', { class: 'muted small' }, 'Sie erscheinen automatisch auch im Familienkalender.')));
    return;
  }
  let lastMonth = null;
  const box = h('div', { class: 'agenda' });
  for (const b of list) {
    const d = parseYmd(b.date);
    const label = b.days <= 30 ? 'Demnächst' : `${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
    if (label !== lastMonth) { box.append(h('div', { class: 'day-head' }, label)); lastMonth = label; }
    box.append(bdayRow(ctx, b));
  }
  root.append(box, h('p', { class: 'small muted center cal-sync' }, '🔔 Erinnerung kommt über den Google Kalender: 7 Tage und 1 Tag vorher.'));
  root.append(h('button', { class: 'fab', 'aria-label': 'Geburtstag anlegen', onclick: () => editBirthday(ctx, null) }, '＋'));
}

function bdayRow(ctx, b) {
  const { h } = ctx; const d = parseYmd(b.date);
  const gifts = (b.ev.gifts || []).filter(g => g.status !== 'verschenkt');
  const bought = gifts.filter(g => g.status === 'gekauft').length;
  return h('button', { class: 'ev bday' + (b.days === 0 ? ' now' : b.days <= 7 ? ' soon' : ''), onclick: () => editBirthday(ctx, b.ev) },
    h('span', { class: 'bday-date' }, h('strong', {}, d.getDate()), h('span', {}, MONTHS[d.getMonth()].slice(0, 3))),
    h('span', { class: 'ev-main' },
      h('span', { class: 'ev-title' }, b.days === 0 ? '🎉 ' : '', b.name),
      h('span', { class: 'ev-sub' }, [b.age ? `wird ${b.age}` : null, inDays(b.days), b.ev.bday?.rel].filter(Boolean).join(' · '))),
    gifts.length ? h('span', { class: 'gift-pill' + (bought ? ' ok' : '') }, bought ? `🛍️ ${bought}/${gifts.length}` : `💡 ${gifts.length}`) : null);
}

export function editBirthday(ctx, ev, preset = {}) {
  const { h, store, toast, openSheet, closeSheet, me, newId } = ctx;
  const isNew = !ev;
  const readonly = ev?.src === 'import';
  const e = ev ? { ...ev } : null;
  const name0 = e ? bdayName(e) : preset.name || '';
  const [m0, d0] = e ? md(e) : [preset.month ? preset.month - 1 : null, preset.day];
  const name = h('input', { type: 'text', value: name0, placeholder: 'Name', disabled: readonly });
  const day = h('input', { type: 'date', value: d0 ? ymd(new Date(birthYear(e || {}) || preset.year || 2000, m0, d0)) : '', disabled: readonly });
  const knowYear = h('input', { type: 'checkbox', checked: !!(e ? birthYear(e) : preset.year), disabled: readonly });
  const rel = h('input', { type: 'text', value: e?.bday?.rel || '', placeholder: 'z. B. Oma, Kita-Freund, Kollegin', disabled: readonly });
  let gifts = [...(e?.gifts || [])];

  const giftBox = h('div', {});
  const saveGifts = () => { if (!isNew) store.putEvent({ id: e.id, gifts }); };
  const drawGifts = () => {
    giftBox.replaceChildren(...gifts.map(g => giftRow(ctx, g, {
      onStatus: (st) => { gifts = gifts.map(x => x.id === g.id ? { ...x, status: st, at: Date.now() } : x); saveGifts(); drawGifts(); },
      onDelete: () => { gifts = gifts.filter(x => x.id !== g.id); saveGifts(); drawGifts(); },
      onEdit: () => editGift(ctx, g, (ng) => { gifts = gifts.map(x => x.id === g.id ? ng : x); saveGifts(); drawGifts(); }, () => openSheet(sheet)),
    })));
    if (!gifts.length) giftBox.append(h('p', { class: 'small muted' }, 'Noch keine Ideen. Schreib sie auf, sobald sie euch einfallen.'));
  };
  drawGifts();
  const giftInp = h('input', { type: 'text', placeholder: 'Neue Idee, z. B. „Lego Feuerwehr 25 €“', enterkeyhint: 'done' });
  const addGift = () => {
    const raw = giftInp.value.trim(); if (!raw) return;
    gifts = [...gifts, parseGift(raw, { id: newId(), by: me(), occasion: 'geburtstag' })];
    giftInp.value = ''; saveGifts(); drawGifts();
  };
  giftInp.addEventListener('keydown', (ev2) => { if (ev2.key === 'Enter') addGift(); });

  const save = async () => {
    const n = name.value.trim(); if (!n) { toast('Bitte einen Namen eingeben'); name.focus(); return; }
    if (!day.value) { toast('Bitte das Datum wählen'); return; }
    const pd = parseYmd(day.value);
    const year = knowYear.checked ? pd.getFullYear() : null;
    // Ohne Geburtsjahr beginnt die Serie im aktuellen Jahr
    const start = ymd(new Date(year || new Date().getFullYear(), pd.getMonth(), pd.getDate()));
    const person = e?.bday?.person || preset.person || PEOPLE.find(p => p.name.toLowerCase() === n.toLowerCase())?.id || '';
    const data = { id: e?.id || newId(), kind: 'birthday', title: `Geburtstag ${n}`, who: [], start, end: start, repeat: 'YEARLY', until: '',
      bday: { name: n, year, rel: rel.value.trim(), person }, gifts, src: e?.src || 'app', updatedAt: Date.now() };
    if (isNew) Object.assign(data, { location: '', notes: '', exdates: [], by: me(), createdAt: Date.now() });
    await store.putEvent(data);
    toast(isNew ? 'Geburtstag gespeichert, steht auch im Kalender' : 'Gespeichert'); closeSheet();
  };
  const del = async () => {
    if (!confirm(`Geburtstag von ${name0} löschen? Die Geschenkideen werden mitgelöscht.`)) return;
    await store.deleteEvent(e); toast('Gelöscht'); closeSheet();
  };
  const nb = e ? nextBirthday(e) : null;
  const sheet = h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, isNew ? 'Neuer Geburtstag' : `🎂 ${name0}`), h('button', { class: 'icon-btn', onclick: closeSheet }, '✕')),
    nb ? h('p', { class: 'small note' }, `${inDays(nb.days)[0].toUpperCase() + inDays(nb.days).slice(1)}, am ${shortDate(nb.date)}${nb.age ? ` · wird ${nb.age}` : ''}`) : null,
    readonly ? h('p', { class: 'small note' }, `📥 Aus dem Google-Kalender „${e.srcLabel || 'Google'}“. Ändern bitte dort; Geschenkideen gehen hier nicht.`) : null,
    name, h('label', {}, 'Geburtstag', day),
    h('label', { class: 'switch' }, knowYear, ' Geburtsjahr bekannt (für das Alter)'),
    h('label', {}, 'Wer ist das? (optional)', rel),
    !readonly ? h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: save }, 'Speichern')) : null,
    !readonly ? h('h3', {}, '🎁 Geschenkideen') : null,
    !readonly ? giftBox : null,
    !readonly ? h('div', { class: 'row' }, giftInp, h('button', { class: 'btn sm primary', onclick: addGift }, '＋')) : null,
    isNew && !readonly ? h('p', { class: 'small muted' }, 'Ideen werden mit „Speichern“ übernommen.') : null,
    !isNew && !readonly ? h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: del }, 'Geburtstag löschen')) : null);
  openSheet(sheet); // Knoten bleibt erhalten, damit „Zurück“ aus einer Geschenkidee hierher zurückführt
  if (isNew && !name0) setTimeout(() => name.focus(), 250);
}

// "Lego Feuerwehr 25 €" / "Kopfhörer 79,99 https://…" → { text, price, link }
export function parseGift(raw, base = {}) {
  let s = ` ${raw} `; let price = null; let link = '';
  s = s.replace(/\s(https?:\/\/\S+)/i, (_, u) => { link = u; return ' '; });
  s = s.replace(/\s(?:ca\.?\s*)?(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:€|eur|euro)(?=\s)/i, (_, p) => { price = Number(p.replace(',', '.')); return ' '; });
  if (price == null) s = s.replace(/\s€\s*(\d{1,5}(?:[.,]\d{1,2})?)(?=\s)/i, (_, p) => { price = Number(p.replace(',', '.')); return ' '; });
  return { status: 'idee', at: Date.now(), ...base, text: s.replace(/\s+/g, ' ').trim() || raw, price, link };
}

function giftRow(ctx, g, { onStatus, onDelete, onEdit }) {
  const { h } = ctx;
  const order = Object.keys(STATUS);
  const next = order[(order.indexOf(g.status) + 1) % order.length];
  return h('div', { class: 'gift' + (g.status === 'verschenkt' ? ' given' : '') },
    h('button', { class: 'gift-status', title: `${STATUS[g.status]?.name} – tippen für „${STATUS[next].name}“`, onclick: () => onStatus(next) }, STATUS[g.status]?.icon || '💡'),
    h('button', { class: 'gift-main', onclick: onEdit },
      h('span', { class: 'gift-text' }, g.text),
      h('span', { class: 'ev-sub' }, [STATUS[g.status]?.name, g.occasion && g.occasion !== 'geburtstag' ? OCCASIONS[g.occasion] : null,
        g.price != null ? g.price.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }) : null, g.by ? `von ${g.by}` : null].filter(Boolean).join(' · '))),
    g.link ? h('a', { class: 'icon-btn sm', href: g.link, target: '_blank', rel: 'noopener', 'aria-label': 'Link öffnen' }, '🔗') : null,
    h('button', { class: 'icon-btn sm', 'aria-label': 'Löschen', onclick: () => { if (confirm(`„${g.text}“ löschen?`)) onDelete(); } }, '🗑️'));
}

function editGift(ctx, g, onSave, back = () => ctx.closeSheet()) {
  const { h, openSheet } = ctx;
  const text = h('input', { type: 'text', value: g.text });
  const price = h('input', { type: 'number', inputmode: 'decimal', step: '0.01', value: g.price ?? '', placeholder: 'Preis (optional)' });
  const link = h('input', { type: 'url', value: g.link || '', placeholder: 'Link zum Shop (optional)' });
  const occ = h('select', {}, ...Object.entries(OCCASIONS).map(([k, v]) => h('option', { value: k, selected: (g.occasion || 'geburtstag') === k }, v)));
  const st = h('select', {}, ...Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: g.status === k }, `${v.icon} ${v.name}`)));
  const note = h('input', { type: 'text', value: g.note || '', placeholder: 'Notiz, z. B. Größe 110 oder „hat Marian schon bestellt“' });
  openSheet(h('div', { class: 'ev-edit' },
    h('div', { class: 'row space' }, h('h2', {}, 'Geschenkidee'), h('button', { class: 'icon-btn', onclick: back }, '‹ Zurück')),
    h('label', {}, 'Idee', text), h('label', {}, 'Anlass', occ), h('label', {}, 'Status', st), price, link, note,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => {
      const p = price.value === '' ? null : Number(String(price.value).replace(',', '.'));
      onSave({ ...g, text: text.value.trim() || g.text, price: Number.isFinite(p) ? p : null, link: link.value.trim(), occasion: occ.value, status: st.value, note: note.value.trim(), at: Date.now() });
      back();
    } }, 'Übernehmen'))));
}

// ----- Geschenke (alle Ideen über alle Personen) -----
function renderGifts(ctx, root) {
  const { h, S, store } = ctx;
  const list = birthdays(S).filter(b => b.ev.src !== 'import');
  // Weihnachts-Countdown in der Adventszeit
  const t = today(); const xmas = `${t.slice(0, 4)}-12-24`; const dx = daysBetween(t, xmas);
  const xOpen = list.reduce((a, b) => a + (b.ev.gifts || []).filter(g => g.occasion === 'weihnachten' && g.status === 'idee').length, 0);
  if (dx >= 0 && dx <= 40) root.append(h('div', { class: 'card note' }, `🎄 ${dx === 0 ? 'Heute ist Heiligabend!' : `Noch ${dx} Tage bis Heiligabend`}${xOpen ? ` · ${xOpen} Weihnachtsidee${xOpen > 1 ? 'n' : ''} noch nicht gekauft` : ''}`));

  const F = { offen: ['idee'], gekauft: ['gekauft'], verschenkt: ['verschenkt'], alle: ['idee', 'gekauft', 'verschenkt'] };
  root.append(h('div', { class: 'chips scroll' }, ...[['offen', '💡 Ideen'], ['gekauft', '🛍️ Gekauft'], ['verschenkt', '🎁 Verschenkt'], ['alle', 'Alle']].map(([k, l]) =>
    h('button', { class: 'chip' + (giftFilter === k ? ' on' : ''), onclick: () => { giftFilter = k; ctx.render(); } }, l))));

  let any = false;
  for (const b of list) {
    const gifts = (b.ev.gifts || []).filter(g => F[giftFilter].includes(g.status));
    if (!gifts.length) continue; any = true;
    const put = (ng) => store.putEvent({ id: b.ev.id, gifts: ng });
    const all = b.ev.gifts || [];
    const sum = gifts.reduce((a, g) => a + (g.price || 0), 0);
    root.append(h('div', { class: 'card gift-card' },
      h('button', { class: 'gift-head', onclick: () => editBirthday(ctx, b.ev) },
        h('strong', {}, b.name), h('span', { class: 'small muted' }, ` 🎂 ${shortDate(b.date)} · ${inDays(b.days)}${b.age ? ` · wird ${b.age}` : ''}`)),
      ...gifts.map(g => giftRow(ctx, g, {
        onStatus: (st) => put(all.map(x => x.id === g.id ? { ...x, status: st, at: Date.now() } : x)),
        onDelete: () => put(all.filter(x => x.id !== g.id)),
        onEdit: () => editGift(ctx, g, (ng) => put(all.map(x => x.id === g.id ? ng : x))),
      })),
      sum ? h('div', { class: 'small muted right' }, 'Summe ', sum.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })) : null));
  }
  if (!any) root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '🎁'),
    h('div', {}, giftFilter === 'offen' ? 'Keine offenen Geschenkideen.' : 'Hier ist gerade nichts.'),
    h('div', { class: 'muted small' }, list.length ? 'Ideen legt ihr beim jeweiligen Geburtstag an.' : 'Legt zuerst unter 🎂 Geburtstage die Personen an.')));
  root.append(h('div', { class: 'spacer' }));
}

