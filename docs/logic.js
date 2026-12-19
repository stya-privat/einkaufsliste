// Reine Hilfsfunktionen für den Dokumente-Bereich (ohne DOM, in Node testbar).

const KINDS = [
  { kind: 'pdf', icon: '📕', ext: ['pdf'] },
  { kind: 'image', icon: '🖼️', ext: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'] },
  { kind: 'text', icon: '📝', ext: ['txt', 'md', 'rtf', 'doc', 'docx', 'odt', 'pages'] },
  { kind: 'sheet', icon: '📊', ext: ['xls', 'xlsx', 'csv', 'ods', 'numbers'] },
  { kind: 'archive', icon: '🗜️', ext: ['zip', 'rar', '7z'] },
];
export const extOf = (name = '') => (name.match(/\.([^./]+)$/)?.[1] || '').toLowerCase();
export function kindOf(entry) {
  if (entry['.tag'] === 'folder') return { kind: 'folder', icon: '📁' };
  const e = extOf(entry.name);
  return KINDS.find(k => k.ext.includes(e)) || { kind: 'file', icon: '📄' };
}
// Im Browser direkt anzeigbar (HEIC kann Safari, Chrome nicht – dort bleibt „Teilen/Öffnen“)
export const previewable = (name) => ['pdf', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'].includes(extOf(name));

export function formatSize(bytes) {
  if (bytes == null) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
  return (bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';
}

export const normPath = (p = '') => { const s = ('/' + p).replace(/\/+/g, '/').replace(/\/$/, ''); return s || '/'; };
export const parentOf = (p) => { const n = normPath(p); return n === '/' ? '/' : normPath(n.slice(0, n.lastIndexOf('/'))); };
export const joinPath = (a, b) => normPath(normPath(a) + '/' + b);
export const baseName = (p) => normPath(p).split('/').pop() || 'Dropbox';
export const isInside = (path, root) => { const p = normPath(path).toLowerCase(), r = normPath(root).toLowerCase(); return r === '/' || p === r || p.startsWith(r + '/'); };

// Brotkrumen relativ zum Startordner: [{name, path}]
export function crumbs(path, root = '/') {
  const r = normPath(root), p = normPath(path);
  const out = [{ name: r === '/' ? 'Dropbox' : baseName(r), path: r }];
  if (!isInside(p, r) || p.toLowerCase() === r.toLowerCase()) return out;
  const rest = p.slice(r === '/' ? 1 : r.length + 1).split('/');
  let cur = r;
  for (const part of rest) { cur = joinPath(cur, part); out.push({ name: part, path: cur }); }
  return out;
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });
// Ordner zuerst, versteckte Dateien (".familienapp.json" usw.) ausblenden, natürlich sortiert
export function sortEntries(entries) {
  return entries.filter(e => !e.name.startsWith('.') && e['.tag'] !== 'deleted')
    .sort((a, b) => (a['.tag'] === 'folder' ? 0 : 1) - (b['.tag'] === 'folder' ? 0 : 1) || collator.compare(a.name, b.name));
}

// Dateiname für Fotos/Uploads: "2026-12-19 Garantie Waschmaschine.jpg"
export function uploadName(title, originalName, date = new Date()) {
  const ext = extOf(originalName) || 'jpg';
  const d = date.toISOString().slice(0, 10);
  const clean = (title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const base = clean || (originalName || '').replace(/\.[^.]+$/, '').trim() || 'Dokument';
  return `${d} ${base}.${ext}`;
}

// Griffbereit-Liste (in der Dropbox geteilt): Einträge über die Datei-ID, damit Umbenennen/Verschieben nichts kaputt macht.
export function addFavorite(favs, entry, by = '') {
  if (favs.some(f => f.id === entry.id)) return favs;
  return [...favs, { id: entry.id, name: entry.name, path: entry.path_display, size: entry.size, by, added: new Date().toISOString() }];
}
export const removeFavorite = (favs, id) => favs.filter(f => f.id !== id);
export function updateFavorite(favs, meta) {
  return favs.map(f => f.id === meta.id ? { ...f, name: meta.name, path: meta.path_display, size: meta.size } : f);
}
export const isFavorite = (favs, id) => favs.some(f => f.id === id);

// Gruppen für die Griffbereit-Ansicht nach Unterordner relativ zum Startordner
export function groupFavorites(favs, root = '/') {
  const groups = new Map();
  for (const f of favs) {
    const parent = parentOf(f.path || '/');
    const c = crumbs(parent, root);
    const label = c.length > 1 ? c.slice(1).map(x => x.name).join(' › ') : 'Allgemein';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(f);
  }
  return [...groups.entries()].sort((a, b) => a[0] === 'Allgemein' ? -1 : b[0] === 'Allgemein' ? 1 : collator.compare(a[0], b[0]))
    .map(([label, items]) => ({ label, items: items.sort((a, b) => collator.compare(a.name, b.name)) }));
}

// Lokale Filterung (offline-Suche über Griffbereit + zuletzt geöffnet)
const fold = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
export function localMatches(list, q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list.filter(f => { const t = fold(`${f.name} ${f.path}`); return words.every(w => t.includes(w)); });
}
