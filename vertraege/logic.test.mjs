// Tests: node vertraege/logic.test.mjs
import assert from 'node:assert/strict';
import * as L from './logic.js';

assert.equal(L.addMonths('2026-01-31', 1), '2026-02-28');
assert.equal(L.addMonths('2026-03-15', -3), '2025-12-15');
assert.equal(L.termEnd('2025-03-01', 12), '2026-02-28');
assert.equal(L.termEnd('2024-01-15', 24), '2026-01-14');
// 3 Monate zum 31.12. → Eingang bis 30.09.
assert.equal(L.noticeDeadline('2026-12-31', 3, 'm'), '2026-09-30');
// Kfz: 1 Monat zum 31.12. → 30.11.
assert.equal(L.noticeDeadline('2026-12-31', 1, 'm'), '2026-11-30');
assert.equal(L.noticeDeadline('2026-06-30', 2, 'w'), '2026-06-16');
assert.equal(L.noticeDeadline('2026-06-30', 14, 'd'), '2026-06-16');

// Versicherung: Beginn 01.01.2024, 12 Monate, verlängert um 12, 3 Monate Frist
const vers = { kind: 'vertrag', start: '2024-01-01', minTerm: 12, renewal: 12, noticeN: 3, noticeUnit: 'm' };
assert.deepEqual(L.nextCancel(vers, '2026-12-19'), { type: 'kuendigung', deadline: '2027-09-30', end: '2027-12-31' });
assert.deepEqual(L.nextCancel(vers, '2026-09-30'), { type: 'kuendigung', deadline: '2026-09-30', end: '2026-12-31' });
// bestätigt "behalten" → nächstes Jahr
assert.equal(L.nextCancel({ ...vers, ackEnd: '2026-12-31' }, '2026-09-01').end, '2027-12-31');
// Handy: 24 Monate, danach jederzeit mit 1 Monat
const handy = { kind: 'vertrag', start: '2025-05-10', minTerm: 24, renewal: 0, noticeN: 1, noticeUnit: 'm' };
assert.deepEqual(L.nextCancel(handy, '2026-12-19'), { type: 'kuendigung', deadline: '2027-04-09', end: '2027-05-09' });
assert.deepEqual(L.nextCancel(handy, '2027-04-20'), { type: 'jederzeit', end: '2027-05-20' });
assert.deepEqual(L.nextCancel(handy, '2028-01-05'), { type: 'jederzeit', end: '2028-02-05' });
// Abo ohne Laufzeit
assert.deepEqual(L.nextCancel({ kind: 'vertrag', renewal: 0, noticeN: 0 }, '2026-12-19'), { type: 'jederzeit', end: '2026-12-19' });
// Nur Ende bekannt
assert.equal(L.nextCancel({ kind: 'vertrag', endDate: '2026-12-31', renewal: 12, noticeN: 1 }, '2026-12-19').end, '2027-12-31');
// gekündigt
assert.deepEqual(L.nextCancel({ kind: 'vertrag', status: 'gekuendigt', cancelledTo: '2027-03-31' }), { type: 'ende', end: '2027-03-31' });
// endet automatisch
assert.deepEqual(L.nextCancel({ kind: 'vertrag', endDate: '2027-01-31', renewal: -1 }, '2026-12-19'), { type: 'ende', end: '2027-01-31' });

// Kosten
const sum = L.costSummary([
  { kind: 'vertrag', amount: 120, interval: 12, category: 'versicherung', account: 'Girokonto' },
  { kind: 'vertrag', amount: 13.99, interval: 1, category: 'abo', account: 'PayPal' },
  { kind: 'vertrag', amount: 50, interval: 1, status: 'gekuendigt', cancelledTo: '2026-01-31' },
  { kind: 'frist', date: '2027-01-01' },
], '2026-12-19');
assert.equal(sum.count, 2); assert.equal(Math.round(sum.monthly * 100), 2399);

// Fristen
assert.deepEqual(L.advanceFrist({ date: '2026-12-01', repeat: 24 }).date, '2028-12-01');
assert.equal(L.advanceFrist({ date: '2026-12-01', repeat: 0 }).done, true);

// Agenda
const ag = L.agenda([{ id: 'a', ...vers, name: 'Haftpflicht', lead: 30 }, { id: 'b', kind: 'frist', name: 'TÜV', date: '2026-12-22', lead: 30 }], '2026-12-19');
assert.equal(ag[0].c.name, 'TÜV'); assert.equal(ag[0].level, 'urgent'); assert.equal(ag[1].level, 'later');
const ics = L.buildIcs(ag); assert.match(ics, /DTSTART;VALUE=DATE:20270930/); assert.match(ics, /SUMMARY:Kündigungsfrist: Haftpflicht/);
console.log('alle Tests ok');
