// Dokumente: private Unterlagen aus der Familien-Dropbox, wichtige Dokumente „griffbereit“ und offline.
import { createClient, authUrl, finishAuth, isConnected, disconnect, DropboxError } from './dropbox.js';
import { kindOf, previewable, formatSize, normPath, parentOf, joinPath, baseName, isInside, crumbs, sortEntries, uploadName,
  addFavorite, removeFavorite, updateFavorite, isFavorite, groupFavorites, localMatches } from './logic.js';
import { getCopy, putCopy, deleteCopy, clearCopies, listCopies } from './offline.js';

// ---------- Helfer ----------
const $ = (s, el = document) => el.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), 2600); };
const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const fmtDay = (s) => { try { return new Date(s).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return ''; } };
const me = () => localStorage.getItem('ekl-name') || '';
const online = () => navigator.onLine !== false;

// ---------- Zustand ----------
const SHARED = '/.familienapp-dokumente.json'; // geteilte Einstellungen + Griffbereit-Liste, liegt in eurer Dropbox
const OFFLINE_MAX = 30 * 1024 * 1024;           // größere Dateien nicht offline speichern
const appKey = () => (window.DROPBOX_APP_KEY || localStorage.getItem('doc-app-key') || '').trim();
let dbx = null;
let shared = ls.get('doc-shared', { root: '/', favorites: [] });
let tab = localStorage.getItem('doc-tab') || 'fav';
let cwd = localStorage.getItem('doc-cwd') || shared.root || '/';
let listing = null, listingErr = '', loading = false;
let searchQ = '', searchRes = null, searchBusy = false;
let syncNote = '', copies = new Set();
const recent = () => ls.get('doc-recent', []);

// ---------- Geteilte Datei in der Dropbox ----------
async function loadShared() {
  try {
    const { blob } = await dbx.download(SHARED);
    const j = JSON.parse(await blob.text());
    shared = { root: normPath(j.root || '/'), favorites: Array.isArray(j.favorites) ? j.favorites : [] };
  } catch (e) {
    if (!(e instanceof DropboxError && /not_found/.test(e.summary))) throw e;
  }
  ls.set('doc-shared', shared);
}
async function saveShared(mutate) {
  // Erst frisch laden, damit gleichzeitige Änderungen vom anderen Handy nicht verloren gehen
  try { await loadShared(); } catch {}
  shared = mutate(shared);
  ls.set('doc-shared', shared);
  await dbx.upload(SHARED, new Blob([JSON.stringify({ ...shared, updated: new Date().toISOString(), by: me() }, null, 1)]), { overwrite: true });
}

// Griffbereit-Dokumente aktualisieren und offline halten
async function syncFavorites() {
  const favs = shared.favorites;
  let n = 0, changed = false;
  for (const f of favs) {
    syncNote = `Offline-Kopien ${++n}/${favs.length}…`; renderSub();
    try {
      const meta = await dbx.metadata(f.id);
      if (meta.path_display !== f.path || meta.name !== f.name) { shared.favorites = updateFavorite(shared.favorites, meta); changed = true; }
      const copy = await getCopy(f.id);
      if (meta.size <= OFFLINE_MAX && (!copy || copy.rev !== meta.rev)) {
        const { blob } = await dbx.download(f.id);
        await putCopy({ id: f.id, rev: meta.rev, name: meta.name, path: meta.path_display, blob });
      }
    } catch (e) { if (e.status === 409) f.missing = true; }
  }
  if (changed) { ls.set('doc-shared', shared); saveShared(s => ({ ...s, favorites: s.favorites.map(x => shared.favorites.find(y => y.id === x.id) || x) })).catch(() => {}); }
  syncNote = ''; await refreshCopies(); render();
}
async function refreshCopies() { try { copies = new Set((await listCopies()).map(c => c.id)); } catch { copies = new Set(); } }

// ---------- Rendering ----------
function renderSub() {
  const acc = ls.get('doc-account', null);
  $('#subtitle').textContent = syncNote || (!isConnected() ? 'Nicht verbunden' : online() ? `☁️ Dropbox${acc ? ' · ' + acc : ''}` : '📴 Offline · Griffbereit-Dokumente verfügbar');
}

