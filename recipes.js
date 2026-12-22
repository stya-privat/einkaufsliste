// Rezepte, Kochmodus, Meal Prep und Wochenplan.
import {
  parseIngredient, normalizeRecipe, scaleIng, fmtIng, ingLine, findTimers, fmtDuration, fmtMinutes, parseRecipeText,
  ymd, parseYmd, addDays, weekStart, isoWeek, aggregateIngredients, toListItem, ingredientsInStep, ingKey, DEFAULT_PANTRY,
  DEVICES, stepToText, textToStep,
} from './recipes-core.js';

const ACCENT = '#d9480f';
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const SLOTS = { mittag: '☀️ Mittag', abend: '🌙 Abend' };
const DEFAULT_PREFS = 'Sehr viel Eiweiß ist das Wichtigste, vor allem tierisches (viel Fleisch, auch Fisch, Eier, Quark, Käse).\nHülsenfrüchte mögen wir nicht so gern.\nSchnell und einfach umzusetzen.\nWir machen viel Meal Prep.\nFamilie mit Kind (Valentin).';

let view = localStorage.getItem('rz-view') || 'rezepte';
let openId = null; let search = ''; let filter = 'alle';
let week = null; // Montag der angezeigten Woche
const portions = {}; // Portionen je Rezept in der Detailansicht

const today = () => ymd(new Date());
const dayLabel = (s) => { const d = parseYmd(s); return `${WD_LONG[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.`; };
const shortDay = (s) => { const d = parseYmd(s); return `${WD[d.getDay()]} ${d.getDate()}.`; };
const recipeList = (S) => Object.values(S.recipes || {}).filter(r => !r.deleted);
const plannedMeals = (S) => Object.values(S.meals || {}).filter(m => m.kind !== 'stock');
const stockOf = (S) => Object.values(S.meals || {}).filter(m => m.kind === 'stock' && m.portions > 0);
const service = (S) => S.meta?.recipeService || {};
const prefs = (S) => S.meta?.foodPrefs ?? DEFAULT_PREFS;
const hasCC = (S) => S.meta?.kitchen?.cookingChef !== false; // Kenwood Cooking Chef XL vorhanden (Standard: ja)
const isCC = (r) => r.device === 'cookingchef';

export function recipeEmoji(r) {
  const t = `${r.title} ${(r.tags || []).join(' ')} ${(r.ingredients || []).slice(0, 5).map(i => i.name).join(' ')}`.toLowerCase();
  const map = [[/hähnchen|huhn|chicken|pute|geflügel/, '🍗'], [/lachs|fisch|thunfisch|garnele|shrimp/, '🐟'], [/steak|rind|gulasch|hack|burger|fleisch|schwein|lamm/, '🥩'],
    [/pizza/, '🍕'], [/nudel|pasta|spaghetti|lasagne/, '🍝'], [/suppe|eintopf|chili/, '🍲'], [/salat|bowl/, '🥗'], [/ei(er)?\b|omelett|rührei/, '🍳'],
    [/kuchen|muffin|dessert|keks/, '🍰'], [/curry|reis/, '🍛'], [/wrap|taco|burrito/, '🌯'], [/brot|toast|sandwich/, '🥪'], [/quark|joghurt|skyr/, '🥣']];
  return map.find(([re]) => re.test(t))?.[1] || '🍽️';
}

// ---------- Einstieg ----------
export function renderRecipes(ctx) {
  const { $ } = ctx;
  const root = $('#view'); root.replaceChildren();
  if (openId && ctx.S.recipes?.[openId]) return renderDetail(ctx, root, ctx.S.recipes[openId]);
  openId = null;
  if (view === 'plan') renderPlan(ctx, root);
  else if (view === 'mealprep') renderMealPrep(ctx, root);
  else renderList(ctx, root);
  if (ctx.store?.recipeError) root.prepend(ctx.h('p', { class: 'small note pad' }, `⚠️ Rezepte können nicht synchronisieren (${ctx.store.recipeError}). In Firebase müssen die Regeln aus firestore.rules neu veröffentlicht werden.`));
  renderTimerPill(ctx);
}

export function recipeTabs(ctx) {
  const go = (v) => () => { view = v; openId = null; localStorage.setItem('rz-view', v); ctx.render(); window.scrollTo(0, 0); };
  return [
    { id: 'rezepte', icon: '📖', name: 'Rezepte' },
    { id: 'mealprep', icon: '🥡', name: 'Meal Prep' },
    { id: 'plan', icon: '🗓️', name: 'Wochenplan' },
  ].map(t => ({ ...t, active: t.id === view && !openId, onclick: go(t.id) }));
}

export function openRecipe(ctx, id) { openId = id; ctx.render(); window.scrollTo(0, 0); }

// ---------- Rezeptliste ----------
function renderList(ctx, root) {
  const { h, $, S } = ctx;
  $('#title').textContent = 'Rezepte';
  const all = recipeList(S);
  const inp = h('input', { id: 'rzSearch', 'data-keep': '', type: 'search', placeholder: 'Rezept oder Zutat suchen', value: search, autocomplete: 'off' });
  const grid = h('div', { class: 'rz-grid' });
  const tagCount = {};
  all.forEach(r => (r.tags || []).forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; }));
  const topTags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  const FILTERS = [['alle', 'Alle'], ['fav', '⭐ Favoriten'], ['mealprep', '🥡 Meal Prep'], ['protein', '💪 30 g+ Eiweiß'], ['schnell', '⚡ bis 30 Min.'], ['cc', '🍲 Cooking Chef'], ['neu', '✨ Vorschläge'], ...topTags.map(t => ['#' + t, t])];
  const match = (r) => {
    if (filter === 'fav' && !r.fav) return false;
    if (filter === 'mealprep' && !r.mealPrep) return false;
    if (filter === 'protein' && !(r.protein >= 30)) return false;
    if (filter === 'schnell' && !(r.totalMinutes && r.totalMinutes <= 30)) return false;
    if (filter === 'neu' && !r.suggested) return false;
    if (filter === 'cc' && !isCC(r)) return false;
    if (filter.startsWith('#') && !(r.tags || []).includes(filter.slice(1))) return false;
    const q = search.trim().toLowerCase();
    return !q || r.title.toLowerCase().includes(q) || (r.ingredients || []).some(i => i.name.toLowerCase().includes(q)) || (r.tags || []).some(t => t.toLowerCase().includes(q));
  };
  const fill = () => {
    grid.replaceChildren();
    const list = all.filter(match).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.cooked || 0) - (a.cooked || 0) || a.title.localeCompare(b.title, 'de'));
    list.forEach(r => grid.append(recipeCard(ctx, r)));
    if (!list.length && all.length) grid.append(h('div', { class: 'muted small pad' }, 'Nichts gefunden.'));
  };
  inp.addEventListener('input', () => { search = inp.value; fill(); });
  root.append(h('div', { class: 'add-bar' }, h('span', { class: 'add-plus' }, '🔎'), inp));
  root.append(h('div', { class: 'chips scroll' }, ...FILTERS.map(([id, label]) => h('button', { class: 'chip' + (filter === id ? ' on' : ''), onclick: () => { filter = filter === id ? 'alle' : id; ctx.render(); } }, label))));
  if (!all.length) {
    root.append(h('div', { class: 'empty' }, h('div', { class: 'empty-icon' }, '📖'), h('div', {}, 'Noch keine Rezepte.'),
      h('div', { class: 'muted small' }, 'Importiere eure Lieblingsrezepte von Chefkoch, Instagram, Notion oder per Foto.')));
    root.append(importButtons(ctx));
    if (hasCC(S)) root.append(h('div', { class: 'pad' }, h('button', { class: 'btn wide', onclick: () => addCCStarter(ctx) }, '🍲 Cooking-Chef-Startsammlung hinzufügen (8 Rezepte)')));
  }
  root.append(grid); fill();
  if (all.length) root.append(h('div', { class: 'row pad rz-actions' },
    h('button', { class: 'btn', onclick: () => openIdeas(ctx) }, '✨ Neue Ideen'),
    h('button', { class: 'btn', onclick: () => openServiceSettings(ctx) }, '⚙️ KI & Vorlieben')));
  root.append(h('button', { class: 'fab', 'aria-label': 'Rezept hinzufügen', onclick: () => openImport(ctx) }, '＋'));
}

function recipeCard(ctx, r) {
  const { h } = ctx;
  return h('button', { class: 'rz-card', onclick: () => openRecipe(ctx, r.id) },
    r.image ? h('img', { src: r.image, loading: 'lazy', alt: '', onerror: (e) => e.target.replaceWith(h('div', { class: 'rz-noimg' }, recipeEmoji(r))) }) : h('div', { class: 'rz-noimg' }, recipeEmoji(r)),
    h('div', { class: 'rz-card-body' },
      h('div', { class: 'rz-card-title' }, r.fav ? '⭐ ' : '', r.title),
      h('div', { class: 'rz-card-meta' },
        r.totalMinutes ? h('span', {}, `⏱ ${fmtMinutes(r.totalMinutes)}`) : null,
        r.protein ? h('span', {}, `💪 ${r.protein} g`) : null,
        r.mealPrep ? h('span', {}, '🥡') : null,
        isCC(r) ? h('span', {}, '🍲') : null,
        r.suggested ? h('span', { class: 'rz-new' }, 'neu') : null)));
}

