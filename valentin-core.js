// Valentin-Bereich: Vorsorge-Fahrplan (U-Untersuchungen, Impfungen) und Datums-Helfer.
// Reine Logik ohne DOM, damit sie sich leicht testen lässt (scripts/valentin-test.mjs).
import { ymd, parseYmd, addDays, today, daysBetween } from './calendar-core.js';

export const KID = { id: 'valentin', name: 'Valentin', color: '#f08c00' };

// Alter → Datum. a = { d, w, m } (Tage, Wochen, Monate ab Geburt)
export function atAge(birth, a = {}) {
  const b = parseYmd(birth);
  let d = new Date(b.getFullYear(), b.getMonth() + (a.m || 0), 1);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(b.getDate(), last)); // 31. → Monatsende
  return addDays(ymd(d), (a.d || 0) + 7 * (a.w || 0));
}

// ---------- U-Untersuchungen (Gelbes Kinder-Untersuchungsheft, Kinder-Richtlinie des G-BA) ----------
// from/to: empfohlener Zeitraum, tol: spätestens (Toleranzgrenze). "x. Lebensmonat" = ab vollendetem (x-1). Monat.
export const U_EXAMS = [
  { code: 'U1', label: 'direkt nach der Geburt', from: {}, to: {}, tol: {} },
  { code: 'U2', label: '3.–10. Lebenstag', from: { d: 2 }, to: { d: 9 }, tol: { d: 13 } },
  { code: 'U3', label: '4.–5. Lebenswoche', from: { w: 3 }, to: { w: 5 }, tol: { w: 8 } },
  { code: 'U4', label: '3.–4. Lebensmonat', from: { m: 2 }, to: { m: 4 }, tol: { m: 4, d: 15 } },
  { code: 'U5', label: '6.–7. Lebensmonat', from: { m: 5 }, to: { m: 7 }, tol: { m: 8 } },
  { code: 'U6', label: '10.–12. Lebensmonat', from: { m: 9 }, to: { m: 12 }, tol: { m: 14 } },
  { code: 'U7', label: '21.–24. Lebensmonat', from: { m: 20 }, to: { m: 24 }, tol: { m: 27 } },
  { code: 'U7a', label: '34.–36. Lebensmonat', from: { m: 33 }, to: { m: 36 }, tol: { m: 38 } },
  { code: 'U8', label: '46.–48. Lebensmonat', from: { m: 45 }, to: { m: 48 }, tol: { m: 50 } },
  { code: 'U9', label: '60.–64. Lebensmonat', from: { m: 59 }, to: { m: 64 }, tol: { m: 66 } },
  { code: 'U10', label: '7–8 Jahre', from: { m: 84 }, to: { m: 108 }, tol: { m: 108 }, extra: true },
  { code: 'U11', label: '9–10 Jahre', from: { m: 108 }, to: { m: 132 }, tol: { m: 132 }, extra: true },
  { code: 'J1', label: '12–14 Jahre', from: { m: 144 }, to: { m: 168 }, tol: { m: 180 } },
  { code: 'J2', label: '16–17 Jahre', from: { m: 192 }, to: { m: 216 }, tol: { m: 216 }, extra: true },
];
export const EXTRA_NOTE = 'Keine Kassen-Pflichtleistung, viele Krankenkassen zahlen sie trotzdem.';