function renderTabs() {
  const nav = $('#tabbar'); nav.replaceChildren();
  if (!isConnected()) return;
  for (const t of [{ id: 'fav', icon: '⭐', name: 'Griffbereit' }, { id: 'browse', icon: '📁', name: 'Ordner' }, { id: 'search', icon: '🔍', name: 'Suchen' }]) {
    nav.append(h('button', { class: 'tab' + (tab === t.id ? ' active' : ''), onclick: () => go(t.id) },
      h('span', { class: 'tab-icon' }, t.icon), h('span', { class: 'tab-label' }, t.name)));
  }
}
function go(t) { tab = t; localStorage.setItem('doc-tab', t); render(); window.scrollTo(0, 0); if (t === 'browse' && !listing) loadFolder(cwd); }

function render() {
  renderSub(); renderTabs();
  const v = $('#view');
  if (!isConnected()) return v.replaceChildren(renderConnect());
  v.replaceChildren(tab === 'browse' ? renderBrowse() : tab === 'search' ? renderSearch() : renderFav());
}

function docRow(entry, { sub, onclick } = {}) {
  const k = kindOf(entry);
  const fav = entry.id && isFavorite(shared.favorites, entry.id);
  return h('button', { class: 'doc-row', onclick: onclick || (() => k.kind === 'folder' ? openFolder(entry.path_display) : openDoc(entry)) },
    h('span', { class: 'doc-icon' }, k.icon),
    h('span', { class: 'doc-main' },
      h('span', { class: 'doc-name' }, entry.name),
      h('span', { class: 'doc-sub muted small' }, sub ?? [entry.size != null ? formatSize(entry.size) : '', entry.server_modified ? fmtDay(entry.server_modified) : ''].filter(Boolean).join(' · '))),
    h('span', { class: 'doc-flags' }, fav ? '⭐' : '', copies.has(entry.id) ? h('span', { class: 'offline-dot', title: 'offline verfügbar' }, '✓') : '', k.kind === 'folder' ? '›' : ''));
}

function renderFav() {
  const groups = groupFavorites(shared.favorites, shared.root);
  const wrap = h('div', {});
  if (!groups.length) {
    wrap.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '⭐'),
      h('p', {}, h('b', {}, 'Noch nichts griffbereit')),
      h('p', { class: 'muted' }, 'Öffnet ein Dokument im Reiter „Ordner“ und tippt auf „⭐ Griffbereit“. Es erscheint dann hier bei euch beiden und ist auch ohne Empfang verfügbar, z. B. Ausweise, Versichertenkarten, Impfpass oder Garantiebelege.'),
      h('button', { class: 'btn primary', onclick: () => go('browse') }, '📁 Zu den Ordnern')));
  }
  for (const g of groups) {
    wrap.append(h('h3', { class: 'sec' }, g.label),
      h('div', { class: 'card list' }, g.items.map(f => docRow({ ...f, path_display: f.path, '.tag': 'file' },
        { sub: f.missing ? '⚠️ nicht mehr gefunden' : copies.has(f.id) ? 'offline verfügbar' + (f.size ? ' · ' + formatSize(f.size) : '') : (f.size ? formatSize(f.size) : '') }))));
  }
  const rec = recent().filter(r => !isFavorite(shared.favorites, r.id)).slice(0, 6);
  if (rec.length) wrap.append(h('h3', { class: 'sec' }, 'Zuletzt geöffnet'), h('div', { class: 'card list' }, rec.map(r => docRow(r))));
  return wrap;
}

function renderBrowse() {
  const wrap = h('div', {});
  const cr = crumbs(cwd, shared.root);
  wrap.append(h('div', { class: 'crumbs' }, cr.map((c, i) => [i ? h('span', { class: 'muted' }, '›') : null,
    h('button', { class: 'crumb' + (i === cr.length - 1 ? ' on' : ''), onclick: () => openFolder(c.path) }, i === 0 ? '🏠 ' + c.name : c.name)])));
  wrap.append(h('div', { class: 'actions pad' },
    h('button', { class: 'btn', onclick: () => openUpload() }, '📷 Hinzufügen'),
    normPath(cwd) !== normPath(shared.root) ? h('button', { class: 'btn', onclick: () => openFolder(parentOf(cwd)) }, '↑ Zurück') : null));
  if (loading && !listing) wrap.append(h('div', { class: 'empty muted' }, 'Lade…'));
  if (listingErr) wrap.append(h('p', { class: 'pad err' }, listingErr));
  if (listing) {
    const items = sortEntries(listing);
    wrap.append(items.length ? h('div', { class: 'card list' }, items.map(e => docRow(e))) : h('div', { class: 'empty muted' }, 'Dieser Ordner ist leer.'));
  }
  return wrap;
}

