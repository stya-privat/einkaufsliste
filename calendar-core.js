// Familienkalender: Personen, Datums-Helfer, Wiederholungen, Schnelleingabe.
// Wird von der App (calendar.js) und vom Google-Sync (scripts/calendar-sync) gemeinsam benutzt.

export const PEOPLE = [
  { id: 'nadja', name: 'Nadja', color: '#d6336c', gcolor: '4' },     // Google: Flamingo
  { id: 'marian', name: 'Marian', color: '#1c7ed6', gcolor: '9' },   // Google: Blaubeere
  { id: 'valentin', name: 'Valentin', color: '#f08c00', gcolor: '6' }, // Google: Mandarine
];
export const FAMILY_COLOR = '#7048e8';
export const FAMILY_GCOLOR = '3'; // Google: Weintraube
export const personById = (id) => PEOPLE.find(p => p.id === id);
export const namesOf = (who = []) => who.map(id => personById(id)?.name).filter(Boolean);
export const isFamily = (who = []) => !who.length || who.length === PEOPLE.length;

export const REPEAT = {
  '': 'Nie',
  WEEKLY: 'Jede Woche',
  BIWEEKLY: 'Alle 2 Wochen',
  MONTHLY: 'Jeden Monat',
  YEARLY: 'Jedes Jahr',
};

// ---------- Datum (lokale Strings "YYYY-MM-DD" bzw. "YYYY-MM-DDTHH:mm") ----------
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseYmd = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dateOf = (s) => (s || '').slice(0, 10);
export const timeOf = (s) => (s || '').length > 10 ? s.slice(11, 16) : '';
export const daysBetween = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
export const today = () => ymd(new Date());

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export const WD_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export function dayLabel(s, ref = today()) {
  const diff = daysBetween(ref, s);
  const d = parseYmd(s);
  const base = `${WD[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}${d.getFullYear() !== parseYmd(ref).getFullYear() ? ' ' + d.getFullYear() : ''}`;
  if (diff === 0) return `Heute · ${base}`;
  if (diff === 1) return `Morgen · ${base}`;
  if (diff === -1) return `Gestern · ${base}`;
  return base;
}

// ---------- Wiederholungen ----------
// Liefert alle Vorkommen eines Termins, die den Zeitraum [from, to] (Datumsstrings, inklusive) berühren.
// Jedes Vorkommen: { ev, start, end, date (Starttag), key }
export function occurrences(ev, from, to) {
  const out = [];
  const s0 = dateOf(ev.start); const e0 = dateOf(ev.end || ev.start);
  const span = Math.max(0, daysBetween(s0, e0));
  const push = (sd) => {
    const ed = addDays(sd, span);
    if (ed < from || sd > to) return;
    if (ev.exdates?.includes(sd)) return;
    const t1 = timeOf(ev.start); const t2 = timeOf(ev.end);
    out.push({ ev, date: sd, endDate: ed, start: t1 ? `${sd}T${t1}` : sd, end: t2 ? `${ed}T${t2}` : ed, key: `${ev.id}@${sd}` });
  };
  if (!ev.repeat) { push(s0); return out; }
  const until = ev.until && ev.until < to ? ev.until : to;
  const base = parseYmd(s0);
  for (let i = 0; i < 2000; i++) {
    let d;
    if (ev.repeat === 'WEEKLY') d = addDays(s0, 7 * i);
    else if (ev.repeat === 'BIWEEKLY') d = addDays(s0, 14 * i);
    else if (ev.repeat === 'MONTHLY') {
      const x = new Date(base.getFullYear(), base.getMonth() + i, base.getDate());
      if (x.getDate() !== base.getDate()) continue; // z. B. 31. in kurzen Monaten auslassen (wie Google)
      d = ymd(x);
    } else if (ev.repeat === 'YEARLY') {
      const x = new Date(base.getFullYear() + i, base.getMonth(), base.getDate());
      if (x.getDate() !== base.getDate()) continue;
      d = ymd(x);
    } else break;
    if (d > until) break;
    if (addDays(d, span) >= from) push(d);
  }
  return out;
}

export function expand(events, from, to) {
  const all = [];
  for (const ev of events) if (!ev.deleted) all.push(...occurrences(ev, from, to));
  return all.sort((a, b) => a.date.localeCompare(b.date) || (timeOf(a.start) || '00:00').localeCompare(timeOf(b.start) || '00:00') || (a.ev.title || '').localeCompare(b.ev.title || '', 'de'));
}

