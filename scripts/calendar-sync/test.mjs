// Testet die Sync-Logik mit nachgebautem Firestore und Google Kalender: node test.mjs
import assert from 'node:assert/strict';
import { syncOnce, toGoogle, fromGoogle, berlinLocal } from './lib.mjs';

let clock = Date.parse('2026-12-19T12:00:00Z');
function fakeDb() {
  const docs = new Map();
  return { docs,
    async list() { return [...docs.values()].map(d => structuredClone(d)); },
    async set(id, d) { docs.set(id, structuredClone(d)); },
    async patch(id, d) { docs.set(id, { ...(docs.get(id) || {}), ...structuredClone(d) }); },
    async remove(id) { docs.delete(id); } };
}
function fakeGcal() {
  const cals = new Map(); let n = 0;
  const C = (c) => { if (!cals.has(c)) cals.set(c, new Map()); return cals.get(c); };
  const stamp = () => new Date(clock + (n++) * 1000).toISOString();
  return { cals, C, stamp,
    async list(c, { showDeleted }) {
      const out = [];
      for (const ev of C(c).values()) {
        if (ev.status === 'cancelled' && !showDeleted) continue;
        if (ev.recurrence?.length && ev.status !== 'cancelled') {
          // vereinfachte Serien-Erweiterung: 2 Vorkommen
          for (const inst of ev._instances || []) out.push(structuredClone(inst));
          continue;
        }
        out.push(structuredClone(ev));
      }
      return out;
    },
    async get(c, id) { const e = C(c).get(id); if (!e) throw Object.assign(new Error('nf'), { status: 404 }); return structuredClone(e); },
    async insert(c, body) { const id = 'g' + (n++); const e = { ...structuredClone(body), id, status: 'confirmed', updated: stamp() }; C(c).set(id, e); return structuredClone(e); },
    async update(c, id, body) { const e = C(c).get(id); if (!e || e.status === 'cancelled') throw Object.assign(new Error('gone'), { status: 410 }); Object.assign(e, structuredClone(body), { updated: stamp() }); return structuredClone(e); },
    async remove(c, id) { const e = C(c).get(id); if (!e) throw Object.assign(new Error('nf'), { status: 404 }); e.status = 'cancelled'; e.updated = stamp(); },
  };
}
const cfg = { familyCalendarId: 'fam', imports: [{ calendarId: 'nadja@example.com', label: 'Nadja', tag: '#familie', who: ['nadja'] }] };
const db = fakeDb(); const g = fakeGcal();
const run = () => { clock += 600e3; return syncOnce({ db, gcal: g, cfg, now: clock }); };

// Umrechnungen
assert.equal(berlinLocal('2027-07-01T08:00:00Z'), '2027-07-01T10:00');
assert.equal(berlinLocal('2027-01-05T09:30:00+00:00'), '2027-01-05T10:30');
const tg = toGoogle({ id: 'a', title: 'Kinderarzt', who: ['valentin'], start: '2027-01-05T10:30', end: '2027-01-05T11:30', updatedAt: 5 });
assert.equal(tg.summary, 'Kinderarzt (Valentin)'); assert.equal(tg.colorId, '6');
assert.deepEqual(tg.start, { dateTime: '2027-01-05T10:30:00', timeZone: 'Europe/Berlin' });
const ad = toGoogle({ id: 'b', title: 'Urlaub', who: [], start: '2027-08-01', end: '2027-08-14' });
assert.deepEqual(ad.end, { date: '2027-08-15' });
const back = fromGoogle({ ...ad, start: ad.start, end: ad.end });
assert.equal(back.end, '2027-08-14'); assert.equal(back.title, 'Urlaub');
assert.deepEqual(fromGoogle({ summary: 'Schwimmen mit Valentin und Nadja', start: { dateTime: '2027-01-06T14:00:00Z' }, end: { dateTime: '2027-01-06T15:00:00Z' } }).who, ['nadja', 'valentin']);

// 1) In der App angelegt → nach Google
await db.set('e1', { id: 'e1', title: 'Kinderarzt', who: ['valentin'], start: '2027-01-05T10:30', end: '2027-01-05T11:30', repeat: '', src: 'app', updatedAt: clock });
let s = await run();
assert.equal(s.pushed, 1);
const gid = db.docs.get('e1').gcal.id;
assert.equal(g.C('fam').get(gid).summary, 'Kinderarzt (Valentin)');
s = await run(); assert.deepEqual([s.pushed, s.pulled], [0, 0], 'zweiter Lauf ändert nichts');

// 2) In Google geändert → in der App
Object.assign(g.C('fam').get(gid), { summary: 'Kinderarzt U9 (Valentin)', location: 'Praxis', updated: g.stamp() });
s = await run(); assert.equal(s.pulled, 1);
assert.equal(db.docs.get('e1').title, 'Kinderarzt U9'); assert.equal(db.docs.get('e1').location, 'Praxis');
s = await run(); assert.deepEqual([s.pushed, s.pulled], [0, 0], 'kein Ping-Pong');