async function openFolder(path) {
  cwd = normPath(path); localStorage.setItem('doc-cwd', cwd);
  if (tab !== 'browse') { tab = 'browse'; localStorage.setItem('doc-tab', tab); }
  listing = ls.get('doc-folder:' + cwd.toLowerCase(), null); // zuletzt gesehener Stand, auch offline
  render(); window.scrollTo(0, 0);
  await loadFolder(cwd);
}
async function loadFolder(path) {
  if (!online()) { listingErr = listing ? 'Offline: zuletzt gesehener Stand.' : 'Offline: dieser Ordner wurde noch nicht geladen.'; return render(); }
  loading = true; listingErr = ''; render();
  try {
    const entries = await dbx.listFolder(path);
    if (normPath(path) !== cwd) return;
    listing = entries.map(({ name, id, path_display, size, server_modified, rev, ...r }) => ({ '.tag': r['.tag'], name, id, path_display, size, server_modified, rev }));
    try { ls.set('doc-folder:' + cwd.toLowerCase(), listing); } catch {}
  } catch (e) { listingErr = e.message; }
  loading = false; render();
}

function renderSearch() {
  const wrap = h('div', {});
  const inp = h('input', { type: 'search', placeholder: 'z. B. Reisepass, Kfz-Schein, Garantie …', value: searchQ, enterkeyhint: 'search', 'data-keep': true });
  const run = async () => {
    searchQ = inp.value.trim(); if (!searchQ) { searchRes = null; return render(); }
    if (!online()) { searchRes = { offline: true, items: localMatches([...shared.favorites.map(f => ({ ...f, path_display: f.path })), ...recent()], searchQ) }; return render(); }
    searchBusy = true; render();
    try { searchRes = { items: await dbx.search(searchQ, shared.root) }; } catch (e) { searchRes = { error: e.message, items: [] }; }
    searchBusy = false; render();
    $('#view input')?.blur();
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  wrap.append(h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '🔍'), inp, h('button', { class: 'clear-btn', onclick: run }, 'Suchen')));
  wrap.append(h('p', { class: 'pad muted small' }, shared.root === '/' ? 'Sucht in der ganzen Dropbox.' : `Sucht in „${baseName(shared.root)}“.`));
  if (searchBusy) wrap.append(h('div', { class: 'empty muted' }, 'Suche…'));
  else if (searchRes) {
    if (searchRes.error) wrap.append(h('p', { class: 'pad err' }, searchRes.error));
    if (searchRes.offline) wrap.append(h('p', { class: 'pad muted small' }, '📴 Offline: durchsucht nur Griffbereit und zuletzt geöffnet.'));
    wrap.append(searchRes.items.length
      ? h('div', { class: 'card list' }, searchRes.items.map(e => docRow(e, { sub: crumbs(parentOf(e.path_display), shared.root).map(c => c.name).join(' › ') })))
      : h('div', { class: 'empty muted' }, 'Nichts gefunden.'));
  }
  setTimeout(() => { if (!searchRes && document.activeElement === document.body) inp.focus(); }, 50);
  return wrap;
}

