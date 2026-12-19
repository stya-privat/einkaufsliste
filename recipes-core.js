// Rezepte: reine Logik ohne Oberfläche (wird auch vom Import-Dienst in worker/ genutzt).
// Zutaten zerlegen, Mengen skalieren, Timer in Schritten finden, Text/JSON-LD in Rezepte umwandeln.

const FRACTIONS = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅕': 0.2 };

// Einheit (wie geschrieben, kleingeschrieben ohne Punkt) -> Anzeigeform
const UNIT_MAP = {
  g: 'g', gr: 'g', gramm: 'g', kg: 'kg', kilo: 'kg', mg: 'mg',
  ml: 'ml', l: 'l', liter: 'l', cl: 'cl', dl: 'dl',
  el: 'EL', essl: 'EL', esslöffel: 'EL', tl: 'TL', teel: 'TL', teelöffel: 'TL',
  msp: 'Msp.', messerspitze: 'Msp.', prise: 'Prise', prisen: 'Prise',
  pck: 'Pck.', pkg: 'Pck.', päckchen: 'Pck.', packung: 'Pck.', packungen: 'Pck.', pack: 'Pck.', tüte: 'Pck.', beutel: 'Beutel',
  bund: 'Bund', zehe: 'Zehe', zehen: 'Zehe', dose: 'Dose', dosen: 'Dose', becher: 'Becher', glas: 'Glas', gläser: 'Glas',
  tasse: 'Tasse', tassen: 'Tasse', cup: 'Tasse', cups: 'Tasse', stk: 'Stk', st: 'Stk', stück: 'Stk',
  scheibe: 'Scheibe', scheiben: 'Scheibe', würfel: 'Würfel', handvoll: 'Handvoll', spritzer: 'Spritzer', schuss: 'Schuss',
  blatt: 'Blatt', blätter: 'Blatt', stange: 'Stange', stangen: 'Stange', stiel: 'Stiel', stiele: 'Stiel',
  zweig: 'Zweig', zweige: 'Zweig', kopf: 'Kopf', köpfe: 'Kopf', knolle: 'Knolle', tropfen: 'Tropfen', flasche: 'Fl', fl: 'Fl',
  tbsp: 'EL', tsp: 'TL', oz: 'oz', lb: 'lb', cm: 'cm',
};
const UNIT_RE = Object.keys(UNIT_MAP).sort((a, b) => b.length - a.length).map(u => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?\s*[½⅓⅔¼¾⅛]?|[½⅓⅔¼¾⅛])`;

export function parseNumber(s) {
  if (s == null) return null;
  s = String(s).trim();
  if (!s) return null;
  let m;
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
  if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  if ((m = s.match(/^(\d+(?:[.,]\d+)?)\s*([½⅓⅔¼¾⅛])$/))) return parseFloat(m[1].replace(',', '.')) + FRACTIONS[m[2]];
  if (FRACTIONS[s] != null) return FRACTIONS[s];
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

// "200 g Mehl", "1/2 TL Salz", "2 m.-große Zwiebel(n), gewürfelt", "Salz und Pfeffer", "1-2 Knoblauchzehen"
export function parseIngredient(line) {
  let s = String(line || '').replace(/\s+/g, ' ').replace(/^[-–•*·▪︎◦✓✔☐▢□]+\s*|^\[[ xX]?\]\s*|^\d+[.)]\s+(?=\D)/, '').trim();
  if (!s) return null;
  let qty = null; let qtyMax = null; let unit = ''; let note = '';
  const m = s.match(new RegExp(`^(?:ca\\.?\\s*|etwa\\s*)?(${NUM})(?:\\s*(?:-|–|bis)\\s*(${NUM}))?\\s*(?:(${UNIT_RE})\\.?(?=\\s|$|\\)|,))?\\s*(.*)$`, 'i'));
  if (m) {
    qty = parseNumber(m[1]); qtyMax = m[2] ? parseNumber(m[2]) : null;
    unit = m[3] ? UNIT_MAP[m[3].toLowerCase()] : '';
    s = m[4];
  } else {
    // Menge hinten: "Mehl 200 g", "Mehl: 200g"
    const t = s.match(new RegExp(`^(.+?)[:,]?\\s+(${NUM})\\s*(${UNIT_RE})\\.?$`, 'i'));
    if (t) { s = t[1]; qty = parseNumber(t[2]); unit = UNIT_MAP[t[3].toLowerCase()]; }
  }
  // Chefkoch-Größenangaben gehören zur Notiz
  const size = s.match(/^(m\.-groß(?:e|er|es)?|mittelgroß(?:e|er|es)?|groß(?:e|er|es)?|klein(?:e|er|es)?|gehäufte?r?|gestrichene?r?)\s+/i);
  if (size) { note = size[1]; s = s.slice(size[0].length); }
  const comma = s.indexOf(',');
  if (comma > 0) { note = [note, s.slice(comma + 1).trim()].filter(Boolean).join(', '); s = s.slice(0, comma); }
  const paren = s.match(/\s*\(([^)]*)\)\s*$/);
  if (paren && !/^(n|en|e|s|er)$/i.test(paren[1])) { note = [note, paren[1]].filter(Boolean).join(', '); s = s.slice(0, paren.index); }
  const name = s.replace(/\((n|en|e|s|er)\)/gi, (x, e) => '').replace(/\s+/g, ' ').trim();
  if (!name) return null;
  const out = { qty, unit, name: cap(name), note };
  if (qtyMax) out.qtyMax = qtyMax;
  return out;
}

// Einfache Plural-/Grundform für Vergleich und Einkaufsliste ("Zwiebel(n)" ist schon entfernt)
export const ingKey = (name) => String(name || '').toLowerCase().normalize('NFC')
  .replace(/\b(frische?r?|getrocknete?r?|gehackte?r?|tk|tiefgekühlte?r?|bio)\b/g, '').replace(/[^a-zäöüß0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function fmtNumber(n) {
  if (n == null || !Number.isFinite(n)) return '';
  const nice = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔']];
  const whole = Math.floor(n + 1e-9); const frac = n - whole;
  if (n < 10) for (const [v, s] of nice) if (Math.abs(frac - v) < 0.03) return (whole ? whole + ' ' : '') + s;
  if (n >= 100) return String(Math.round(n / 5) * 5);
  if (n >= 10) return String(Math.round(n));
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

export function scaleIng(ing, factor) {
  if (!ing || ing.qty == null || factor === 1) return ing;
  let qty = ing.qty * factor; let unit = ing.unit;
  if (unit === 'g' && qty >= 1000) { qty /= 1000; unit = 'kg'; }
  if (unit === 'ml' && qty >= 1000) { qty /= 1000; unit = 'l'; }
  const out = { ...ing, qty, unit };
  if (ing.qtyMax) out.qtyMax = ing.qtyMax * factor;
  // Eier, Zwiebeln & Co. sinnvoll runden
  if (!unit && qty > 1) out.qty = Math.round(qty * 2) / 2;
  return out;
}

export function fmtIng(ing) {
  if (!ing) return '';
  const q = ing.qty != null ? fmtNumber(ing.qty) + (ing.qtyMax ? '–' + fmtNumber(ing.qtyMax) : '') : '';
  return [q, ing.unit].filter(Boolean).join(' ');
}
export const ingLine = (i) => [fmtIng(i), i.name].filter(Boolean).join(' ') + (i.note ? ', ' + i.note : '');

// ---------- Timer in Schrittbeschreibungen ----------
const WORDNUM = { eine: 1, einer: 1, einen: 1, ein: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, fünfzehn: 15, zwanzig: 20, dreißig: 30 };
const T_NUM = String.raw`(\d+(?:[.,]\d+)?|eine[rn]?|ein|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|fünfzehn|zwanzig|dreißig)`;
const T_UNIT = String.raw`(std\.?|stunden?|h\b|min\.?|minuten?|mins?\b|sek\.?|sekunden?|sec\b)`;
const TIMER_RE = new RegExp(String.raw`(?:(halbe[nr]?)\s+(stunde)|${T_NUM}(?:\s*(?:-|–|bis)\s*${T_NUM})?\s*${T_UNIT}|(über nacht))`, 'gi');
const toNum = (s) => s == null ? null : (WORDNUM[s.toLowerCase()] ?? parseFloat(s.replace(',', '.')));

export function findTimers(text) {
  const out = [];
  for (const m of String(text || '').matchAll(TIMER_RE)) {
    let sec;
    if (m[1]) sec = 1800;
    else if (m[6]) continue; // "über Nacht" ist kein sinnvoller Timer
    else {
      const a = toNum(m[3]); const u = m[5].toLowerCase();
      const mult = u.startsWith('st') || u === 'h' ? 3600 : u.startsWith('s') ? 1 : 60;
      sec = Math.round(a * mult);
      if (m[4]) out.push({ label: m[0].trim(), seconds: sec, secondsMax: Math.round(toNum(m[4]) * mult) });
      else out.push({ label: m[0].trim(), seconds: sec });
      continue;
    }
    out.push({ label: m[0].trim(), seconds: sec });
  }
  return out.filter(t => t.seconds >= 10 && t.seconds <= 24 * 3600);
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
export function fmtMinutes(min) {
  if (!min) return '';
  const h = Math.floor(min / 60); const m = min % 60;
  return h ? `${h} Std.${m ? ' ' + m + ' Min.' : ''}` : `${m} Min.`;
}

// ---------- Rezept-Normalisierung ----------
export function normalizeRecipe(r = {}) {
  const ingredients = (r.ingredients || []).map(i => typeof i === 'string' ? parseIngredient(i) : i).filter(Boolean)
    .map(i => {
      const o = { qty: i.qty ?? null, unit: i.unit || '', name: cap(String(i.name || '').trim()), note: i.note || '' };
      if (i.qtyMax) o.qtyMax = i.qtyMax;
      if (i.group) o.group = i.group;
      return o;
    }).filter(i => i.name);
  const steps = (r.steps || []).map(s => typeof s === 'string' ? { text: s } : s)
    .map(s => ({ text: String(s.text || '').trim(), ...(s.timerMinutes ? { timer: Math.round(s.timerMinutes * 60) } : s.timer ? { timer: s.timer } : {}),
      ...(s.machine && String(s.machine).trim() ? { machine: String(s.machine).trim() } : {}) }))
    .filter(s => s.text);
  return {
    title: String(r.title || '').trim() || 'Neues Rezept',
    servings: Math.max(1, Math.round(r.servings || 2)),
    prepMinutes: r.prepMinutes || null,
    totalMinutes: r.totalMinutes || null,
    tags: [...new Set((r.tags || []).map(t => String(t).trim()).filter(Boolean))].slice(0, 12),
    mealPrep: !!r.mealPrep,
    keepsDays: r.keepsDays || null,
    freezable: !!r.freezable,
    device: r.device || '', // z. B. 'cookingchef' = Kenwood Cooking Chef XL
    protein: r.protein ? Math.round(r.protein) : null, // g Eiweiß pro Portion (geschätzt)
    source: r.source || '',
    image: r.image || '',
    notes: r.notes || '',
    ingredients, steps,
  };
}

// ISO-8601-Dauer (PT1H30M) -> Minuten
export function isoMinutes(s) {
  const m = String(s || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const v = (+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0));
  return v || null;
}

const strip = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').trim();

// schema.org/Recipe (chefkoch.de, die meisten Rezeptseiten) -> Rezept
export function findJsonLdRecipe(data) {
  const seen = [];
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.includes(o)) return null; seen.push(o);
    if (Array.isArray(o)) { for (const x of o) { const r = walk(x); if (r) return r; } return null; }
    const t = o['@type']; if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return o;
    return walk(o['@graph']) || walk(o.mainEntity) || null;
  };
  return walk(data);
}

export function fromJsonLd(ld, url = '') {
  const steps = [];
  const addInst = (x, group) => {
    if (!x) return;
    if (typeof x === 'string') { splitSteps(strip(x)).forEach(t => steps.push(t)); return; }
    if (Array.isArray(x)) { x.forEach(y => addInst(y, group)); return; }
    if (x['@type'] === 'HowToSection') { addInst(x.itemListElement, x.name); return; }
    const t = strip(x.text || x.name || '');
    if (t) splitSteps(t, true).forEach(s => steps.push(s));
  };
  addInst(ld.recipeInstructions);
  const yieldRaw = Array.isArray(ld.recipeYield) ? ld.recipeYield[0] : ld.recipeYield;
  const servings = parseInt(String(yieldRaw || '').match(/\d+/)?.[0] || '0', 10) || 4;
  let image = ld.image; if (Array.isArray(image)) image = image[0]; if (image && typeof image === 'object') image = image.url;
  const kw = Array.isArray(ld.keywords) ? ld.keywords : String(ld.keywords || '').split(',');
  const cat = Array.isArray(ld.recipeCategory) ? ld.recipeCategory : [ld.recipeCategory];
  const tags = [...cat, ...kw].map(t => strip(t)).filter(t => t && t.length < 25).slice(0, 6);
  return normalizeRecipe({
    title: strip(ld.name), servings,
    prepMinutes: isoMinutes(ld.prepTime), totalMinutes: isoMinutes(ld.totalTime) || (isoMinutes(ld.prepTime) || 0) + (isoMinutes(ld.cookTime) || 0) || null,
    ingredients: (ld.recipeIngredient || ld.ingredients || []).map(s => strip(s)),
    steps, tags, image: typeof image === 'string' ? image : '', source: url,
    notes: strip(ld.description || ''),
  });
}

export function extractJsonLd(html) {
  for (const m of String(html).matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const r = findJsonLdRecipe(JSON.parse(m[1].trim())); if (r) return r; } catch { /* kaputtes JSON überspringen */ }
  }
  return null;
}

// Lange Fließtexte (z. B. Chefkoch) in gut lesbare Schritte zerlegen
export function splitSteps(text, keepShort = false) {
  const t = String(text || '').trim(); if (!t) return [];
  const paras = t.split(/\n\s*\n|\r?\n(?=\s*(?:\d+[.)]|schritt\s*\d+)\s)/i).map(s => s.replace(/^\s*(?:\d+[.)]|schritt\s*\d+:?)\s*/i, '').replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  const out = [];
  for (const p of paras) {
    if (p.length < 320 || keepShort && p.length < 500) { out.push(p); continue; }
    // in Gruppen von Sätzen aufteilen
    const sents = p.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [p];
    let cur = '';
    for (const s of sents) {
      if ((cur + s).length > 240 && cur) { out.push(cur.trim()); cur = ''; }
      cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

// ---------- Freitext (eingefügt, Notion, Instagram-Beschreibung) ----------
const ING_HEAD = /^(?:#+\s*|\*\*)?(zutaten|ingredients|einkaufsliste|du brauchst|ihr braucht|für den teig|für die soße|für die sauce|für das dressing|für \d+ (personen|portionen))\b.*$/i;
const STEP_HEAD = /^(?:#+\s*|\*\*)?(zubereitung|anleitung|so geht'?s|so wird'?s gemacht|schritte|instructions|method|directions|vorgehen|arbeitsschritte)\b.*$/i;
const NOTE_HEAD = /^(?:#+\s*|\*\*)?(tipps?|notizen|hinweis|anmerkung|notes)\b.*$/i;
const LOOKS_ING = new RegExp(`^(?:[-–•*·▪◦]\\s*|\\[[ xX]?\\]\\s*)?(?:ca\\.?\\s*)?${NUM}\\s*(?:(?:${UNIT_RE})\\.?\\s)?\\s*\\S`, 'i');

export function parseRecipeText(raw, hint = {}) {
  const lines = String(raw || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+$/, ''));
  let title = hint.title || '';
  let section = null; const ings = []; const stepLines = []; const notes = []; let groupName = '';
  const meta = { servings: null, totalMinutes: null, prepMinutes: null, tags: [] };
  for (let raw of lines) {
    let l = raw.trim().replace(/^\*\*(.*)\*\*$/, '$1').replace(/^#+\s*/, (x) => x);
    if (!l) { if (section === 'steps') stepLines.push(''); continue; }
    if (/^#\s+/.test(l) && !title) { title = l.replace(/^#\s+/, ''); continue; }
    const sv = l.match(/(?:für\s+)?(\d+)\s*(portionen|personen|port\.|servings|stück)\b/i);
    if (sv && l.length < 40 && !ING_HEAD.test(l)) { meta.servings ||= +sv[1]; if (sv.index === 0 || /^für\s/i.test(l)) continue; }
    else if (sv && !meta.servings && l.length < 60) meta.servings = +sv[1];
    const tm = l.match(/^(?:gesamtzeit|zeit|dauer|total|zubereitungszeit|arbeitszeit)\s*:?\s*(.+)$/i);
    if (tm) { const t = findTimers(tm[1])[0]; if (t) meta[/arbeit/i.test(l) ? 'prepMinutes' : 'totalMinutes'] = Math.round(t.seconds / 60); continue; }
    const tg = l.match(/^(?:tags?|kategorie|kategorien|art)\s*:\s*(.+)$/i);
    if (tg) { meta.tags.push(...tg[1].split(/[,;]/).map(s => s.trim())); continue; }
    if (/^(quelle|source|url|link)\s*:/i.test(l)) { const u = l.match(/https?:\/\/\S+/); if (u) hint.source ||= u[0]; continue; }
    if (/^#\w/.test(l) && /^(#\w+\s*)+$/.test(l)) { meta.tags.push(...l.match(/#\w+/g).map(t => t.slice(1)).slice(0, 4)); continue; }
    if (ING_HEAD.test(l) && l.length < 60) {
      section = 'ings';
      const g = l.replace(/^#+\s*/, '').replace(/:$/, '').trim();
      groupName = /^zutaten|ingredients/i.test(g) ? '' : g;
      continue;
    }
    if (STEP_HEAD.test(l) && l.length < 60) { section = 'steps'; continue; }
    if (NOTE_HEAD.test(l)) { const rest = l.replace(/^(?:#+\s*|\*\*)?\w+\s*:?\s*/, ''); if (/^(tipps?|notizen|hinweis|anmerkung|notes)\s*:\s*\S/i.test(l)) { notes.push(rest); continue; } if (l.length < 40) { section = 'notes'; continue; } }
    if (/^#{2,}\s+/.test(l) && section === 'ings') { groupName = l.replace(/^#+\s*/, '').replace(/:$/, ''); continue; }
    if (section === 'ings' && /^für\s.+:$/i.test(l)) { groupName = l.replace(/:$/, ''); continue; }
    if (!title && !section && l.length < 90 && !LOOKS_ING.test(l)) { title = l.replace(/^#+\s*/, ''); continue; }
    if (section === 'ings' || (!section && LOOKS_ING.test(l))) {
      // In der Zutatenliste: kurze Zeilen sind Zutaten, lange Sätze leiten schon die Zubereitung ein
      if (l.length > 120 && !LOOKS_ING.test(l)) { section = 'steps'; stepLines.push(l); continue; }
      const ing = parseIngredient(l); if (ing) { if (groupName) ing.group = groupName; ings.push(ing); }
      continue;
    }
    if (section === 'notes') { notes.push(l); continue; }
    if (section === 'steps' || !section) stepLines.push(l);
  }
  // Schritte: nummerierte Zeilen / Aufzählungen einzeln, sonst Absätze
  const steps = []; let cur = '';
  const flush = () => { if (cur.trim()) steps.push(...splitSteps(cur.trim())); cur = ''; };
  for (const l of stepLines) {
    if (!l) { flush(); continue; }
    if (/^\s*(?:\d+[.)]|[-–•*·▪◦]|schritt\s*\d+:?)\s+/i.test(l)) { flush(); cur = l.replace(/^\s*(?:\d+[.)]|[-–•*·▪◦]|schritt\s*\d+:?)\s+/i, ''); flush(); continue; }
    cur += (cur ? ' ' : '') + l;
  }
  flush();
  return normalizeRecipe({
    title, servings: meta.servings || hint.servings || 2, totalMinutes: meta.totalMinutes, prepMinutes: meta.prepMinutes,
    tags: [...(hint.tags || []), ...meta.tags], ingredients: ings, steps, notes: notes.join('\n'), source: hint.source || '',
    mealPrep: hint.mealPrep || /meal\s*-?prep/i.test(raw),
  });
}

// ---------- Wochenplan & Einkauf ----------
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export function weekStart(s) { const d = parseYmd(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); }
export function isoWeek(s) {
  const d = parseYmd(s); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
}

// Standardvorrat: wird beim Einkaufen nicht vorausgewählt
export const DEFAULT_PANTRY = ['salz', 'pfeffer', 'salz und pfeffer', 'wasser', 'öl', 'olivenöl', 'sonnenblumenöl', 'rapsöl', 'pflanzenöl', 'zucker', 'essig', 'paprikapulver', 'muskat', 'muskatnuss', 'oregano', 'zimt', 'currypulver', 'chiliflocken', 'brühe', 'gemüsebrühe', 'speisestärke', 'backpulver', 'mehl'];

// Zutaten aller geplanten Mahlzeiten (Meal-Prep-Reste zählen nicht doppelt) zusammenfassen
export function aggregateIngredients(meals, recipes) {
  const map = new Map();
  for (const m of meals) {
    if (m.leftoverOf || !m.recipeId) continue;
    const r = recipes[m.recipeId]; if (!r) continue;
    const f = (m.servings || r.servings) / (r.servings || 1);
    for (const ing of r.ingredients || []) {
      const s = scaleIng(ing, f);
      let unit = s.unit; let qty = s.qty;
      if (unit === 'kg') { unit = 'g'; qty = qty * 1000; } if (unit === 'l') { unit = 'ml'; qty = qty * 1000; }
      const key = ingKey(ing.name) + '|' + unit;
      const e = map.get(key) || { name: ing.name, unit, qty: null, recipes: [], key: ingKey(ing.name) };
      if (qty != null) e.qty = (e.qty || 0) + qty;
      if (!e.recipes.includes(r.title)) e.recipes.push(r.title);
      map.set(key, e);
    }
  }
  return [...map.values()].map(e => {
    if (e.unit === 'g' && e.qty >= 1000) return { ...e, qty: e.qty / 1000, unit: 'kg' };
    if (e.unit === 'ml' && e.qty >= 1000) return { ...e, qty: e.qty / 1000, unit: 'l' };
    return e;
  }).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// Rezept-Zutat -> Artikel der Einkaufsliste (Einheiten der Liste: g, kg, ml, l, Stk, Pck, Fl, Dose)
const LIST_UNITS = { g: 'g', kg: 'kg', ml: 'ml', l: 'l', Stk: 'Stk', 'Pck.': 'Pck', Fl: 'Fl', Dose: 'Dose' };
export function toListItem(ing) {
  const unit = LIST_UNITS[ing.unit];
  if (ing.qty == null) return { name: ing.name, qty: 1, unit: '', note: '' };
  if (unit !== undefined) {
    let qty = ing.qty;
    if (unit === 'g' || unit === 'ml') qty = Math.ceil(qty / 10) * 10; else qty = Math.ceil(qty * 10) / 10;
    return { name: ing.name, qty, unit, note: '' };
  }
  if (!ing.unit) return { name: ing.name, qty: Math.ceil(ing.qty), unit: '', note: '' };
  return { name: ing.name, qty: 1, unit: '', note: `${fmtIng(ing)} fürs Rezept` };
}

// Schritt-Text mit Zutaten verbinden (im Kochmodus die passenden Mengen anzeigen)
export function ingredientsInStep(text, ingredients) {
  const t = ' ' + String(text || '').toLowerCase() + ' ';
  return ingredients.filter(i => {
    const k = ingKey(i.name); if (k.length < 3) return false;
    const words = k.split(' ').filter(w => w.length >= 4);
    const stem = (w) => w.replace(/(en|n|e|s)$/, '');
    const textWords = t.split(/[^a-zäöüß]+/).filter(w => w.length >= 5);
    return t.includes(k) || words.some(w => t.includes(stem(w)) || textWords.some(x => w.startsWith(stem(x))));
  });
}

// ---------- Küchenmaschine ----------
export const DEVICES = { cookingchef: { name: 'Kenwood Cooking Chef XL', short: 'Cooking Chef', icon: '🍲' } };

// Schritte im Editor: Maschineneinstellung als eigene Zeile "⚙️ …" im Absatz
export const stepToText = (s) => (s.machine ? `⚙️ ${s.machine}\n` : '') + s.text;
export function textToStep(par) {
  const lines = par.split('\n').map(l => l.trim()).filter(Boolean);
  const m = lines.filter(l => /^(⚙️|⚙)\s*/.test(l)).map(l => l.replace(/^(⚙️|⚙)\s*/, ''));
  const text = lines.filter(l => !/^(⚙️|⚙)\s*/.test(l)).join(' ');
  return { text, ...(m.length ? { machine: m.join(' · ') } : {}) };
}
