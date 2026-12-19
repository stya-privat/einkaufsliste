// Verträge & Fristen: reine Datums- und Kostenlogik (ohne DOM, mit Node testbar).
// Datumswerte sind immer 'YYYY-MM-DD'-Strings.

export const CATEGORIES = [
  { id: 'versicherung', icon: '🛡️', name: 'Versicherungen' },
  { id: 'energie', icon: '⚡', name: 'Strom & Gas' },
  { id: 'telekom', icon: '📱', name: 'Handy & Internet' },
  { id: 'abo', icon: '📺', name: 'Streaming & Abos' },
  { id: 'mobil', icon: '🚗', name: 'Auto & Mobilität' },
  { id: 'wohnen', icon: '🏠', name: 'Wohnen' },
  { id: 'verein', icon: '🏋️', name: 'Mitgliedschaften' },
  { id: 'finanzen', icon: '🏦', name: 'Bank & Kredite' },
  { id: 'kind', icon: '🧒', name: 'Kinder' },
  { id: 'sonst', icon: '📄', name: 'Sonstiges' },
];
export const catOf = (id) => CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

export const INTERVALS = { 1: 'monatlich', 3: 'vierteljährlich', 6: 'halbjährlich', 12: 'jährlich' };
export const ACCOUNTS = ['Girokonto', 'PayPal', 'Amex', 'Miles & More', 'Andere'];
export const PEOPLE = ['Familie', 'Nadja', 'Marian', 'Valentin'];
export const RENEWALS = [
  { v: 12, name: 'verlängert sich um 12 Monate' },
  { v: 1, name: 'verlängert sich um 1 Monat' },
  { v: 0, name: 'danach jederzeit kündbar (unbefristet)' },
  { v: 24, name: 'verlängert sich um 24 Monate' },
  { v: 6, name: 'verlängert sich um 6 Monate' },
  { v: 3, name: 'verlängert sich um 3 Monate' },
  { v: -1, name: 'endet automatisch (keine Verlängerung)' },
];
export const REPEATS = [
  { v: 0, name: 'einmalig' }, { v: 1, name: 'jeden Monat' }, { v: 3, name: 'alle 3 Monate' }, { v: 6, name: 'alle 6 Monate' },
  { v: 12, name: 'jedes Jahr' }, { v: 24, name: 'alle 2 Jahre' }, { v: 60, name: 'alle 5 Jahre' }, { v: 120, name: 'alle 10 Jahre' },
];

