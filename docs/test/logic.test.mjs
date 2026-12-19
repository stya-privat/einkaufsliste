import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kindOf, formatSize, normPath, parentOf, joinPath, crumbs, sortEntries, uploadName, addFavorite, removeFavorite, updateFavorite, groupFavorites, localMatches, isInside } from '../logic.js';
import { headerJson } from '../dropbox.js';

test('Pfade', () => {
  assert.equal(normPath(''), '/'); assert.equal(normPath('/A//B/'), '/A/B');
  assert.equal(parentOf('/A/B/c.pdf'), '/A/B'); assert.equal(parentOf('/c.pdf'), '/');
  assert.equal(joinPath('/', 'x.pdf'), '/x.pdf'); assert.equal(joinPath('/Privat', 'x.pdf'), '/Privat/x.pdf');
  assert.ok(isInside('/privat/Ausweise', '/Privat')); assert.ok(!isInside('/Privatsache', '/Privat'));
});
test('Brotkrumen relativ zum Startordner', () => {
  assert.deepEqual(crumbs('/Privat/Unterlagen/Ausweise', '/Privat/Unterlagen').map(c => c.name), ['Unterlagen', 'Ausweise']);
  assert.deepEqual(crumbs('/A/B', '/').map(c => c.path), ['/', '/A', '/A/B']);
  assert.deepEqual(crumbs('/Woanders', '/Privat').map(c => c.name), ['Privat']);
});
test('Typen und Größen', () => {
  assert.equal(kindOf({ '.tag': 'file', name: 'Pass.PDF' }).kind, 'pdf');
  assert.equal(kindOf({ '.tag': 'folder', name: 'x' }).kind, 'folder');
  assert.equal(formatSize(2 * 1024 * 1024 + 300000), '2,3 MB');
});
test('Sortierung: Ordner zuerst, natürlich, versteckte weg', () => {
  const r = sortEntries([{ '.tag': 'file', name: 'b10.pdf' }, { '.tag': 'file', name: 'b2.pdf' }, { '.tag': 'folder', name: 'Zeugnisse' }, { '.tag': 'file', name: '.familienapp-dokumente.json' }]);
  assert.deepEqual(r.map(e => e.name), ['Zeugnisse', 'b2.pdf', 'b10.pdf']);
});
test('Dateiname für Uploads', () => {
  assert.equal(uploadName('Garantie: Waschmaschine/Bosch', 'IMG_1.HEIC', new Date('2026-12-19T10:00:00Z')), '2026-12-19 Garantie Waschmaschine Bosch.heic');
  assert.equal(uploadName('', 'scan.pdf', new Date('2026-12-19T10:00:00Z')), '2026-12-19 scan.pdf');
});
test('Griffbereit', () => {
  let f = addFavorite([], { id: 'id:1', name: 'Pass.pdf', path_display: '/Privat/Ausweise/Pass.pdf', size: 5 }, 'Nadja');
  f = addFavorite(f, { id: 'id:1', name: 'x', path_display: '/x' });
  assert.equal(f.length, 1);
  f = updateFavorite(f, { id: 'id:1', name: 'Reisepass.pdf', path_display: '/Privat/Ausweise/Reisepass.pdf', size: 6 });
  assert.equal(f[0].name, 'Reisepass.pdf');
  f = addFavorite(f, { id: 'id:2', name: 'Impfpass.pdf', path_display: '/Privat/Valentin/Impfpass.pdf' });
  f = addFavorite(f, { id: 'id:3', name: 'Notfall.pdf', path_display: '/Privat/Notfall.pdf' });
  assert.deepEqual(groupFavorites(f, '/Privat').map(g => g.label), ['Allgemein', 'Ausweise', 'Valentin']);
  assert.equal(localMatches(f, 'reisepaß').length, 1);
  assert.equal(removeFavorite(f, 'id:1').length, 2);
});
test('Dropbox-Header mit Umlauten', () => {
  const s = headerJson({ path: '/Unterlagen/Führerschein ß.pdf' });
  assert.ok(/^[\x20-\x7e]+$/.test(s));
  assert.deepEqual(JSON.parse(s), { path: '/Unterlagen/Führerschein ß.pdf' });
});