// ---------- Detailansicht ----------
function renderDetail(ctx, root, r) {
  const { h, $ } = ctx;
  $('#title').textContent = 'Rezept';
  let n = portions[r.id] || r.servings || 2;
  const factor = () => n / (r.servings || 1);
  const ingBox = h('div', { class: 'rz-ings' });
  const drawIngs = () => {
    ingBox.replaceChildren(); let group = null;
    for (const ing of r.ingredients || []) {
      if ((ing.group || '') !== (group || '')) { group = ing.group; if (group) ingBox.append(h('div', { class: 'rz-group' }, group)); }
      const s = scaleIng(ing, factor());
      ingBox.append(h('div', { class: 'rz-ing' }, h('span', { class: 'rz-qty' }, fmtIng(s)), h('span', {}, s.name, s.note ? h('span', { class: 'muted' }, ', ' + s.note) : null)));
    }
  };
  const nOut = h('span', { class: 'rz-n' });
  const setN = (v) => { n = Math.max(1, v); portions[r.id] = n; nOut.textContent = `${n} ${n === 1 ? 'Portion' : 'Portionen'}`; drawIngs(); };
  setN(n);

  root.append(h('div', { class: 'rz-top' },
    h('button', { class: 'link', onclick: () => { openId = null; ctx.render(); } }, '‹ Zurück'),
    h('div', {},
      h('button', { class: 'icon-btn', 'aria-label': 'Favorit', onclick: () => ctx.store.putRecipe({ id: r.id, fav: !r.fav }) }, r.fav ? '⭐' : '☆'),
      h('button', { class: 'icon-btn', 'aria-label': 'Bearbeiten', onclick: () => editRecipe(ctx, r) }, '✏️'))));
  if (r.image) root.append(h('img', { class: 'rz-hero', src: r.image, alt: '', onerror: (e) => e.target.remove() }));
  root.append(h('div', { class: 'pad' },
    h('h2', { class: 'rz-title' }, r.title),
    h('div', { class: 'chips flush' },
      r.totalMinutes ? h('span', { class: 'chip static' }, `⏱ ${fmtMinutes(r.totalMinutes)}`) : null,
      r.prepMinutes ? h('span', { class: 'chip static' }, `🔪 ${fmtMinutes(r.prepMinutes)} aktiv`) : null,
      r.protein ? h('span', { class: 'chip static' }, `💪 ${r.protein} g Eiweiß/Portion`) : null,
      r.mealPrep ? h('span', { class: 'chip static' }, `🥡 Meal Prep${r.keepsDays ? ` · ${r.keepsDays} Tage haltbar` : ''}`) : null,
      r.freezable ? h('span', { class: 'chip static' }, '❄️ einfrierbar') : null,
      isCC(r) ? h('span', { class: 'chip static' }, '🍲 Cooking Chef') : null,
      ...(r.tags || []).map(t => h('span', { class: 'chip static muted' }, t)))));
  if (r.suggested) root.append(h('div', { class: 'note pad-box small' }, '✨ KI-Vorschlag. Wenn es euch geschmeckt hat, behaltet es mit „Behalten“, sonst löschen.',
    h('div', { class: 'row' }, h('button', { class: 'btn sm primary', onclick: () => ctx.store.putRecipe({ id: r.id, suggested: false }) }, 'Behalten'),
      h('button', { class: 'btn sm', onclick: async () => { await ctx.store.deleteRecipe(r.id); openId = null; ctx.render(); } }, 'Löschen'))));

  root.append(h('div', { class: 'row pad' },
    h('button', { class: 'btn primary', onclick: () => startCooking(ctx, r, n) }, '👩‍🍳 Kochen'),
    h('button', { class: 'btn', onclick: () => planRecipe(ctx, r, n) }, '📅 Planen'),
    h('button', { class: 'btn', onclick: () => shopRecipe(ctx, r, n) }, '🛒 Einkaufen')));

  root.append(h('h3', { class: 'sec' }, 'Zutaten'),
    h('div', { class: 'stepper rz-stepper' }, h('button', { class: 'step-btn sm', onclick: () => setN(n - 1) }, '−'), nOut, h('button', { class: 'step-btn sm', onclick: () => setN(n + 1) }, '+')),
    ingBox);
  root.append(h('h3', { class: 'sec' }, 'Zubereitung'));
  const ol = h('ol', { class: 'rz-steps' });
  (r.steps || []).forEach(s => ol.append(h('li', {}, s.machine ? h('div', { class: 'rz-machine' }, '⚙️ ' + s.machine) : null, s.text)));
  root.append(ol);
  if (!isCC(r) && hasCC(ctx.S)) root.append(h('div', { class: 'pad' }, h('button', { class: 'btn wide', onclick: () => adaptForCC(ctx, r) }, '🍲 Für die Cooking Chef umschreiben')));
  if (r.notes) root.append(h('h3', { class: 'sec' }, 'Notizen'), h('p', { class: 'pad rz-notes' }, r.notes));
  if (r.source) root.append(h('p', { class: 'pad small' }, '🔗 ', h('a', { href: r.source, target: '_blank', rel: 'noopener' }, (() => { try { return new URL(r.source).hostname.replace(/^www\./, ''); } catch { return r.source; } })())));
  if (r.cooked) root.append(h('p', { class: 'pad small muted' }, `${r.cooked}× gekocht${r.lastCooked ? ', zuletzt ' + new Date(r.lastCooked).toLocaleDateString('de-DE') : ''}`));
  root.append(h('div', { style: 'height:40px' }));
}

// ---------- Bearbeiten ----------
function editRecipe(ctx, r0, { isNew = false, onSaved } = {}) {
  const { h } = ctx;
  const r = normalizeRecipe(r0 || {});
  const ta = (value, rows, ph) => { const t = h('textarea', { rows, placeholder: ph }); t.value = value; return t; };
  const title = h('input', { type: 'text', value: r.title });
  const servings = h('input', { type: 'number', inputmode: 'numeric', min: 1, value: r.servings });
  const total = h('input', { type: 'number', inputmode: 'numeric', min: 0, value: r.totalMinutes || '', placeholder: 'Min.' });
  const protein = h('input', { type: 'number', inputmode: 'numeric', min: 0, value: r.protein || '', placeholder: 'g' });
  const tags = h('input', { type: 'text', value: (r.tags || []).join(', '), placeholder: 'z. B. Hähnchen, Schnell, Ofen' });
  const ings = ta((r.ingredients || []).map(i => (i.group ? `[${i.group}] ` : '') + ingLine(i)).join('\n'), 8, 'Eine Zutat pro Zeile, z. B. 500 g Hähnchenbrust');
  const steps = ta((r.steps || []).map(stepToText).join('\n\n'), 10, 'Schritte durch Leerzeile trennen. Maschinen-Einstellung als eigene Zeile mit ⚙️ davor.');
  const cc = h('input', { type: 'checkbox', checked: isCC(r) });
  const notes = ta(r.notes || '', 3, 'Tipps, Varianten …');
  const source = h('input', { type: 'url', value: r.source || '', placeholder: 'https://…' });
  const mp = h('input', { type: 'checkbox', checked: r.mealPrep });
  const keeps = h('input', { type: 'number', inputmode: 'numeric', min: 1, value: r.keepsDays || '', placeholder: 'Tage' });
  const frz = h('input', { type: 'checkbox', checked: r.freezable });
  let image = r.image || '';
  const imgPrev = h('div', { class: 'rz-img-edit' });
  const drawImg = () => imgPrev.replaceChildren(image ? h('img', { src: image, alt: '' }) : h('span', { class: 'muted small' }, 'Kein Bild'),
    h('label', { class: 'btn sm' }, '📷 Bild', h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; image = (await shrinkImage(f, 720, 0.72)).dataUrl; drawImg(); } })),
    image ? h('button', { class: 'btn sm', onclick: () => { image = ''; drawImg(); } }, 'Entfernen') : null);
  drawImg();

  const save = async () => {
    const ingredients = ings.value.split('\n').map(l => { const g = l.match(/^\s*\[([^\]]+)\]\s*/); const i = parseIngredient(g ? l.slice(g[0].length) : l); if (i && g) i.group = g[1]; return i; }).filter(Boolean);
    const old = r0?.steps || [];
    const stepList = steps.value.split(/\n\s*\n/).map(p => textToStep(p.trim())).filter(st => st.text)
      .map(st => ({ ...st, ...(old.find(o => o.text === st.text)?.timer ? { timer: old.find(o => o.text === st.text).timer } : {}) }));
    const data = normalizeRecipe({
      ...r, title: title.value, servings: +servings.value || 2, totalMinutes: +total.value || null, protein: +protein.value || null,
      tags: tags.value.split(',').map(s => s.trim()), ingredients, steps: stepList, notes: notes.value.trim(), source: source.value.trim(),
      mealPrep: mp.checked, keepsDays: +keeps.value || null, freezable: frz.checked, image, device: cc.checked ? 'cookingchef' : '',
    });
    const id = r0?.id || ctx.newId();
    await ctx.store.putRecipe({ ...data, id, updatedAt: Date.now(), ...(r0?.id ? {} : { createdAt: Date.now(), by: ctx.me(), suggested: !!r0?.suggested }) });
    ctx.closeSheet(); ctx.toast(isNew ? 'Rezept gespeichert' : 'Gespeichert');
    if (onSaved) onSaved(id); else openRecipe(ctx, id);
  };
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, isNew ? 'Neues Rezept' : 'Rezept bearbeiten'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('label', {}, 'Titel', title),
    h('div', { class: 'row' }, h('label', { class: 'grow' }, 'Portionen', servings), h('label', { class: 'grow' }, 'Gesamtzeit', total), h('label', { class: 'grow' }, 'Eiweiß/Portion', protein)),
    h('label', {}, 'Schlagwörter', tags),
    h('div', { class: 'rz-mp' },
      h('label', { class: 'switch' }, mp, '🥡 Meal Prep geeignet'),
      h('label', { class: 'grow' }, 'Haltbar im Kühlschrank', keeps),
      h('label', { class: 'switch' }, frz, '❄️ einfrierbar'),
      h('label', { class: 'switch' }, cc, '🍲 mit Cooking Chef')),
    h('label', {}, 'Zutaten', ings),
    h('label', {}, 'Zubereitung', steps),
    h('label', {}, 'Notizen', notes),
    h('label', {}, 'Bild', imgPrev),
    h('label', {}, 'Quelle', source),
    h('div', { class: 'row' },
      !isNew && r0?.id ? h('button', { class: 'btn danger', onclick: async () => { if (!confirm('Rezept löschen?')) return; await ctx.store.deleteRecipe(r0.id); openId = null; ctx.closeSheet(); ctx.toast('Gelöscht'); } }, 'Löschen') : null,
      h('button', { class: 'btn primary', onclick: save }, 'Speichern'))));
}