// ---------- Dokument öffnen ----------
let currentUrl = null;
async function openDoc(entry) {
  const id = entry.id;
  ls.set('doc-recent', [{ id, name: entry.name, path_display: entry.path_display, size: entry.size, '.tag': 'file' }, ...recent().filter(r => r.id !== id)].slice(0, 15));
  const fav = isFavorite(shared.favorites, id);
  const preview = h('div', { class: 'preview' }, h('div', { class: 'muted' }, 'Lade…'));
  const favBtn = h('button', { class: 'btn' + (fav ? ' primary' : ''), onclick: () => toggleFav(entry, favBtn) }, fav ? '⭐ Griffbereit' : '☆ Griffbereit');
  const shareBtn = h('button', { class: 'btn', disabled: true }, '📤 Teilen / Sichern');
  const fullBtn = h('button', { class: 'btn', disabled: true }, '↗︎ Vollbild');
  openSheet(h('div', {},
    h('h2', { class: 'doc-title' }, kindOf(entry).icon, ' ', entry.name),
    h('p', { class: 'muted small' }, crumbs(parentOf(entry.path_display), shared.root).map(c => c.name).join(' › '), entry.size != null ? ' · ' + formatSize(entry.size) : ''),
    h('div', { class: 'actions' }, favBtn, shareBtn), preview, h('div', { class: 'actions' }, fullBtn,
      h('a', { class: 'btn', href: 'https://www.dropbox.com/home' + encodeURI(parentOf(entry.path_display)), target: '_blank', rel: 'noopener' }, 'In Dropbox'))));

  let blob = null, fromCopy = false;
  try {
    const copy = await getCopy(id);
    if (copy && (!online() || copy.rev === entry.rev || !entry.rev)) { blob = copy.blob; fromCopy = true; }
    if (!blob) {
      if (!online()) throw new Error('Offline und keine Kopie auf diesem Gerät. Tipp: Wichtiges als „Griffbereit“ markieren.');
      const r = await dbx.download(id);
      blob = r.blob;
      if (isFavorite(shared.favorites, id) && blob.size <= OFFLINE_MAX) { await putCopy({ id, rev: r.meta.rev, name: entry.name, path: entry.path_display, blob }); copies.add(id); }
    }
  } catch (e) { preview.replaceChildren(h('p', { class: 'err' }, e.message)); return; }

  if (currentUrl) URL.revokeObjectURL(currentUrl);
  const type = blob.type && blob.type !== 'application/octet-stream' ? blob.type : guessType(entry.name);
  const file = new File([blob], entry.name, { type });
  currentUrl = URL.createObjectURL(file);
  const k = kindOf(entry).kind;
  preview.replaceChildren(
    k === 'image' ? h('img', { src: currentUrl, alt: entry.name }) :
    k === 'pdf' ? h('iframe', { src: currentUrl, title: entry.name }) :
    h('div', { class: 'muted' }, kindOf(entry).icon, ' Keine Vorschau. Über „Teilen / Sichern“ in einer passenden App öffnen.'),
    ...(fromCopy ? [h('div', { class: 'muted small', style: 'margin-top:6px' }, '✓ Offline-Kopie auf diesem Gerät')] : []));
  shareBtn.disabled = false; fullBtn.disabled = false;
  shareBtn.onclick = async () => {
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: entry.name }); } catch {} }
    else { const a = h('a', { href: currentUrl, download: entry.name }); document.body.append(a); a.click(); a.remove(); }
  };
  fullBtn.onclick = () => { if (!window.open(currentUrl, '_blank')) location.href = currentUrl; };
  if (!previewable(entry.name)) fullBtn.classList.add('hidden');
}
function guessType(name) {
  const e = (name.split('.').pop() || '').toLowerCase();
  return { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', txt: 'text/plain' }[e] || 'application/octet-stream';
}

async function toggleFav(entry, btn) {
  if (!online()) return toast('Offline: Griffbereit kann nur mit Empfang geändert werden.');
  const was = isFavorite(shared.favorites, entry.id);
  btn.disabled = true;
  try {
    await saveShared(s => ({ ...s, favorites: was ? removeFavorite(s.favorites, entry.id) : addFavorite(s.favorites, entry, me()) }));
    if (was) { await deleteCopy(entry.id); copies.delete(entry.id); toast('Nicht mehr griffbereit'); }
    else {
      const r = await dbx.download(entry.id);
      if (r.blob.size <= OFFLINE_MAX) { await putCopy({ id: entry.id, rev: r.meta.rev, name: entry.name, path: entry.path_display, blob: r.blob }); copies.add(entry.id); }
      toast('⭐ Griffbereit, auch offline');
    }
    btn.textContent = was ? '☆ Griffbereit' : '⭐ Griffbereit'; btn.classList.toggle('primary', !was);
  } catch (e) { toast(e.message); }
  btn.disabled = false;
}

// ---------- Hinzufügen (Foto/Scan/Datei in den aktuellen Ordner) ----------
function openUpload() {
  if (!online()) return toast('Zum Hochladen wird Empfang gebraucht.');
  const fileInp = h('input', { type: 'file', accept: 'image/*,application/pdf' });
  const title = h('input', { type: 'text', placeholder: 'z. B. Garantie Waschmaschine' });
  const favChk = h('input', { type: 'checkbox' });
  const btn = h('button', { class: 'btn primary', onclick: async () => {
    const f = fileInp.files?.[0]; if (!f) return toast('Bitte erst ein Foto oder eine Datei wählen.');
    btn.disabled = true; btn.textContent = 'Lade hoch…';
    try {
      const meta = await dbx.upload(joinPath(cwd, uploadName(title.value, f.name)), f);
      if (favChk.checked) {
        await saveShared(s => ({ ...s, favorites: addFavorite(s.favorites, meta, me()) }));
        await putCopy({ id: meta.id, rev: meta.rev, name: meta.name, path: meta.path_display, blob: f }); copies.add(meta.id);
      }
      closeSheet(); toast('✓ In Dropbox gespeichert'); loadFolder(cwd);
    } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Hochladen'; }
  } }, 'Hochladen');
  openSheet(h('div', {}, h('h2', {}, '📷 Dokument hinzufügen'),
    h('p', { class: 'muted small' }, `Wird gespeichert in „${crumbs(cwd, shared.root).map(c => c.name).join(' › ')}“. Auf dem iPhone kann man direkt ein Foto aufnehmen.`),
    h('label', {}, 'Foto oder Datei', fileInp), h('label', {}, 'Bezeichnung (optional)', title),
    h('label', { class: 'check' }, favChk, ' Griffbereit (auch offline)'),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: closeSheet }, 'Abbrechen'), btn)));
}