// ---------- Impfungen nach STIKO-Impfkalender 2026 ----------
// Seit 2026 entfällt die MenC-Impfung im Kleinkindalter; MenACWY ist Standard für 12- bis 14-Jährige.
export const VACCINES = [
  { id: 'rsv', name: 'RSV-Prophylaxe', against: 'RSV (Nirsevimab, einmalig vor/in der 1. RSV-Saison Okt.–März)',
    doses: [{ n: 1, from: {}, to: { m: 12 } }] },
  { id: 'rota', name: 'Rotaviren', against: 'Rotavirus (Schluckimpfung)',
    doses: [{ n: 1, from: { w: 6 }, to: { w: 12 } }, { n: 2, from: { m: 2 }, to: { w: 24 } }, { n: 3, from: { m: 3 }, to: { w: 32 }, optional: 'nur bei 3-Dosen-Impfstoff' }] },
  { id: 'sechsfach', name: '6-fach-Impfung', against: 'Tetanus, Diphtherie, Keuchhusten, Hib, Kinderlähmung, Hepatitis B',
    doses: [{ n: 1, from: { m: 2 } }, { n: 2, from: { m: 4 } }, { n: 3, from: { m: 11 } }] },
  { id: 'pneumo', name: 'Pneumokokken', against: 'Pneumokokken',
    doses: [{ n: 1, from: { m: 2 } }, { n: 2, from: { m: 4 } }, { n: 3, from: { m: 11 } }] },
  { id: 'menb', name: 'Meningokokken B', against: 'Meningokokken Typ B',
    doses: [{ n: 1, from: { m: 2 } }, { n: 2, from: { m: 4 } }, { n: 3, from: { m: 12 } }] },
  { id: 'mmrv', name: 'MMR + Windpocken', against: 'Masern, Mumps, Röteln, Windpocken',
    doses: [{ n: 1, from: { m: 11 } }, { n: 2, from: { m: 15 } }] },
  { id: 'tdap', name: 'Auffrischung Tdap', against: 'Tetanus, Diphtherie, Keuchhusten',
    doses: [{ n: 1, from: { m: 60 }, to: { m: 84 } }] },
  { id: 'hpv', name: 'HPV', against: 'Humane Papillomviren (2 Dosen, mind. 5 Monate Abstand)',
    doses: [{ n: 1, from: { m: 108 }, to: { m: 180 } }, { n: 2, from: { m: 114 }, to: { m: 180 }, after: 5 }] },
  { id: 'tdapipv', name: 'Auffrischung Tdap-IPV', against: 'Tetanus, Diphtherie, Keuchhusten, Kinderlähmung',
    doses: [{ n: 1, from: { m: 108 }, to: { m: 204 } }] },
  { id: 'menacwy', name: 'Meningokokken ACWY', against: 'Meningokokken A, C, W, Y',
    doses: [{ n: 1, from: { m: 144 }, to: { m: 180 } }] },
];
export const doseKey = (vid, n) => `v-${vid}-${n}`;
export const uKey = (code) => `u-${code}`;

// Status eines Vorsorge-Punkts. rec = gespeicherter Eintrag (falls vorhanden).
// done | soon (≤ 60 Tage) | due (Zeitraum läuft) | late (nach empfohlenem Zeitraum, aber noch möglich) | missed | later
export function statusOf({ from, to, tol }, rec, t = today()) {
  if (rec?.date || rec?.done) return 'done';
  if (rec?.skip) return 'skip';
  if (t < from) return daysBetween(t, from) <= 60 ? 'soon' : 'later';
  if (!to || t <= to) return 'due';
  if (tol && t <= tol) return 'late';
  return 'missed';
}

// Alle Vorsorge-Punkte mit Datum und Status
export function plan(birth, kid = {}, t = today()) {
  if (!birth) return [];
  const out = [];
  for (const u of U_EXAMS) {
    const from = atAge(birth, u.from); const to = atAge(birth, u.to); const tol = atAge(birth, u.tol);
    const rec = kid[uKey(u.code)];
    out.push({ kind: 'u', key: uKey(u.code), title: u.code, sub: u.label, from, to, tol, extra: u.extra, rec, status: statusOf({ from, to, tol }, rec, t) });
  }
  for (const v of VACCINES) {
    for (const d of v.doses) {
      let from = atAge(birth, d.from);
      const prev = kid[doseKey(v.id, d.n - 1)];
      if (d.after && prev?.date) { const x = atAge(prev.date, { m: d.after }); if (x > from) from = x; }
      const to = d.to ? atAge(birth, d.to) : null;
      const rec = kid[doseKey(v.id, d.n)];
      // Spätere Dosen erst fällig, wenn die vorige gegeben wurde (oder ihr Zeitraum vorbei ist)
      let status = statusOf({ from, to, tol: to }, rec, t);
      if (d.optional && status !== 'done') status = rec?.skip ? 'skip' : (status === 'missed' ? 'skip' : status);
      out.push({ kind: 'vacc', key: doseKey(v.id, d.n), vaccine: v, dose: d, title: `${v.name}${v.doses.length > 1 ? ' · ' + d.n + '. Dosis' : ''}`,
        sub: v.against, from, to, optional: d.optional, rec, status });
    }
  }
  return out;
}