// ---------- Bilder verkleinern ----------
function shrinkImage(file, max = 1600, q = 0.85) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', q);
      resolve({ dataUrl, data: dataUrl.split(',')[1], mediaType: 'image/jpeg' });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild konnte nicht gelesen werden')); };
    img.src = url;
  });
}

// ---------- Rezept-Dienst (Import & KI) ----------
async function callService(ctx, path, body) {
  const sv = service(ctx.S);
  if (!sv.url || !sv.key) throw new Error('NOSERVICE');
  if (!navigator.onLine) throw new Error('Dafür braucht es Internet.');
  const r = await fetch(sv.url.replace(/\/$/, '') + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Key': sv.key }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || `Fehler ${r.status}`);
  return d;
}
const serviceMissing = (ctx) => ctx.h('div', { class: 'note small' }, 'Für Links, Fotos und KI-Vorschläge muss einmal der Rezept-Dienst eingerichtet werden (Anleitung in REZEPTE.md). ',
  ctx.h('button', { class: 'link', onclick: () => openServiceSettings(ctx) }, 'Jetzt eintragen'));

function openServiceSettings(ctx) {
  const { h, S } = ctx;
  const sv = service(S);
  const url = h('input', { type: 'url', value: sv.url || '', placeholder: 'https://familie-rezepte.<name>.workers.dev' });
  const key = h('input', { type: 'text', value: sv.key || '', placeholder: 'App-Schlüssel', autocomplete: 'off' });
  const pref = h('textarea', { rows: 6 }); pref.value = prefs(S);
  const status = h('div', { class: 'small muted' });
  const ccBox = h('input', { type: 'checkbox', checked: hasCC(S) });
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, 'KI & Vorlieben'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('h3', {}, '🍽️ Was ihr gerne esst'),
    h('p', { class: 'small muted' }, 'Danach richten sich Wochenplan und neue Rezeptideen. Eure gespeicherten Rezepte und wie oft ihr sie kocht, fließen automatisch mit ein.'),
    pref,
    h('label', { class: 'switch' }, ccBox, '🍲 Wir haben eine Kenwood Cooking Chef XL (Sally’s Edition)'),
    h('p', { class: 'small muted' }, 'Dann schlägt die KI auch Rezepte mit Maschinen-Einstellungen vor und kann vorhandene Rezepte umschreiben.'),
    h('button', { class: 'btn sm', onclick: () => { ctx.closeSheet(); addCCStarter(ctx); } }, '🍲 Startsammlung mit bewährten Cooking-Chef-Rezepten laden'),
    h('h3', {}, '🤖 Rezept-Dienst'),
    h('p', { class: 'small muted' }, 'Wird für Links, Fotos, Instagram und KI-Vorschläge gebraucht. Gilt für alle Geräte im Haushalt.'),
    h('label', {}, 'Adresse', url), h('label', {}, 'App-Schlüssel', key), status,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => {
        status.textContent = 'Prüfe…';
        try { const r = await fetch(url.value.trim().replace(/\/$/, '') + '/'); const d = await r.json(); status.textContent = d.ok ? (d.ai ? '✅ Dienst erreichbar, KI bereit' : '⚠️ Dienst erreichbar, aber ANTHROPIC_API_KEY fehlt') : '❌ Antwort unerwartet'; }
        catch (e) { status.textContent = '❌ Nicht erreichbar: ' + e.message; }
      } }, 'Testen'),
      h('button', { class: 'btn primary', onclick: async () => {
        await ctx.store.setMeta('recipeService', { url: url.value.trim(), key: key.value.trim() });
        await ctx.store.setMeta('foodPrefs', pref.value.trim());
        await ctx.store.setMeta('kitchen', { cookingChef: ccBox.checked });
        ctx.closeSheet(); ctx.toast('Gespeichert');
      } }, 'Speichern'))));
}

// ---------- Import ----------
function importButtons(ctx) {
  const { h } = ctx;
  return h('div', { class: 'rz-import-grid' },
    h('button', { class: 'rz-import', onclick: () => openImport(ctx, 'link') }, h('span', {}, '🔗'), 'Link', h('small', {}, 'Chefkoch, Instagram, Blogs')),
    h('button', { class: 'rz-import', onclick: () => openImport(ctx, 'foto') }, h('span', {}, '📷'), 'Foto', h('small', {}, 'Kochbuch, Screenshot')),
    h('button', { class: 'rz-import', onclick: () => openImport(ctx, 'text') }, h('span', {}, '📝'), 'Text', h('small', {}, 'kopiertes Rezept')),
    h('button', { class: 'rz-import', onclick: () => openImport(ctx, 'notion') }, h('span', {}, '📓'), 'Notion', h('small', {}, 'Export-Datei')),
    h('button', { class: 'rz-import', onclick: () => editRecipe(ctx, null, { isNew: true }) }, h('span', {}, '✍️'), 'Selbst', h('small', {}, 'eintippen')));
}