// ---------- Verbinden ----------
function renderConnect() {
  const key = appKey();
  const keyInp = h('input', { type: 'text', placeholder: 'App-Key', value: key, autocapitalize: 'off', autocomplete: 'off' });
  const codeInp = h('input', { type: 'text', placeholder: 'Code aus Dropbox einfügen', autocapitalize: 'off', autocomplete: 'off' });
  const pending = !!(sessionStorage.getItem('doc-dbx-pkce') || localStorage.getItem('doc-dbx-pkce'));
  const connect = async (manual) => {
    const k = keyInp.value.trim(); if (!k) return toast('Bitte zuerst den App-Key eintragen.');
    if (!window.DROPBOX_APP_KEY) localStorage.setItem('doc-app-key', k);
    const url = await authUrl(k, { manual });
    if (manual) { window.open(url, '_blank'); render(); } else location.href = url;
  };
  return h('div', { class: 'auth' },
    h('div', { class: 'auth-icon' }, '📂'), h('h2', {}, 'Dropbox verbinden'),
    h('p', { class: 'muted' }, 'Eure Unterlagen bleiben in der Dropbox. Die App zeigt sie nur an und speichert Griffbereit-Dokumente zusätzlich auf diesem Handy, damit sie auch ohne Empfang da sind.'),
    window.DROPBOX_APP_KEY ? null : h('label', {}, 'Dropbox App-Key (einmalig, siehe Anleitung DOKUMENTE.md)', keyInp),
    h('button', { class: 'btn primary', onclick: () => connect(false) }, 'Mit Dropbox verbinden'),
    h('hr'),
    h('p', { class: 'muted small' }, 'Klappt die Rückkehr in die App nicht (z. B. vom Home-Bildschirm)? Dann so:'),
    h('button', { class: 'btn', onclick: () => connect(true) }, '1. Code bei Dropbox holen'),
    h('label', {}, '2. Code einfügen', codeInp),
    h('button', { class: 'btn', disabled: !pending && !codeInp.value, onclick: async () => {
      try { await finishAuth(appKey() || keyInp.value.trim(), { code: codeInp.value.trim() }); await start(); } catch (e) { toast(e.message); }
    } }, 'Verbinden'));
}