// Punkte, deren Zeitraum schon begonnen hat und die noch nicht eingetragen sind (für die Erst-Übernahme)
export const pastOpen = (birth, kid, t = today()) => plan(birth, kid, t).filter(p => !['done', 'skip'].includes(p.status) && p.from <= t && !p.extra);

// Was ist als Nächstes dran? (fällig, überfällig oder in den nächsten 60 Tagen)
export function upcoming(birth, kid, t = today()) {
  const rank = { late: 0, due: 1, soon: 2 };
  return plan(birth, kid, t).filter(p => p.status in rank && !p.extra && !p.optional)
    .sort((a, b) => rank[a.status] - rank[b.status] || a.from.localeCompare(b.from));
}

// "2 Jahre, 3 Monate"
export function ageText(birth, t = today()) {
  if (!birth || birth > t) return '';
  const b = parseYmd(birth); const n = parseYmd(t);
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  if (n.getDate() < b.getDate()) months--;
  const days = daysBetween(birth, t);
  if (months < 1) return days < 14 ? `${days} ${days === 1 ? 'Tag' : 'Tage'}` : `${Math.floor(days / 7)} Wochen`;
  if (months < 12) { const w = Math.floor(daysBetween(atAge(birth, { m: months }), t) / 7); return `${months} ${months === 1 ? 'Monat' : 'Monate'}${w ? `, ${w} ${w === 1 ? 'Woche' : 'Wochen'}` : ''}`; }
  const y = Math.floor(months / 12); const m = months % 12;
  return `${y} ${y === 1 ? 'Jahr' : 'Jahre'}${m ? `, ${m} ${m === 1 ? 'Monat' : 'Monate'}` : ''}`;
}

// Nächster Geburtstag: { date, age, days }
export function nextBirthday(birth, t = today()) {
  if (!birth) return null;
  const b = parseYmd(birth); const n = parseYmd(t);
  let age = n.getFullYear() - b.getFullYear();
  let d = atAge(birth, { m: 12 * age });
  if (d < t) { age++; d = atAge(birth, { m: 12 * age }); }
  return { date: d, age, days: daysBetween(t, d) };
}

// Größen, die man sich merken will (Wert + Datum der letzten Änderung)
export const SIZE_FIELDS = [
  { id: 'kleidung', name: 'Kleidung', icon: '👕', ph: 'z. B. 98/104' },
  { id: 'hose', name: 'Hosen', icon: '👖', ph: 'z. B. 104' },
  { id: 'schuhe', name: 'Schuhe', icon: '👟', ph: 'z. B. 26' },
  { id: 'socken', name: 'Socken', icon: '🧦', ph: 'z. B. 23–26' },
  { id: 'schlafanzug', name: 'Schlafanzug', icon: '🌙', ph: 'z. B. 104' },
  { id: 'jacke', name: 'Jacke', icon: '🧥', ph: 'z. B. 110' },
  { id: 'muetze', name: 'Mütze', icon: '🧢', ph: 'z. B. 51 cm' },
  { id: 'handschuhe', name: 'Handschuhe', icon: '🧤', ph: 'z. B. 3' },
];

export const OCCASIONS = ['Geburtstag', 'Weihnachten', 'Ostern', 'Einfach so'];
export const CONTACT_ROLES = ['Kinderarzt', 'Kita', 'Schule', 'Zahnarzt', 'Babysitter', 'Großeltern'];

// Kommende Anlässe für Geschenkideen
export function nextOccasion(occ, birth, t = today()) {
  const y = parseYmd(t).getFullYear();
  if (occ === 'Geburtstag') return nextBirthday(birth, t)?.date || null;
  if (occ === 'Weihnachten') { const d = `${y}-12-24`; return d >= t ? d : `${y + 1}-12-24`; }
  if (occ === 'Ostern') { const d = easter(y); return d >= t ? d : easter(y + 1); }
  return null;
}
function easter(y) { // Gauß/Anonymous Gregorian
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const mon = Math.floor((hh + l - 7 * m + 114) / 31), day = ((hh + l - 7 * m + 114) % 31) + 1;
  return ymd(new Date(y, mon - 1, day));
}