export function openImport(ctx, mode = null, prefill = '') {
  const { h } = ctx;
  const body = h('div', {});
  const status = h('div', { class: 'small rz-status' });
  const busy = (msg) => { status.className = 'small rz-status busy'; status.textContent = msg; };
  const fail = (e) => { status.className = 'small rz-status err'; if (e.message === 'NOSERVICE') { status.replaceChildren(serviceMissing(ctx)); } else status.textContent = '⚠️ ' + e.message; };
  const done = (recipe) => { ctx.closeSheet(); editRecipe(ctx, recipe, { isNew: true }); };

  const draw = () => {
    body.replaceChildren();
    if (!mode) { body.append(h('p', { class: 'small muted' }, 'Wie möchtest du das Rezept hinzufügen?'), importButtons(ctx)); return; }
    if (mode === 'link') {
      const inp = h('input', { type: 'url', placeholder: 'Link zu Chefkoch, Instagram-Reel, TikTok, Blog …', value: prefill });
      const go = async () => {
        const u = inp.value.trim(); if (!u) return;
        busy(/instagram|tiktok/.test(u) ? '🤖 Lese den Beitrag und schreibe das Rezept… (kann 20–40 Sekunden dauern)' : 'Lade das Rezept…');
        try { const d = await callService(ctx, '/import', { url: u }); done(d.recipe); } catch (e) { fail(e); }
      };
      body.append(h('p', { class: 'small muted' }, 'In Instagram/TikTok: Teilen ➝ „Link kopieren“, dann hier einfügen. Steht das Rezept nur im Video und nicht in der Beschreibung, nimm lieber einen Screenshot.'),
        h('div', { class: 'row' }, inp, h('button', { class: 'btn sm', onclick: async () => { try { inp.value = (await navigator.clipboard.readText()).trim(); } catch { ctx.toast('Zum Einfügen ins Feld tippen und „Einsetzen“ wählen'); } } }, '📋')),
        h('button', { class: 'btn primary wide', onclick: go }, 'Rezept holen'));
      setTimeout(() => inp.focus(), 50);
    }
    if (mode === 'foto') {
      const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden' });
      const hint = h('input', { type: 'text', placeholder: 'optional: Hinweis, z. B. „nur das linke Rezept“' });
      pick.addEventListener('change', async () => {
        const files = [...pick.files].slice(0, 6); if (!files.length) return;
        busy(`🤖 Lese ${files.length > 1 ? files.length + ' Bilder' : 'das Bild'}… (etwa 20–40 Sekunden)`);
        try {
          const images = await Promise.all(files.map(f => shrinkImage(f, 1600, 0.85)));
          const d = await callService(ctx, '/import', { images: images.map(i => ({ data: i.data, mediaType: i.mediaType })), text: hint.value.trim() });
          done(d.recipe);
        } catch (e) { fail(e); }
      });
      body.append(h('p', { class: 'small muted' }, 'Fotografiere eine Kochbuchseite oder wähle Screenshots (z. B. aus einem Reel). Mehrere Bilder gehören zu einem Rezept.'),
        hint, h('button', { class: 'btn primary wide', onclick: () => pick.click() }, '📷 Foto aufnehmen oder auswählen'), pick,
        h('p', { class: 'small muted' }, 'Ohne Internet: auf dem iPhone im Foto lange auf den Text drücken ➝ „Kopieren“ und unter „Text“ einfügen.'));
    }
    if (mode === 'text') {
      const t = h('textarea', { rows: 10, placeholder: 'Rezept hier einfügen (Titel, Zutaten, Zubereitung) …' }); t.value = prefill;
      body.append(t, h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => { if (t.value.trim()) done(parseRecipeText(t.value)); } }, 'Übernehmen'),
        h('button', { class: 'btn primary', onclick: async () => {
          if (!t.value.trim()) return; busy('🤖 Ordne das Rezept…');
          try { const d = await callService(ctx, '/import', { text: t.value }); done(d.recipe); } catch (e) { if (e.message === 'NOSERVICE') done(parseRecipeText(t.value)); else fail(e); }
        } }, '🤖 Mit KI ordnen')),
      h('p', { class: 'small muted' }, '„Übernehmen“ funktioniert auch offline. „Mit KI ordnen“ teilt lange Texte in kurze Schritte, ergänzt Timer und schätzt das Eiweiß.'));
    }
    if (mode === 'notion') {
      const pick = h('input', { type: 'file', accept: '.zip,.md,.html,.htm,.txt', multiple: true, class: 'hidden' });
      const list = h('div', {});
      pick.addEventListener('change', async () => {
        busy('Lese Export…');
        try {
          const { recipesFromFiles } = await import('./notion-import.js');
          const found = await recipesFromFiles([...pick.files], busy);
          status.textContent = '';
          if (!found.length) { fail(new Error('Keine Rezepte gefunden. Exportiere in Notion als „Markdown & CSV“ mit Unterseiten.')); return; }
          const sel = new Set(found.map((_, i) => i));
          list.replaceChildren(h('p', { class: 'small' }, `${found.length} Rezepte gefunden:`),
            ...found.map((r, i) => h('label', { class: 'switch rz-pick' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => e.target.checked ? sel.add(i) : sel.delete(i) }),
              h('span', {}, r.title, h('span', { class: 'muted small' }, ` · ${r.ingredients.length} Zutaten · ${r.steps.length} Schritte`)))),
            h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'rzAi' }), '🤖 mit KI nachbearbeiten (Schritte, Timer, Eiweiß)'),
            h('button', { class: 'btn primary wide', onclick: async () => {
              const ai = document.getElementById('rzAi').checked; let n = 0;
              for (const i of sel) {
                let r = found[i]; busy(`Importiere ${++n}/${sel.size}: ${r.title}`);
                if (ai) { try { r = (await callService(ctx, '/import', { text: `# ${r.title}\n${r._raw}` })).recipe; } catch (e) { if (e.message === 'NOSERVICE') { fail(e); return; } } }
                const { _raw, _file, ...clean } = r;
                await ctx.store.putRecipe({ ...normalizeRecipe(clean), id: ctx.newId(), createdAt: Date.now(), by: ctx.me(), source: clean.source || 'Notion' });
              }
              ctx.closeSheet(); ctx.toast(`${n} Rezepte importiert`);
            } }, 'Importieren'));
        } catch (e) { fail(e); }
      });
      body.append(h('p', { class: 'small muted' }, 'In Notion: bei der Rezepte-Seite oben rechts ··· ➝ Exportieren ➝ „Markdown & CSV“, „Unterseiten einschließen“ an. Die ZIP-Datei hier auswählen.'),
        h('button', { class: 'btn primary wide', onclick: () => pick.click() }, '📓 Export-Datei wählen'), pick, list);
    }
  };
  draw();
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' },
      h('h2', {}, mode ? { link: '🔗 Aus Link', foto: '📷 Aus Foto', text: '📝 Aus Text', notion: '📓 Aus Notion' }[mode] : 'Rezept hinzufügen'),
      h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    body, status));
}

// ---------- Kochmodus ----------
const TIMER_KEY = 'rz-timers';
let timers = JSON.parse(localStorage.getItem(TIMER_KEY) || '[]');
let tickT = null; let audio = null; let ringing = false; let wake = null;
const saveTimers = () => localStorage.setItem(TIMER_KEY, JSON.stringify(timers));

function beep() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audio.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = audio.createOscillator(); const g = audio.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.0001, t0 + i * 0.35); g.gain.exponentialRampToValueAtTime(0.5, t0 + i * 0.35 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.35 + 0.25);
      o.start(t0 + i * 0.35); o.stop(t0 + i * 0.35 + 0.3);
    }
  } catch { /* ohne Ton */ }
  navigator.vibrate?.([300, 150, 300]);
}
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* egal */ } }

function startTimer(label, seconds, recipeTitle) {
  unlockAudio();
  timers.push({ id: Date.now().toString(36), label, end: Date.now() + seconds * 1000, total: seconds, recipe: recipeTitle });
  saveTimers(); ensureTick();
}
function ensureTick() {
  if (tickT || !timers.length) return;
  tickT = setInterval(tick, 500); tick();
}
function tick() {
  if (!timers.length) { clearInterval(tickT); tickT = null; document.querySelectorAll('.rz-timerbar, .rz-pill').forEach(e => e.replaceChildren()); document.querySelector('.rz-pill')?.remove(); return; }
  const now = Date.now(); let anyDone = false;
  document.querySelectorAll('[data-timer]').forEach(el => {
    const t = timers.find(x => x.id === el.dataset.timer); if (!t) return;
    const left = (t.end - now) / 1000;
    el.querySelector('.t-left').textContent = left > 0 ? fmtDuration(left) : 'fertig!';
    el.classList.toggle('done', left <= 0);
  });
  for (const t of timers) if (t.end <= now) anyDone = true;
  if (anyDone && !ringing) { ringing = true; beep(); setTimeout(() => { ringing = false; }, 2500); }
  drawTimerBars();
}
function drawTimerBars() {
  document.querySelectorAll('.rz-timerbar').forEach(bar => {
    const ids = [...bar.querySelectorAll('[data-timer]')].map(e => e.dataset.timer).join();
    if (ids === timers.map(t => t.id).join()) return;
    bar.replaceChildren(...timers.map(t => timerChip(t)));
  });
}
function timerChip(t) {
  const el = document.createElement('button'); el.className = 'rz-timer'; el.dataset.timer = t.id;
  el.innerHTML = '<span class="t-icon">⏱</span><span class="t-label"></span><span class="t-left"></span><span class="t-x">✕</span>';
  el.querySelector('.t-label').textContent = t.label;
  el.addEventListener('click', () => { timers = timers.filter(x => x.id !== t.id); saveTimers(); drawTimerBars(); tick(); });
  return el;
}
function renderTimerPill(ctx) {
  document.querySelector('.rz-pill')?.remove();
  if (!timers.length || document.getElementById('cook')) return;
  const pill = ctx.h('div', { class: 'rz-pill rz-timerbar' }); document.body.append(pill); drawTimerBars(); ensureTick();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && timers.length) { ensureTick(); tick(); } });
if (timers.length) setTimeout(ensureTick, 500);

async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) { wake = await navigator.wakeLock.request('screen'); }
    else if (!on && wake) { await wake.release(); wake = null; }
  } catch { /* nicht unterstützt */ }
}