// 3) In Google angelegt → in der App
const ng = await g.insert('fam', { summary: 'Elternabend Marian', start: { dateTime: '2027-01-14T18:00:00Z' }, end: { dateTime: '2027-01-14T20:00:00Z' } });
s = await run(); assert.equal(s.pulled, 1);
const fromG = [...db.docs.values()].find(d => d.gcal?.id === ng.id);
assert.equal(fromG.start, '2027-01-14T19:00'); assert.deepEqual(fromG.who, ['marian']); assert.equal(fromG.src, 'google');
s = await run(); assert.deepEqual([s.pushed, s.pulled], [0, 0]);

// 4) In der App geändert (Google-Termin) → nach Google
await db.patch(fromG.id, { title: 'Elternabend Klasse 1', updatedAt: clock + 1 });
s = await run(); assert.equal(s.pushed, 1);
assert.equal(g.C('fam').get(ng.id).summary, 'Elternabend Klasse 1 (Marian)');
s = await run(); assert.deepEqual([s.pushed, s.pulled], [0, 0]);

// 5) In der App gelöscht → in Google gelöscht
await db.patch('e1', { deleted: true, updatedAt: clock + 1 });
s = await run(); assert.equal(s.deletedInGoogle, 1);
assert.equal(g.C('fam').get(gid).status, 'cancelled'); assert.ok(!db.docs.has('e1'));

// 6) In Google gelöscht → in der App gelöscht
await g.remove('fam', ng.id);
s = await run(); assert.equal(s.deletedInApp, 1); assert.ok(!db.docs.has(fromG.id));

// 7) Serie aus der App, ein Vorkommen in Google abgesagt → Ausnahme in der App
await db.set('ser', { id: 'ser', title: 'Schwimmen', who: ['valentin'], start: '2027-01-06T15:00', end: '2027-01-06T16:00', repeat: 'WEEKLY', src: 'app', updatedAt: clock });
s = await run(); assert.equal(s.pushed, 1);
const sid = db.docs.get('ser').gcal.id;
assert.deepEqual(g.C('fam').get(sid).recurrence, ['RRULE:FREQ=WEEKLY']);
g.C('fam').get(sid)._instances = [
  { id: sid + '_1', recurringEventId: sid, status: 'confirmed', originalStartTime: { dateTime: '2027-01-06T14:00:00Z' }, start: { dateTime: '2027-01-06T14:00:00Z' }, end: { dateTime: '2027-01-06T15:00:00Z' }, updated: g.stamp() },
  { id: sid + '_2', recurringEventId: sid, status: 'cancelled', originalStartTime: { dateTime: '2027-01-13T14:00:00Z' }, updated: g.stamp() },
];
s = await run();
assert.deepEqual(db.docs.get('ser').exdates, ['2027-01-13']); assert.ok(db.docs.has('ser'), 'Serie bleibt');
s = await run(); assert.equal(s.pulled, 0);
// Ausnahme in der App → EXDATE in Google
await db.patch('ser', { exdates: ['2027-01-13', '2027-01-20'], updatedAt: clock + 1 });
s = await run(); assert.equal(s.pushed, 1);
assert.equal(g.C('fam').get(sid).recurrence[1], 'EXDATE;TZID=Europe/Berlin:20270113T150000,20270120T150000');

// 8) Import aus eigenem Kalender nur mit #familie
await g.insert('nadja@example.com', { summary: 'Friseur', start: { dateTime: '2027-01-08T09:00:00Z' }, end: { dateTime: '2027-01-08T10:00:00Z' } });
const imp = await g.insert('nadja@example.com', { summary: 'Oma besuchen #familie', start: { date: '2027-01-09' }, end: { date: '2027-01-10' } });
s = await run(); assert.equal(s.imported, 1);
const impDoc = [...db.docs.values()].find(d => d.src === 'import');
assert.equal(impDoc.title, 'Oma besuchen'); assert.deepEqual(impDoc.who, ['nadja']); assert.equal(impDoc.end, '2027-01-09');
assert.equal(g.C('fam').size, 3, 'Import wird nicht in den Familienkalender kopiert');
s = await run(); assert.equal(s.imported, 0);
Object.assign(g.C('nadja@example.com').get(imp.id), { summary: 'Oma besuchen', updated: g.stamp() });
s = await run(); assert.ok(![...db.docs.values()].some(d => d.src === 'import'), 'ohne Tag wieder entfernt');

// Geburtstage bekommen eigene Erinnerungen, normale Termine nicht
{
  const b = toGoogle({ id: 'b1', kind: 'birthday', title: 'Geburtstag Oma', who: [], start: '1955-03-12', end: '1955-03-12', repeat: 'YEARLY' });
  assert.deepEqual(b.reminders.overrides.map(o => o.minutes), [9540, 360]);
  assert.deepEqual(b.start, { date: '1955-03-12' }); assert.equal(b.recurrence[0], 'RRULE:FREQ=YEARLY');
  assert.equal(toGoogle({ id: 'x', title: 'Turnen', start: '2026-12-20T10:00', end: '2026-12-20T11:00' }).reminders, undefined);
}

console.log('Alle Kalender-Sync-Tests bestanden ✔');