// ---------- Einstellungen ----------
function openSheet(content) { $('#sheetBody').replaceChildren(content); $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); $('#sheetBody .preview')?.replaceChildren(); document.activeElement?.blur?.(); render(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.hasAttribute('data-close')) closeSheet(); });

async function openSettings() {
  const name = h('input', { type: 'text', value: me(), placeholder: 'z. B. Nadja' });
  name.addEventListener('change', () => localStorage.setItem('ekl-name', name.value.trim()));
  const list = await listCopies().catch(() => []);
  const bytes = list.reduce((s, c) => s + c.bytes, 0);
  openSheet(h('div', {}, h('h2', {}, '⚙️ Dokumente'),
    h('label', {}, 'Dein Name', name),
    isConnected() ? [
      h('h3', {}, 'Startordner'),
      h('p', { class: 'muted small' }, `Aktuell: ${shared.root === '/' ? 'ganze Dropbox' : shared.root}. Gilt für euch beide.`),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', disabled: !online(), onclick: async () => {
          try { await saveShared(s => ({ ...s, root: cwd })); toast('Startordner gespeichert'); closeSheet(); } catch (e) { toast(e.message); }
        } }, `„${baseName(cwd)}“ als Start`),
        shared.root !== '/' ? h('button', { class: 'btn', disabled: !online(), onclick: async () => {
          try { await saveShared(s => ({ ...s, root: '/' })); toast('Ganze Dropbox'); closeSheet(); } catch (e) { toast(e.message); }
        } }, 'Ganze Dropbox') : null),
      h('p', { class: 'muted small' }, 'Tipp: erst im Reiter „Ordner“ zum Unterlagen-Ordner gehen, dann hier übernehmen.'),
      h('h3', {}, 'Offline auf diesem Gerät'),
      h('p', { class: 'muted small' }, `${list.length} Dokumente, ${formatSize(bytes)}. Geschützt durch die Gerätesperre des iPhones.`),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', disabled: !online(), onclick: () => { closeSheet(); syncFavorites(); } }, '↻ Aktualisieren'),
        h('button', { class: 'btn', onclick: async () => { if (!confirm('Alle Offline-Kopien auf diesem Gerät löschen?')) return; await clearCopies(); await refreshCopies(); closeSheet(); toast('Gelöscht'); } }, 'Kopien löschen')),
      h('h3', {}, 'Verbindung'),
      h('button', { class: 'link danger', onclick: async () => {
        if (!confirm('Dropbox auf diesem Gerät trennen? Offline-Kopien werden gelöscht.')) return;
        disconnect(); await clearCopies(); ['doc-shared', 'doc-recent', 'doc-account', 'doc-cwd'].forEach(k => localStorage.removeItem(k));
        Object.keys(localStorage).filter(k => k.startsWith('doc-folder:')).forEach(k => localStorage.removeItem(k));
        location.reload();
      } }, 'Dropbox auf diesem Gerät trennen'),
    ] : null));
}

// ---------- Start ----------
$('#btnSettings').addEventListener('click', openSettings);
window.addEventListener('online', () => { render(); start(); });
window.addEventListener('offline', render);

async function start() {
  const key = appKey();
  if (!isConnected() || !key) return render();
  dbx = createClient(key);
  await refreshCopies(); render();
  if (!online()) return;
  try {
    if (!ls.get('doc-account', null)) { const a = await dbx.account(); ls.set('doc-account', a.name?.given_name || a.email || ''); }
    await loadShared();
    if (!localStorage.getItem('doc-cwd') || !isInside(cwd, shared.root)) cwd = shared.root;
    render();
    if (tab === 'browse') loadFolder(cwd);
    await syncFavorites();
  } catch (e) {
    if (e.status === 400 || e.status === 401) { syncNote = 'Anmeldung abgelaufen, bitte neu verbinden'; disconnect(); }
    else syncNote = e.message;
    render();
  }
}

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const q = new URLSearchParams(location.search);
  if (q.get('code') || q.get('error')) {
    history.replaceState(null, '', location.pathname);
    if (q.get('error')) toast('Dropbox: ' + (q.get('error_description') || q.get('error')));
    else { try { await finishAuth(appKey(), { code: q.get('code'), state: q.get('state') }); toast('✓ Mit Dropbox verbunden'); } catch (e) { toast(e.message); } }
  }
  await start();
})();