export function startCooking(ctx, r, n = r.servings) {
  const { h } = ctx;
  unlockAudio(); keepAwake(true);
  document.querySelector('.rz-pill')?.remove();
  const factor = n / (r.servings || 1);
  const ings = (r.ingredients || []).map(i => scaleIng(i, factor));
  const steps = r.steps || [];
  const checked = new Set();
  let i = 0; // 0 = Zutaten bereitlegen
  const total = steps.length + 1;
  const ov = h('div', { id: 'cook', class: 'cook' });
  const close = () => { ov.remove(); keepAwake(false); document.removeEventListener('visibilitychange', rewake); ctx.render(); };
  const rewake = () => { if (!document.hidden && document.getElementById('cook')) keepAwake(true); };
  document.addEventListener('visibilitychange', rewake);

  const draw = () => {
    ov.replaceChildren();
    const head = h('div', { class: 'cook-head' },
      h('button', { class: 'icon-btn', 'aria-label': 'Schließen', onclick: close }, '✕'),
      h('div', { class: 'cook-title' }, r.title, h('div', { class: 'muted small' }, `${n} Portionen`)),
      h('div', { class: 'cook-count' }, i === 0 ? 'Vorbereiten' : `${i}/${steps.length}`));
    const prog = h('div', { class: 'cook-prog' }, h('div', { style: `width:${(i / Math.max(1, total - 1)) * 100}%` }));
    const bar = h('div', { class: 'rz-timerbar' });
    let main;
    if (i === 0) {
      main = h('div', { class: 'cook-body' }, h('div', { class: 'cook-label' }, 'Zutaten bereitlegen'),
        h('div', { class: 'cook-ings' }, ...ings.map((ing, k) => h('button', { class: 'cook-ing' + (checked.has(k) ? ' on' : ''), onclick: (e) => { checked.has(k) ? checked.delete(k) : checked.add(k); e.currentTarget.classList.toggle('on'); } },
          h('span', { class: 'ci-box' }, '✓'), h('span', { class: 'rz-qty' }, fmtIng(ing)), h('span', {}, ing.name, ing.note ? h('span', { class: 'muted' }, ', ' + ing.note) : null)))));
    } else if (i <= steps.length) {
      const s = steps[i - 1];
      const found = [...findTimers(s.machine || ''), ...findTimers(s.text)].filter((t, k, a) => a.findIndex(x => x.seconds === t.seconds) === k);
      const tList = s.timer && !found.some(t => t.seconds === s.timer) ? [{ label: fmtMinutes(Math.round(s.timer / 60)), seconds: s.timer }, ...found] : found;
      const used = ingredientsInStep(s.text, ings);
      main = h('div', { class: 'cook-body' },
        h('div', { class: 'cook-label' }, `Schritt ${i}`),
        s.machine ? h('div', { class: 'cook-machine' }, h('span', {}, '🍲'), s.machine) : null,
        h('div', { class: 'cook-text' }, s.text),
        used.length ? h('div', { class: 'cook-used' }, ...used.map(u => h('span', { class: 'chip static' }, [fmtIng(u), u.name].filter(Boolean).join(' ')))) : null,
        tList.length ? h('div', { class: 'cook-timers' }, ...tList.map(t => h('button', { class: 'btn primary', onclick: () => { startTimer(`${t.label} · Schritt ${i}`, t.seconds, r.title); ctx.toast('Timer läuft'); } },
          `⏱ ${fmtDuration(t.seconds)} starten`, t.secondsMax ? h('span', { class: 'small' }, ` (${t.label})`) : null))) : null);
    } else {
      main = h('div', { class: 'cook-body center' }, h('div', { class: 'cook-done' }, '🎉'), h('div', { class: 'cook-text' }, 'Fertig! Guten Appetit.'),
        r.mealPrep ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, '🥡 Vorgekochte Portionen festhalten'), stockForm(ctx, r, n, close)) : null,
        h('button', { class: 'btn primary wide', onclick: () => { ctx.store.putRecipe({ id: r.id, cooked: (r.cooked || 0) + 1, lastCooked: Date.now() }); close(); } }, 'Als gekocht markieren'));
    }
    const nav = h('div', { class: 'cook-nav' },
      h('button', { class: 'btn', disabled: i === 0, onclick: () => { i--; draw(); } }, '‹ Zurück'),
      i <= steps.length ? h('button', { class: 'btn primary', onclick: () => { i++; draw(); } }, i === 0 ? 'Los geht’s ›' : i === steps.length ? 'Fertig ›' : 'Weiter ›') : null);
    ov.append(head, prog, bar, main, nav);
    drawTimerBars(); tick();
  };
  // Wischen
  let x0 = null;
  ov.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  ov.addEventListener('touchend', (e) => {
    if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) < 70) return;
    if (dx < 0 && i <= steps.length) { i++; draw(); } else if (dx > 0 && i > 0) { i--; draw(); }
  });
  document.body.append(ov); draw(); ensureTick();
}

// ---------- Meal Prep ----------
function stockForm(ctx, r, n, after) {
  const { h } = ctx;
  let where = r.freezable ? 'tk' : 'kuehl';
  const num = h('input', { type: 'number', inputmode: 'numeric', min: 1, value: Math.max(1, n - 2) });
  const w = h('div', { class: 'chips flush' });
  const drawW = () => w.replaceChildren(...[['kuehl', '🧊 Kühlschrank'], ['tk', '❄️ Tiefkühler']].map(([id, l]) => h('button', { class: 'chip' + (where === id ? ' on' : ''), onclick: () => { where = id; drawW(); } }, l)));
  drawW();
  return h('div', {}, h('label', {}, 'Portionen übrig', num), w,
    h('button', { class: 'btn wide', onclick: async () => {
      await ctx.store.putMeal({ id: ctx.newId(), kind: 'stock', recipeId: r.id, title: r.title, portions: +num.value || 1, where, cookedAt: today(), keepsDays: where === 'tk' ? 90 : (r.keepsDays || 3) });
      ctx.store.putRecipe({ id: r.id, cooked: (r.cooked || 0) + 1, lastCooked: Date.now() });
      ctx.toast('Im Vorrat gespeichert'); after?.();
    } }, 'In den Vorrat'));
}

function renderMealPrep(ctx, root) {
  const { h, S } = ctx;
  ctx.$('#title').textContent = 'Meal Prep';
  const stock = stockOf(S).sort((a, b) => addDays(a.cookedAt, a.keepsDays).localeCompare(addDays(b.cookedAt, b.keepsDays)));
  root.append(h('h3', { class: 'sec' }, '🥡 Vorgekocht im Vorrat'));
  if (!stock.length) root.append(h('p', { class: 'small muted pad' }, 'Noch nichts vorgekocht. Nach dem Kochen eines Meal-Prep-Rezepts könnt ihr übrige Portionen hier festhalten.'));
  const box = h('div', { class: 'agenda' });
  for (const s of stock) {
    const until = addDays(s.cookedAt, s.keepsDays || 3);
    const daysLeft = Math.round((parseYmd(until) - parseYmd(today())) / 864e5);
    box.append(h('div', { class: 'rz-stock' + (daysLeft < 0 ? ' bad' : daysLeft <= 1 ? ' warn' : '') },
      h('div', { class: 'rz-stock-main', onclick: () => s.recipeId && openRecipe(ctx, s.recipeId) },
        h('div', { class: 'ev-title' }, `${s.where === 'tk' ? '❄️' : '🧊'} ${s.title}`),
        h('div', { class: 'ev-sub' }, `gekocht ${shortDay(s.cookedAt)} · ${daysLeft < 0 ? 'abgelaufen' : daysLeft === 0 ? 'heute essen' : `noch ${daysLeft} ${daysLeft === 1 ? 'Tag' : 'Tage'}`}`)),
      h('div', { class: 'rz-stock-n' },
        h('button', { class: 'icon-btn sm', onclick: () => s.portions <= 1 ? ctx.store.deleteMeal(s.id) : ctx.store.putMeal({ id: s.id, portions: s.portions - 1 }) }, '−'),
        h('b', {}, s.portions),
        h('button', { class: 'icon-btn sm', onclick: () => ctx.store.putMeal({ id: s.id, portions: s.portions + 1 }) }, '+'))));
  }
  root.append(box);
  root.append(h('h3', { class: 'sec' }, 'Meal-Prep-Rezepte'));
  const grid = h('div', { class: 'rz-grid' });
  const mp = recipeList(S).filter(r => r.mealPrep).sort((a, b) => (b.protein || 0) - (a.protein || 0));
  mp.forEach(r => grid.append(recipeCard(ctx, r)));
  if (!mp.length) root.append(h('p', { class: 'small muted pad' }, 'Markiert Rezepte beim Bearbeiten als „Meal Prep geeignet“, dann erscheinen sie hier.'));
  root.append(grid);
  root.append(h('div', { class: 'row pad rz-actions' },
    h('button', { class: 'btn', onclick: () => { view = 'plan'; localStorage.setItem('rz-view', view); ctx.render(); openAiPlan(ctx); } }, '✨ Prep planen'),
    h('button', { class: 'btn', onclick: () => openIdeas(ctx, 'Meal-Prep-Gerichte, die 3–4 Tage im Kühlschrank halten oder sich einfrieren lassen') }, '💡 Prep-Ideen')));
}