// ---------- Schnelleingabe ----------
// "Kinderarzt Valentin morgen 10:30" → { title, who, date, time, endTime }
const WD_MAP = { so: 0, sonntag: 0, mo: 1, montag: 1, di: 2, dienstag: 2, mi: 3, mittwoch: 3, do: 4, donnerstag: 4, fr: 5, freitag: 5, sa: 6, samstag: 6 };
const MONTH_MAP = { jan: 1, januar: 1, feb: 2, februar: 2, mär: 3, maer: 3, märz: 3, maerz: 3, apr: 4, april: 4, mai: 5, jun: 6, juni: 6, jul: 7, juli: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, nov: 11, november: 11, dez: 12, dezember: 12 };
export function quickParse(input, ref = new Date()) {
  let s = ' ' + input.trim() + ' ';
  const who = [];
  let date = null; let time = null; let endTime = null;
  const take = (re, fn) => { s = s.replace(re, (...m) => { fn(...m); return ' '; }); };
  for (const p of PEOPLE) take(new RegExp(`[\\s,]#?(${p.name}|${p.id})(?=[\\s,.!?:])`, 'i'), () => { if (!who.includes(p.id)) who.push(p.id); });
  take(/\s#?(alle|familie)(?=\s)/i, () => { for (const p of PEOPLE) if (!who.includes(p.id)) who.push(p.id); });
  const r = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  take(/\s(heute)(?=\s)/i, () => { date = ymd(r); });
  take(/\s(übermorgen|uebermorgen)(?=\s)/i, () => { date = addDays(ymd(r), 2); });
  take(/\s(morgen)(?=\s)/i, () => { date = addDays(ymd(r), 1); });
  take(/\s(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/i, (_, d, m, y) => {
    let yy = y ? Number(y.length === 2 ? '20' + y : y) : r.getFullYear();
    let x = new Date(yy, Number(m) - 1, Number(d));
    if (!y && x < r) x = new Date(yy + 1, Number(m) - 1, Number(d));
    date = ymd(x);
  });
  take(/\s(?:am\s+)?(\d{1,2})\.\s*([a-zäöü]{3,9})\.?(?:\s+(\d{4}))?(?=\s)/i, (all, d, mon, y) => {
    const m = MONTH_MAP[mon.toLowerCase()]; if (!m) { s = s.replace(' ', all); return; }
    let x = new Date(y ? Number(y) : r.getFullYear(), m - 1, Number(d));
    if (!y && x < r) x.setFullYear(x.getFullYear() + 1);
    date = ymd(x);
  });
  take(/\s(?:(nächsten?|naechsten?|kommenden?)\s+)?(?:am\s+)?(sonntag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|so|mo|di|mi|do|fr|sa)\.?(?=\s)/i, (_, next, w) => {
    const target = WD_MAP[w.toLowerCase()];
    let diff = (target - r.getDay() + 7) % 7; if (diff === 0 || next) diff = diff === 0 ? 7 : diff;
    date = addDays(ymd(r), diff);
  });
  const tm = (hh, mm) => `${String(Number(hh)).padStart(2, '0')}:${(mm || '00').padStart(2, '0')}`;
  take(/\s(?:von\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\s*)?(?:-|–|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?(?=\s)/i, (_, a, b, c, d) => {
    if (Number(a) < 24 && Number(c) < 24) { time = tm(a, b); endTime = tm(c, d); }
  });
  if (!time) take(/\s(?:um\s+)?(\d{1,2})[:.](\d{2})(?:\s*uhr)?(?=\s)/i, (_, a, b) => { if (Number(a) < 24) time = tm(a, b); });
  if (!time) take(/\s(?:um\s+)?(\d{1,2})\s*uhr(?=\s)/i, (_, a) => { if (Number(a) < 24) time = tm(a); });
  let title = s.replace(/\s+/g, ' ').replace(/\s([,.!?])/g, '$1').trim();
  // Übrig gebliebene Bindewörter von entfernten Namen/Zeiten abschneiden ("Schwimmen mit und" → "Schwimmen")
  for (let prev = null; prev !== title;) { prev = title; title = title.replace(/^[\s,–-]+|[\s,–-]+$/g, '').replace(/\s+(und|&|mit|für|fuer|am|um|ab)$/i, '').replace(/^(und|&|am|um)\s+/i, '').trim(); }
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', who, date, time, endTime };
}

// ---------- iCalendar-Export (für "In Kalender übernehmen" ohne Google-Sync) ----------
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m);
const icsDT = (s) => s.length > 10 ? `TZID=Europe/Berlin:${s.replace(/[-:]/g, '')}00` : `VALUE=DATE:${s.replace(/-/g, '')}`;
export function toICS(ev) {
  const allDay = !timeOf(ev.start);
  const end = allDay ? addDays(dateOf(ev.end || ev.start), 1) : (ev.end || ev.start);
  const rr = { WEEKLY: 'FREQ=WEEKLY', BIWEEKLY: 'FREQ=WEEKLY;INTERVAL=2', MONTHLY: 'FREQ=MONTHLY', YEARLY: 'FREQ=YEARLY' }[ev.repeat];
  const names = namesOf(ev.who);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Familienkalender//DE', 'BEGIN:VEVENT',
    `UID:${ev.id}@familienkalender`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')}`,
    `DTSTART;${icsDT(ev.start)}`, `DTEND;${icsDT(end)}`,
    `SUMMARY:${icsEsc(ev.title + (names.length && !isFamily(ev.who) ? ` (${names.join(', ')})` : ''))}`,
    ev.location ? `LOCATION:${icsEsc(ev.location)}` : null,
    ev.notes ? `DESCRIPTION:${icsEsc(ev.notes)}` : null,
    rr ? `RRULE:${rr}${ev.until ? ';UNTIL=' + ev.until.replace(/-/g, '') : ''}` : null,
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return lines.join('\r\n');
}