// ---------- Datum ----------
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
const fmt = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function today(now = new Date()) { return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate()); }
export function addDays(s, n) {
  const { y, m, d } = parse(s); const t = new Date(Date.UTC(y, m - 1, d + n));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
// Monate addieren, Monatsende wird abgeschnitten (31.01. + 1 Monat = 28./29.02.)
export function addMonths(s, n) {
  const { y, m, d } = parse(s); const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12), nm = idx % 12 + 1;
  return fmt(ny, nm, Math.min(d, dim(ny, nm)));
}
export function daysBetween(a, b) {
  const pa = parse(a), pb = parse(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
export function deDate(s, long = false) {
  if (!isDate(s)) return '';
  const { y, m, d } = parse(s);
  return long ? new Date(y, m - 1, d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
    : `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
}
export function relDays(n) {
  if (n === 0) return 'heute'; if (n === 1) return 'morgen'; if (n === -1) return 'gestern';
  if (n < 0) return `vor ${-n} Tagen`;
  if (n < 60) return `in ${n} Tagen`;
  const mo = Math.round(n / 30.4); return mo < 24 ? `in ${mo} Monaten` : `in ${Math.round(n / 365)} Jahren`;
}

// ---------- Laufzeit & Kündigung ----------
// Ende einer Laufzeit von `months` Monaten ab `start` (Beginn 01.03. + 12 Monate → Ende 28./29.02.)
export const termEnd = (start, months) => addDays(addMonths(start, months), -1);
// Nächste Laufzeit nach einem Ende
const nextEnd = (end, months) => addDays(addMonths(addDays(end, 1), months), -1);

// Letzter Tag, an dem die Kündigung beim Anbieter eingehen muss, um zum `end` zu wirken.
export function noticeDeadline(end, n = 0, unit = 'm') {
  const after = addDays(end, 1);
  if (!n) return end;
  if (unit === 'm') return addDays(addMonths(after, -n), -1);
  if (unit === 'w') return addDays(after, -7 * n - 1);
  return addDays(after, -n - 1);
}
export function noticeText(n, unit) {
  if (!n) return 'ohne Frist';
  const u = unit === 'm' ? (n === 1 ? 'Monat' : 'Monate') : unit === 'w' ? (n === 1 ? 'Woche' : 'Wochen') : (n === 1 ? 'Tag' : 'Tage');
  return `${n} ${u}`;
}
// Frühestes Vertragsende, wenn jederzeit mit Frist gekündigt werden kann
function anytimeEnd(t, n, unit) {
  if (!n) return t;
  if (unit === 'm') return addMonths(t, n);
  return addDays(t, unit === 'w' ? 7 * n : n);
}

// Erste bekannte Laufzeit-Ende des Vertrags
export function firstEnd(c) {
  if (isDate(c.endDate)) return c.endDate;
  if (isDate(c.start) && c.minTerm > 0) return termEnd(c.start, c.minTerm);
  return null;
}

/**
 * Nächste Kündigungsmöglichkeit.
 * Ergebnis: { type: 'kuendigung', deadline, end } | { type: 'jederzeit', end } | { type: 'ende', end } | { type: 'offen' }
 *  - kuendigung: bis `deadline` kündigen, dann endet der Vertrag am `end`
 *  - jederzeit: kann jederzeit gekündigt werden, frühestes Ende `end`
 *  - ende: Vertrag endet am `end` (gekündigt oder läuft automatisch aus)
 */
export function nextCancel(c, t = today()) {
  if (c.status === 'gekuendigt') return { type: 'ende', end: c.cancelledTo || null };
  const n = Number(c.noticeN) || 0, unit = c.noticeUnit || 'm';
  const R = c.renewal == null ? 12 : Number(c.renewal);
  let end = firstEnd(c);
  if (!end) return R === 0 ? { type: 'jederzeit', end: anytimeEnd(t, n, unit) } : { type: 'offen' };
  if (R === -1) return { type: 'ende', end };
  for (let i = 0; i < 600; i++) {
    const dl = noticeDeadline(end, n, unit);
    const acked = c.ackEnd && c.ackEnd >= end;
    if (dl >= t && !acked) return { type: 'kuendigung', deadline: dl, end };
    if (R === 0) {
      // nach der Mindestlaufzeit jederzeit mit Frist kündbar
      const e = anytimeEnd(t, n, unit);
      return { type: 'jederzeit', end: e > end ? e : end };
    }
    end = nextEnd(end, R);
  }
  return { type: 'offen' };
}

// ---------- Fristen (TÜV, Ausweis, Steuer …) ----------
export function nextDue(f) { return f.done ? null : f.date || null; }
export function advanceFrist(f) {
  const rep = Number(f.repeat) || 0;
  if (!rep) return { done: true, doneAt: today() };
  let d = addMonths(f.date, rep);
  return { date: d, lastDone: today() };
}

// ---------- Kosten ----------
export function monthly(c) {
  const a = Number(c.amount) || 0, iv = Number(c.interval) || 1;
  return a / iv;
}
export const isActive = (c, t = today()) => c.kind === 'vertrag' && !(c.status === 'gekuendigt' && c.cancelledTo && c.cancelledTo < t);

export function costSummary(list, t = today()) {
  const active = list.filter(c => isActive(c, t));
  const byCat = {}, byAcc = {}, byWho = {};
  let total = 0;
  for (const c of active) {
    const m = monthly(c); total += m;
    byCat[c.category || 'sonst'] = (byCat[c.category || 'sonst'] || 0) + m;
    const acc = c.account || 'ohne Konto'; byAcc[acc] = (byAcc[acc] || 0) + m;
    const who = c.who || 'Familie'; byWho[who] = (byWho[who] || 0) + m;
  }
  return { count: active.length, monthly: total, yearly: total * 12, byCat, byAcc, byWho };
}

// ---------- Termine für Übersicht und Kalender ----------
// Liefert alle anstehenden Termine (Kündigungsfristen, Vertragsenden, Fristen), sortiert.
export function agenda(list, t = today()) {
  const out = [];
  for (const c of list) {
    const lead = c.lead == null ? (c.kind === 'frist' ? 30 : 30) : Number(c.lead);
    if (c.kind === 'vertrag') {
      const nc = nextCancel(c, t);
      if (nc.type === 'kuendigung') out.push({ c, kind: 'kuendigung', date: nc.deadline, end: nc.end, lead });
      else if (nc.type === 'ende' && nc.end && nc.end >= t) out.push({ c, kind: 'ende', date: nc.end, lead: 14 });
    } else if (c.kind === 'frist') {
      const d = nextDue(c);
      if (d) out.push({ c, kind: 'frist', date: d, lead });
    }
  }
  for (const a of out) {
    a.days = daysBetween(t, a.date);
    a.level = a.days < 0 ? 'over' : a.days <= Math.min(7, a.lead) ? 'urgent' : a.days <= a.lead ? 'due' : 'later';
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Kalender-Export (.ics) ----------
const icsEsc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsDate = (s) => s.replace(/-/g, '');
export function buildIcs(items, stamp = new Date()) {
  const ts = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Familien-App//Vertraege//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const a of items) {
    const title = a.kind === 'kuendigung' ? `Kündigungsfrist: ${a.c.name}` : a.kind === 'ende' ? `Vertrag endet: ${a.c.name}` : a.c.name;
    const desc = a.kind === 'kuendigung'
      ? `Letzter Tag, damit die Kündigung zum ${deDate(a.end)} wirkt.${a.c.provider ? ' Anbieter: ' + a.c.provider + '.' : ''}${a.c.contractNo ? ' Vertragsnr.: ' + a.c.contractNo + '.' : ''}`
      : (a.c.note || '');
    lines.push('BEGIN:VEVENT', `UID:${a.c.id}-${a.kind}@familien-app`, `DTSTAMP:${ts}`,
      `DTSTART;VALUE=DATE:${icsDate(a.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(a.date, 1))}`,
      `SUMMARY:${icsEsc(title)}`, `DESCRIPTION:${icsEsc(desc)}`, 'TRANSP:TRANSPARENT');
    if (a.kind === 'frist' && Number(a.c.repeat) > 0) lines.push(`RRULE:FREQ=MONTHLY;INTERVAL=${Number(a.c.repeat)}`);
    const leads = [...new Set([Number(a.lead) || 0, 1])].filter(x => x > 0);
    for (const l of leads) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(title)}`, `TRIGGER:-P${l}DT-9H`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// ---------- Kündigungsschreiben ----------
export function cancelLetter(c, nc, names = '') {
  const when = nc.type === 'kuendigung' ? `zum nächstmöglichen Zeitpunkt, nach meiner Berechnung zum ${deDate(nc.end)}` : 'zum nächstmöglichen Zeitpunkt';
  return [
    `Kündigung ${c.name}${c.contractNo ? ' – Vertragsnummer ' + c.contractNo : ''}${c.customerNo ? ', Kundennummer ' + c.customerNo : ''}`,
    '',
    'Sehr geehrte Damen und Herren,',
    '',
    `hiermit kündige ich den oben genannten Vertrag fristgerecht ${when}.`,
    'Bitte bestätigen Sie mir die Kündigung und das Vertragsende schriftlich.',
    'Einer weiteren Nutzung meiner Daten zu Werbezwecken widerspreche ich.',
    '',
    'Mit freundlichen Grüßen',
    names,
  ].join('\n');
}