// ---------- Wochenplan ----------
function renderPlan(ctx, root) {
  const { h, S } = ctx;
  week ||= weekStart(today());
  ctx.$('#title').textContent = 'Wochenplan';
  const days = [...Array(7)].map((_, k) => addDays(week, k));
  const meals = plannedMeals(S).filter(m => m.date >= week && m.date <= days[6]);
  root.append(h('div', { class: 'month-head' },
    h('button', { class: 'icon-btn', onclick: () => { week = addDays(week, -7); ctx.render(); } }, '‹'),
    h('b', {}, `KW ${isoWeek(week)} · ${shortDay(week)} – ${shortDay(days[6])}`),
    h('button', { class: 'icon-btn', onclick: () => { week = addDays(week, 7); ctx.render(); } }, '›')));
  root.append(h('div', { class: 'row pad' },
    h('button', { class: 'btn primary', onclick: () => openAiPlan(ctx) }, '✨ Woche planen'),
    h('button', { class: 'btn', onclick: () => openShopping(ctx, meals) }, `🛒 Einkaufen${meals.some(m => m.recipeId && !m.leftoverOf && !m.shopped) ? ' •' : ''}`)));
  const box = h('div', { class: 'agenda' });
  for (const d of days) {
    const dm = meals.filter(m => m.date === d).sort((a, b) => (a.slot === 'mittag' ? 0 : 1) - (b.slot === 'mittag' ? 0 : 1));
    box.append(h('div', { class: 'day-head' + (d === today() ? ' today' : '') }, dayLabel(d),
      h('button', { class: 'link rz-add', onclick: () => addMeal(ctx, d) }, '＋')));
    if (!dm.length) box.append(h('button', { class: 'rz-meal empty', onclick: () => addMeal(ctx, d) }, h('span', { class: 'muted small' }, 'Noch nichts geplant')));
    for (const m of dm) box.append(mealRow(ctx, m));
  }
  root.append(box);
  const prot = meals.filter(m => m.recipeId).map(m => S.recipes?.[m.recipeId]?.protein).filter(Boolean);
  if (prot.length) root.append(h('p', { class: 'small muted center' }, `💪 Ø ${Math.round(prot.reduce((a, b) => a + b, 0) / prot.length)} g Eiweiß pro Portion diese Woche`));
  if (S.meta?.lastPlan?.week === week && S.meta.lastPlan.reuse?.length) root.append(h('div', { class: 'card' }, h('div', { class: 'card-head' }, '♻️ Zutaten aufbrauchen'), ...S.meta.lastPlan.reuse.map(t => h('div', { class: 'small' }, '• ' + t))));
  root.append(h('div', { style: 'height:60px' }));
}

function mealRow(ctx, m) {
  const { h, S } = ctx;
  const r = m.recipeId ? S.recipes?.[m.recipeId] : null;
  const src = m.leftoverOf ? S.meals?.[m.leftoverOf] : null;
  return h('button', { class: 'rz-meal', onclick: () => mealMenu(ctx, m) },
    h('span', { class: 'rz-meal-emoji' }, r ? recipeEmoji(r) : '🍽️'),
    h('span', { class: 'ev-main' },
      h('span', { class: 'ev-title' }, m.title || r?.title || '?'),
      h('span', { class: 'ev-sub' }, [SLOTS[m.slot] || '', m.leftoverOf ? `♻️ Meal Prep von ${src ? shortDay(src.date) : 'vorher'}` : `${m.servings || r?.servings || ''} Port.`,
        m.prep ? '🥡 vorkochen' : '', r?.protein ? `💪 ${r.protein} g` : '', m.shopped ? '🛒 ✓' : '', m.why || ''].filter(Boolean).join(' · '))));
}

function mealMenu(ctx, m) {
  const { h, S } = ctx;
  const r = m.recipeId ? S.recipes?.[m.recipeId] : null;
  const moveSel = h('select', {}, ...[...Array(14)].map((_, k) => addDays(week, k - 3)).map(d => h('option', { value: d, selected: d === m.date }, dayLabel(d))));
  moveSel.addEventListener('change', () => ctx.store.putMeal({ id: m.id, date: moveSel.value }));
  const slotSel = h('select', {}, ...Object.entries(SLOTS).map(([k, v]) => h('option', { value: k, selected: k === m.slot }, v)));
  slotSel.addEventListener('change', () => ctx.store.putMeal({ id: m.id, slot: slotSel.value }));
  ctx.openSheet(h('div', {},
    h('div', { class: 'row space' }, h('h2', {}, m.title || r?.title), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('div', { class: 'row' },
      r ? h('button', { class: 'btn', onclick: () => { ctx.closeSheet(); openRecipe(ctx, r.id); } }, '📖 Rezept') : null,
      r && !m.leftoverOf ? h('button', { class: 'btn primary', onclick: () => { ctx.closeSheet(); startCooking(ctx, r, m.servings || r.servings); } }, '👩‍🍳 Kochen') : null),
    h('label', {}, 'Tag', moveSel), h('label', {}, 'Mahlzeit', slotSel),
    !m.leftoverOf && r ? h('label', {}, 'Portionen', (() => { const i = h('input', { type: 'number', min: 1, value: m.servings || r.servings }); i.addEventListener('change', () => ctx.store.putMeal({ id: m.id, servings: +i.value || 1 })); return i; })()) : null,
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: async () => {
      // Meal-Prep-Reste hängen am Kochtag
      for (const x of plannedMeals(S).filter(x => x.leftoverOf === m.id)) await ctx.store.deleteMeal(x.id);
      await ctx.store.deleteMeal(m.id); ctx.closeSheet();
    } }, 'Aus dem Plan nehmen'))));
}

function planRecipe(ctx, r, n) { week ||= weekStart(today()); addMeal(ctx, today(), r, n); }

function addMeal(ctx, date, preset = null, presetN = null) {
  const { h, S } = ctx;
  let recipe = preset; let slot = 'abend'; let q = '';
  const free = h('input', { type: 'text', placeholder: 'oder frei eintragen, z. B. „Pizza bestellen“' });
  const list = h('div', { class: 'rz-pick-list' });
  const servings = h('input', { type: 'number', min: 1, value: presetN || preset?.servings || 2 });
  const extra = new Set();
  const extraBox = h('div', {});
  const slotBox = h('div', { class: 'chips flush' });
  const drawSlots = () => slotBox.replaceChildren(...Object.entries(SLOTS).map(([k, v]) => h('button', { class: 'chip' + (slot === k ? ' on' : ''), onclick: () => { slot = k; drawSlots(); } }, v)));
  drawSlots();
  const drawExtra = () => {
    extraBox.replaceChildren();
    if (!recipe?.mealPrep) return;
    const next = [...Array(4)].map((_, k) => addDays(date, k + 1));
    extraBox.append(h('h3', {}, '🥡 Meal Prep: auch essen am'),
      h('div', { class: 'chips flush' }, ...next.map(d => h('button', { class: 'chip' + (extra.has(d) ? ' on' : ''), onclick: () => { extra.has(d) ? extra.delete(d) : extra.add(d); drawExtra(); } }, shortDay(d)))),
      h('p', { class: 'small muted' }, extra.size ? `Es wird für ${(+servings.value || 2) * (1 + extra.size)} Portionen gekocht und eingekauft.` : 'Tage antippen, an denen es Reste gibt.'));
  };
  const drawList = () => {
    list.replaceChildren();
    const rs = recipeList(S).filter(r => !q || r.title.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.cooked || 0) - (a.cooked || 0)).slice(0, 30);
    rs.forEach(r => list.append(h('button', { class: 'rz-pick-row' + (recipe?.id === r.id ? ' on' : ''), onclick: () => { recipe = r; servings.value = r.servings || 2; drawList(); drawExtra(); } },
      recipeEmoji(r), ' ', r.title, r.mealPrep ? ' 🥡' : '', r.protein ? h('span', { class: 'muted small' }, ` · ${r.protein} g`) : null)));
  };
  const search = h('input', { type: 'search', placeholder: 'Rezept suchen' });
  search.addEventListener('input', () => { q = search.value; drawList(); });
  servings.addEventListener('input', drawExtra);
  drawList(); drawExtra();
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, dayLabel(date)), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    slotBox, search, list, free,
    h('label', {}, 'Portionen pro Mahlzeit', servings), extraBox,
    h('button', { class: 'btn primary wide', onclick: async () => {
      const n = +servings.value || 2;
      if (!recipe && !free.value.trim()) return ctx.toast('Rezept wählen oder etwas eintragen');
      const id = ctx.newId();
      await ctx.store.putMeal({ id, kind: 'meal', date, slot, recipeId: recipe?.id || '', title: recipe ? recipe.title : free.value.trim(), servings: n * (1 + extra.size), ...(extra.size ? { prep: true } : {}), by: ctx.me(), createdAt: Date.now() });
      for (const d of extra) await ctx.store.putMeal({ id: ctx.newId(), kind: 'meal', date: d, slot, recipeId: recipe.id, title: recipe.title, servings: n, leftoverOf: id, createdAt: Date.now() });
      ctx.closeSheet(); if (openId) { openId = null; view = 'plan'; localStorage.setItem('rz-view', view); week = weekStart(date); ctx.render(); }
      ctx.toast('Eingeplant');
    } }, 'Einplanen')));
}

// ---------- Einkaufen ----------
function shopRecipe(ctx, r, n) {
  const fake = [{ recipeId: r.id, servings: n }];
  openShopping(ctx, fake, { title: r.title, single: true });
}

function openShopping(ctx, meals, { title = 'Zutaten für die Woche', single = false } = {}) {
  const { h, S } = ctx;
  let includeShopped = false;
  const pantry = new Set([...(S.meta?.pantry || DEFAULT_PANTRY)].map(ingKey));
  const savedList = localStorage.getItem('rz-list') || 'lebensmittel';
  const listSel = h('select', {}, h('option', { value: 'lebensmittel', selected: savedList === 'lebensmittel' }, '🍎 Lebensmittel – egal wo (beide Listen)'),
    ...Object.entries(ctx.LISTS).map(([id, l]) => h('option', { value: id, selected: id === savedList }, `${l.icon} ${['discounter', 'supermarkt'].includes(id) ? 'nur ' : ''}${l.name}`)));
  const box = h('div', {});
  let rows = [];
  const draw = () => {
    box.replaceChildren();
    const ms = single ? meals : meals.filter(m => includeShopped || !m.shopped);
    const agg = aggregateIngredients(ms, S.recipes || {});
    const onList = new Set(Object.values(S.items || {}).filter(i => !i.done).map(i => ingKey(i.name)));
    rows = agg.map(a => ({ ...a, sel: !pantry.has(a.key) && !onList.has(a.key), pantry: pantry.has(a.key), onList: onList.has(a.key) }));
    if (!rows.length) { box.append(h('p', { class: 'small muted' }, meals.some(m => m.shopped) ? 'Alles schon auf der Liste.' : 'Noch keine Rezepte eingeplant.')); return; }
    box.append(h('p', { class: 'small muted' }, 'Haken weg bei allem, was ihr schon zu Hause habt. Lange drücken = „haben wir immer da“.'));
    for (const r of rows) {
      const cb = h('input', { type: 'checkbox', checked: r.sel });
      cb.addEventListener('change', () => { r.sel = cb.checked; });
      const row = h('label', { class: 'switch rz-shop' + (r.pantry ? ' pantry' : '') }, cb,
        h('span', { class: 'rz-qty' }, fmtIng(r)), h('span', { class: 'grow' }, r.name,
          r.onList ? h('span', { class: 'muted small' }, ' · steht schon drauf') : r.pantry ? h('span', { class: 'muted small' }, ' · Vorrat') : null,
          !single && r.recipes.length ? h('div', { class: 'muted small' }, r.recipes.join(', ')) : null));
      let t; row.addEventListener('pointerdown', () => { t = setTimeout(async () => {
        const p = new Set([...(S.meta?.pantry || DEFAULT_PANTRY)]); const k = ingKey(r.name);
        if (pantry.has(k)) { [...p].forEach(x => ingKey(x) === k && p.delete(x)); pantry.delete(k); ctx.toast(`${r.name}: nicht mehr Vorrat`); }
        else { p.add(k); pantry.add(k); ctx.toast(`${r.name}: haben wir immer da`); }
        await ctx.store.setMeta('pantry', [...p]); draw();
      }, 600); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => row.addEventListener(e, () => clearTimeout(t)));
      box.append(row);
    }
  };
  draw();
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, '🛒 ' + title), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    !single && meals.some(m => m.shopped) ? h('label', { class: 'switch small' }, h('input', { type: 'checkbox', onchange: (e) => { includeShopped = e.target.checked; draw(); } }), 'auch schon eingekaufte Mahlzeiten') : null,
    box,
    h('label', {}, 'Auf welche Liste?', listSel),
    h('button', { class: 'btn primary wide', onclick: async () => {
      const sel = rows.filter(r => r.sel);
      if (!sel.length) return ctx.toast('Nichts ausgewählt');
      localStorage.setItem('rz-list', listSel.value);
      await ctx.addItems(listSel.value, sel.map(toListItem));
      if (!single) for (const m of meals.filter(m => m.id && !m.leftoverOf && m.recipeId)) await ctx.store.putMeal({ id: m.id, shopped: true });
      ctx.closeSheet(); ctx.toast(`${sel.length} Zutaten auf der Liste`);
    } }, 'Auf die Einkaufsliste')));
}

// ---------- KI: Wochenplan & neue Ideen ----------
function recipeSummary(S) {
  return recipeList(S).map(r => ({ id: r.id, title: r.title, tags: r.tags, protein: r.protein, minutes: r.totalMinutes, mealPrep: r.mealPrep,
    ingredients: (r.ingredients || []).map(i => i.name), cooked: (r.cooked || 0) + (r.fav ? 3 : 0) }));
}

function openAiPlan(ctx) {
  const { h, S } = ctx;
  week ||= weekStart(today());
  // Ab Freitag gleich die nächste Woche planen
  if (week === weekStart(today()) && addDays(week, 6) < addDays(today(), 2)) { week = addDays(week, 7); ctx.render(); }
  const days = [...Array(7)].map((_, k) => addDays(week, k));
  const taken = new Set(plannedMeals(S).filter(m => m.date >= week && m.date <= days[6]).map(m => m.date + m.slot));
  const sel = new Set(days.filter(d => d >= today() && !taken.has(d + 'abend')));
  const slots = new Set(['abend']);
  let newShare = 40; let mealPrep = true;
  const dayBox = h('div', { class: 'chips flush' });
  const drawDays = () => dayBox.replaceChildren(...days.map(d => h('button', { class: 'chip' + (sel.has(d) ? ' on' : ''), onclick: () => { sel.has(d) ? sel.delete(d) : sel.add(d); drawDays(); } }, shortDay(d))));
  const slotBox = h('div', { class: 'chips flush' });
  const drawSlots = () => slotBox.replaceChildren(...Object.entries(SLOTS).map(([k, v]) => h('button', { class: 'chip' + (slots.has(k) ? ' on' : ''), onclick: () => { slots.has(k) ? slots.delete(k) : slots.add(k); drawSlots(); } }, v)));
  drawDays(); drawSlots();
  const share = h('input', { type: 'range', min: 0, max: 100, step: 10, value: newShare });
  const shareOut = h('span', {}, `${newShare} % neue Rezepte`);
  share.addEventListener('input', () => { newShare = +share.value; shareOut.textContent = `${newShare} % neue Rezepte`; });
  const mp = h('input', { type: 'checkbox', checked: true }); mp.addEventListener('change', () => { mealPrep = mp.checked; });
  let useCC = hasCC(S);
  const ccIn = h('input', { type: 'checkbox', checked: useCC }); ccIn.addEventListener('change', () => { useCC = ccIn.checked; });
  const wish = h('input', { type: 'text', placeholder: 'Wunsch für diese Woche, z. B. „Mittwoch Grillen“, „Hähnchen muss weg“' });
  const status = h('div', { class: 'small rz-status' });
  const out = h('div', {});

  const go = async () => {
    if (!sel.size || !slots.size) return ctx.toast('Tage und Mahlzeiten wählen');
    status.className = 'small rz-status busy'; status.textContent = '🤖 Plane eure Woche… (dauert etwa 1 Minute)'; out.replaceChildren();
    try {
      const d = await callService(ctx, '/plan', {
        prefs: prefs(S), recipes: recipeSummary(S), newShare, mealPrep, wish: wish.value.trim(),
        days: [...sel].sort().map(x => ({ date: x, label: WD_LONG[parseYmd(x).getDay()], slots: [...slots].filter(s => !taken.has(x + s)) })).filter(x => x.slots.length),
        fixed: plannedMeals(S).filter(m => m.date >= addDays(week, -2) && m.date <= days[6]).map(m => ({ date: m.date, slot: m.slot, title: m.title })),
        pantry: (S.meta?.pantry || DEFAULT_PANTRY), device: useCC ? 'cookingchef' : '',
      });
      status.textContent = ''; showPlan(d.plan);
    } catch (e) {
      status.className = 'small rz-status err';
      if (e.message === 'NOSERVICE') status.replaceChildren(serviceMissing(ctx)); else status.textContent = '⚠️ ' + e.message;
    }
  };
  const showPlan = (p) => {
    const byDate = {}; p.meals.forEach(m => { (byDate[m.date] ||= []).push(m); });
    const cookOf = (m) => p.meals.find(x => x.date === m.leftoverFrom && x.kind !== 'leftover' && x.slot === m.slot) || p.meals.find(x => x.date === m.leftoverFrom && x.kind !== 'leftover');
    const nameOf = (m) => {
      if (m.kind === 'existing') return S.recipes?.[m.recipeId]?.title;
      if (m.kind === 'new') return p.newRecipes[m.newIndex]?.title;
      const c = cookOf(m); return c && c.kind !== 'leftover' ? nameOf(c) : 'Reste';
    };
    out.replaceChildren(
      h('div', { class: 'note small' }, p.summary),
      ...Object.keys(byDate).sort().map(d => h('div', {}, h('div', { class: 'day-head' }, dayLabel(d)),
        ...byDate[d].map(m => h('div', { class: 'rz-plan-row' }, h('b', {}, (m.kind === 'new' ? '✨ ' : m.kind === 'leftover' ? '♻️ ' : '📖 ') + (nameOf(m) || '?')),
          h('div', { class: 'small muted' }, [SLOTS[m.slot], m.kind !== 'leftover' ? `${m.servings} Port.` : '', m.why].filter(Boolean).join(' · ')))))),
      p.reuse?.length ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, '♻️ Zutaten aufbrauchen'), ...p.reuse.map(t => h('div', { class: 'small' }, '• ' + t))) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: go }, '🔄 Nochmal'),
        h('button', { class: 'btn primary', onclick: async () => {
          // neue Rezepte speichern, dann Mahlzeiten anlegen
          const newIds = await Promise.all(p.newRecipes.map(async (r) => { const id = ctx.newId(); await ctx.store.putRecipe({ ...normalizeRecipe(r), id, suggested: true, createdAt: Date.now(), by: 'KI' }); return id; }));
          const cookIds = {};
          for (const m of p.meals.filter(m => m.kind !== 'leftover')) {
            const rid = m.kind === 'existing' ? m.recipeId : newIds[m.newIndex];
            const r = m.kind === 'existing' ? S.recipes?.[rid] : p.newRecipes[m.newIndex];
            if (!r) continue;
            const id = ctx.newId(); cookIds[m.date + m.slot] = { id, rid, title: r.title }; cookIds[m.date] ||= cookIds[m.date + m.slot];
            await ctx.store.putMeal({ id, kind: 'meal', date: m.date, slot: m.slot, recipeId: rid, title: r.title, servings: m.servings, why: m.why, by: 'KI', createdAt: Date.now(),
              ...(p.meals.some(x => x.kind === 'leftover' && x.leftoverFrom === m.date) ? { prep: true } : {}) });
          }
          for (const m of p.meals.filter(m => m.kind === 'leftover')) {
            const c = cookOf(m); const src = c && cookIds[c.date + c.slot]; if (!src) continue;
            await ctx.store.putMeal({ id: ctx.newId(), kind: 'meal', date: m.date, slot: m.slot, recipeId: src.rid, title: src.title, servings: m.servings, leftoverOf: src.id, why: m.why, by: 'KI', createdAt: Date.now() });
          }
          const first = p.meals.map(m => m.date).sort()[0]; if (first) week = weekStart(first);
          await ctx.store.setMeta('lastPlan', { week, reuse: p.reuse || [], summary: p.summary });
          ctx.closeSheet(); ctx.toast('Plan übernommen');
        } }, 'Übernehmen')));
  };

  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, `✨ KW ${isoWeek(week)} planen`), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('h3', {}, 'Welche Tage?'), dayBox,
    h('h3', {}, 'Welche Mahlzeiten?'), slotBox,
    h('label', {}, shareOut, share),
    h('label', { class: 'switch' }, mp, '🥡 Meal Prep einplanen (einmal kochen, mehrmals essen)'),
    hasCC(S) ? h('label', { class: 'switch' }, ccIn, '🍲 Gerichte für die Cooking Chef einplanen') : null,
    wish,
    h('p', { class: 'small muted' }, 'Berücksichtigt eure Vorlieben (', h('button', { class: 'link', onclick: () => openServiceSettings(ctx) }, 'anpassen'), '), eure Rezepte und was schon geplant ist. Angebrochene Zutaten werden in anderen Gerichten aufgebraucht.'),
    h('button', { class: 'btn primary wide', onclick: go }, '✨ Plan erstellen'),
    status, out));
}

function openIdeas(ctx, wishPreset = '') {
  const { h, S } = ctx;
  const wish = h('input', { type: 'text', value: wishPreset, placeholder: 'optional, z. B. „mit Lachs“, „für den Grill“, „Frühstück“' });
  const status = h('div', { class: 'small rz-status' });
  const out = h('div', {});
  const go = async () => {
    status.className = 'small rz-status busy'; status.textContent = '🤖 Suche Ideen, die zu euch passen… (etwa 30–60 Sekunden)'; out.replaceChildren();
    try {
      const d = await callService(ctx, '/plan', { prefs: prefs(S), recipes: recipeSummary(S), ideas: 4, wish: wish.value.trim(), device: hasCC(S) ? 'cookingchef' : '' });
      status.textContent = '';
      out.replaceChildren(...d.plan.newRecipes.map(r => {
        const card = h('div', { class: 'card' },
          h('div', { class: 'card-head' }, recipeEmoji(r), ' ', r.title),
          h('div', { class: 'small muted' }, [r.totalMinutes ? `⏱ ${fmtMinutes(r.totalMinutes)}` : '', r.protein ? `💪 ${r.protein} g Eiweiß` : '', r.mealPrep ? '🥡 Meal Prep' : '', isCC(r) ? '🍲 Cooking Chef' : ''].filter(Boolean).join(' · ')),
          h('div', { class: 'small' }, r.ingredients.slice(0, 8).map(i => i.name).join(', ') + (r.ingredients.length > 8 ? ' …' : '')),
          h('div', { class: 'row' }, h('button', { class: 'btn sm primary', onclick: async (e) => {
            await ctx.store.putRecipe({ ...normalizeRecipe(r), id: ctx.newId(), suggested: true, createdAt: Date.now(), by: 'KI' });
            e.target.textContent = '✓ gespeichert'; e.target.disabled = true;
          } }, '＋ Zu den Rezepten')));
        return card;
      }));
    } catch (e) {
      status.className = 'small rz-status err';
      if (e.message === 'NOSERVICE') status.replaceChildren(serviceMissing(ctx)); else status.textContent = '⚠️ ' + e.message;
    }
  };
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, '✨ Neue Rezeptideen'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')),
    h('p', { class: 'small muted' }, 'Vorschläge passend zu euren Vorlieben und Lieblingsrezepten. Gespeicherte Ideen findet ihr unter „✨ Vorschläge“.'),
    hasCC(S) ? h('div', { class: 'chips flush' }, h('button', { class: 'chip', onclick: () => { wish.value = 'Rezepte speziell für die Kenwood Cooking Chef XL'; } }, '🍲 Für die Cooking Chef')) : null,
    wish, h('button', { class: 'btn primary wide', onclick: go }, 'Ideen holen'), status, out));
}

// Vorhandenes Rezept für die Kenwood Cooking Chef umschreiben (als eigene Variante)
function adaptForCC(ctx, r) {
  const { h } = ctx;
  const status = h('div', { class: 'small rz-status busy' }, '🤖 Schreibe das Rezept für die Cooking Chef um… (etwa 20–40 Sekunden)');
  ctx.openSheet(h('div', { class: 'rz-edit' },
    h('div', { class: 'row space' }, h('h2', {}, '🍲 Cooking Chef'), h('button', { class: 'icon-btn', onclick: ctx.closeSheet }, '✕')), status));
  const text = [`# ${r.title}`, `${r.servings} Portionen`, 'Zutaten:', ...(r.ingredients || []).map(i => '- ' + ingLine(i)), 'Zubereitung:', ...(r.steps || []).map((s, k) => `${k + 1}. ${s.text}`), r.notes ? 'Notizen: ' + r.notes : ''].join('\n');
  callService(ctx, '/import', { text, adapt: 'cookingchef', source: r.source }).then(d => {
    ctx.closeSheet();
    editRecipe(ctx, { ...d.recipe, title: `${r.title} (Cooking Chef)`, image: r.image, tags: [...new Set([...(r.tags || []), 'Cooking Chef'])], mealPrep: r.mealPrep || d.recipe.mealPrep, protein: r.protein || d.recipe.protein }, { isNew: true });
  }).catch(e => {
    status.className = 'small rz-status err';
    if (e.message === 'NOSERVICE') status.replaceChildren(serviceMissing(ctx)); else status.textContent = '⚠️ ' + e.message;
  });
}

// Startsammlung bewährter Cooking-Chef-Rezepte (fehlende werden ergänzt)
async function addCCStarter(ctx) {
  const { COOKING_CHEF_START } = await import('./cookingchef-start.js');
  const have = new Set(recipeList(ctx.S).map(r => r.title.toLowerCase()));
  let n = 0;
  for (const r of COOKING_CHEF_START) {
    if (have.has(r.title.toLowerCase())) continue;
    await ctx.store.putRecipe({ ...normalizeRecipe(r), device: 'cookingchef', id: ctx.newId(), createdAt: Date.now(), by: 'Startsammlung' });
    n++;
  }
  ctx.toast(n ? `${n} Cooking-Chef-Rezepte hinzugefügt` : 'Startsammlung ist schon da');
  filter = 'cc'; view = 'rezepte'; openId = null; localStorage.setItem('rz-view', view); ctx.render();
}
