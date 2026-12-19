// Rezept-Dienst der Familien-App (Cloudflare Worker).
//   POST /import  { url } | { text } | { images: [{ data, mediaType }] }  -> { recipe }
//   POST /plan    { recipes, prefs, days, pantry, ideas }                   -> { plan }
// Rezeptseiten mit schema.org-Daten (z. B. chefkoch.de) werden ohne KI gelesen.
// Alles andere (Instagram, Fotos, Screenshots, Freitext) strukturiert Claude.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { extractJsonLd, fromJsonLd, normalizeRecipe } from '../../recipes-core.js';

const MODEL = 'claude-opus-5-5';
const BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

// ---------- Schemas für strukturierte Antworten ----------
const Ingredient = z.object({
  qty: z.number().nullable().describe('Menge als Zahl, null wenn keine Mengenangabe (z. B. "Salz nach Geschmack")'),
  unit: z.string().describe('Einheit wie g, kg, ml, l, EL, TL, Prise, Pck., Dose, Bund, Zehe oder leer für Stückzahl'),
  name: z.string().describe('Zutat auf Deutsch, Grundform, z. B. "Zwiebel", "Hähnchenbrust"'),
  note: z.string().describe('Zusatz wie "gewürfelt" oder "Größe M", sonst leer'),
  group: z.string().describe('Teilrezept wie "Für die Soße", sonst leer'),
});
const Step = z.object({
  text: z.string().describe('Ein Arbeitsschritt, 1 bis 3 Sätze, mit Mengen wo hilfreich'),
  timerMinutes: z.number().nullable().describe('Wartezeit dieses Schritts in Minuten (Backen, Köcheln, Ruhen), sonst null'),
  machine: z.string().describe('Einstellung der Küchenmaschine für diesen Schritt, z. B. "Koch-Rührelement · Intervall 1 · 100 °C · 15 Min.", sonst leer'),
});
const Recipe = z.object({
  isRecipe: z.boolean().describe('false, wenn im Material kein Rezept erkennbar ist'),
  title: z.string(),
  servings: z.number().int().describe('Portionen, Standard 2 wenn unbekannt'),
  prepMinutes: z.number().int().nullable().describe('aktive Arbeitszeit'),
  totalMinutes: z.number().int().nullable().describe('Gesamtzeit inklusive Garzeit'),
  protein: z.number().nullable().describe('geschätzte Gramm Eiweiß pro Portion'),
  tags: z.array(z.string()).describe('2 bis 5 kurze deutsche Schlagwörter, z. B. "Hähnchen", "Schnell", "Ofen"'),
  mealPrep: z.boolean().describe('gut zum Vorkochen für mehrere Tage geeignet'),
  keepsDays: z.number().int().nullable().describe('Haltbarkeit im Kühlschrank in Tagen, wenn vorgekocht'),
  freezable: z.boolean(),
  device: z.enum(['', 'cookingchef']).describe('"cookingchef", wenn das Rezept mit der Kenwood Cooking Chef zubereitet wird, sonst leer'),
  ingredients: z.array(Ingredient),
  steps: z.array(Step),
  notes: z.string().describe('Tipps oder Varianten aus dem Original, sonst leer'),
});

const PlanMeal = z.object({
  date: z.string().describe('YYYY-MM-DD'),
  slot: z.enum(['mittag', 'abend']),
  kind: z.enum(['existing', 'new', 'leftover']).describe('existing = Rezept aus der Sammlung, new = neues Rezept aus newRecipes, leftover = Meal-Prep-Portion eines früher im Plan gekochten Gerichts'),
  recipeId: z.string().describe('bei existing: id aus der Sammlung, sonst leer'),
  newIndex: z.number().int().nullable().describe('bei new: Index in newRecipes, sonst null'),
  leftoverFrom: z.string().describe('bei leftover: Datum YYYY-MM-DD, an dem gekocht wird, sonst leer'),
  servings: z.number().int().describe('zu kochende Portionen (bei Meal Prep alle Portionen für die Folgetage mit einrechnen), bei leftover die gegessenen Portionen'),
  why: z.string().describe('sehr kurze Begründung, z. B. "nutzt den Rest Feta von Montag"'),
});
const Plan = z.object({
  summary: z.string().describe('2 bis 3 Sätze zum Plan auf Deutsch'),
  meals: z.array(PlanMeal),
  newRecipes: z.array(Recipe),
  reuse: z.array(z.string()).describe('Zutaten, die über mehrere Gerichte aufgebraucht werden, je ein kurzer Satz'),
});

// ---------- Helfer ----------
const cors = (env, req) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-App-Key',
  'Access-Control-Max-Age': '86400',
});
const json = (data, status, headers) => new Response(JSON.stringify(data), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });

const decode = (s) => String(s || '').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)));
const meta = (html, prop) => decode(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1]
  || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i'))?.[1] || '');
const pageText = (html) => decode(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

async function fetchPage(url, ua = BROWSER_UA) {
  const r = await fetch(url, { headers: { 'User-Agent': ua, 'Accept-Language': 'de-DE,de;q=0.9', Accept: 'text/html,application/xhtml+xml' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`Seite antwortet mit ${r.status}`);
  return r.text();
}

// Instagram/TikTok: Beschreibung (Caption) des Beitrags holen, darin steht meist das Rezept
async function socialText(url) {
  const u = new URL(url);
  if (/instagram\.com$/.test(u.hostname.replace(/^www\./, '')) || u.hostname.endsWith('instagram.com')) {
    const code = u.pathname.match(/\/(?:p|reel|reels|tv)\/([^/?#]+)/)?.[1];
    if (code) {
      try {
        const html = await fetchPage(`https://www.instagram.com/p/${code}/embed/captioned/`);
        const cap = html.match(/class="Caption"[^>]*>([\s\S]*?)<\/div>/i)?.[1];
        if (cap) {
          const text = pageText(cap.replace(/<a[^>]+class="CaptionUsername"[\s\S]*?<\/a>/i, ''));
          const img = decode(html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i)?.[1] || '');
          if (text.length > 40) return { text, image: img };
        }
      } catch { /* weiter mit Vorschaudaten */ }
    }
    const html = await fetchPage(url, PREVIEW_UA);
    return { text: [meta(html, 'og:title'), meta(html, 'og:description')].filter(Boolean).join('\n'), image: meta(html, 'og:image') };
  }
  if (u.hostname.endsWith('tiktok.com')) {
    const r = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`);
    if (r.ok) { const d = await r.json(); return { text: d.title || '', image: d.thumbnail_url || '' }; }
  }
  return null;
}

const IMPORT_SYSTEM = `Du wandelst Rezept-Material (Webseite, Social-Media-Beschreibung, Foto oder Screenshot eines Rezepts, eingefügter Text) in ein strukturiertes deutsches Rezept um.
- Übernimm Zutaten und Mengen exakt aus dem Original. Übersetze fremdsprachige Rezepte ins Deutsche und rechne Cups/oz in g/ml um.
- Teile die Zubereitung in kurze, nacheinander ausführbare Schritte (ein Handgriff bzw. eine Wartezeit pro Schritt), damit man sie im Kochmodus einzeln abarbeiten kann.
- Setze timerMinutes, wenn ein Schritt eine Wartezeit hat (Backen, Köcheln, Ruhen, Marinieren bis 3 Stunden).
- Fehlen Angaben (z. B. Mengen in einem Reel), ergänze plausible Werte und erwähne das kurz in notes.
- Schätze protein (g pro Portion) realistisch anhand der Zutaten.
- Enthält das Original Einstellungen für eine Küchenmaschine (Kenwood Cooking Chef), übernimm sie pro Schritt in machine und setze device. Sonst bleibt machine leer, außer du sollst das Rezept ausdrücklich für die Maschine umschreiben.
- Ist überhaupt kein Rezept erkennbar, setze isRecipe auf false.`;

const COOKING_CHEF = `Die Familie besitzt eine Kenwood Cooking Chef XL (Sally's Edition): Küchenmaschine mit Induktion (ca. 20–180 °C) in der 6,7-l-Schüssel, Rührstufen 1–4 (Koch-Rühren), Geschwindigkeitsstufen Min bis Max, Timer, Waage. Rührelemente: Koch-Rührelement (mit Rühr-Clip), Flexi-Rührelement, K-Haken, Ballon-Schneebesen, Knethaken; dazu Hitzeschild, Spritzschutz, Dampfgareinsatz, Mixaufsatz, Food Processor.
So sehen bewährte Kenwood-Rezepte aus: "Koch-Rührelement mit Rühr-Clip einsetzen, Hitzeschild aufsetzen", Öl 1 Min. bei 120 °C, Rührstufe 1 erhitzen; Zwiebeln 5 Min. 120 °C, Rührstufe 1; Hack 7 Min. 120 °C, Rührstufe 3; Schmoren mit Spritzschutz bei 98–105 °C, Rührstufe 1–3; scharf anbraten bis 140–180 °C; lange Schmorgerichte auch "Rühren aus".
Wenn ein Gericht von der Maschine profitiert (Soßen, Currys, Eintöpfe, Gulasch, Geschnetzeltes, Hackgerichte, Risotto, Pulled Meat, Teige, Quarkspeisen, Dampfgaren), schreibe die Schritte für die Maschine und gib pro Schritt in machine knapp "Element · Rührstufe · Temperatur · Zeit" an (z. B. "Koch-Rührelement · Rührstufe 1 · 120 °C · 5 Min."). Setze device auf "cookingchef" und timerMinutes auf die Laufzeit. Schritte ohne Maschine (Ofen, Pfanne) bleiben ohne machine. Nenne nur Einstellungen, die zur Maschine passen.`;

async function claudeRecipe(env, content, { device = false } = {}) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const res = await client.beta.messages.parse({
    model: MODEL, max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Recipe) },
    system: IMPORT_SYSTEM + (device ? '\n\n' + COOKING_CHEF : ''),
    messages: [{ role: 'user', content }],
  });
  if (res.stop_reason === 'refusal') throw new Error('Die KI hat die Anfrage abgelehnt.');
  const r = res.parsed_output;
  if (!r || !r.isRecipe) throw new Error('Darin wurde kein Rezept gefunden.');
  return normalizeRecipe(r);
}

async function handleImport(env, body) {
  if (body.url) {
    const url = String(body.url).trim();
    if (!/^https?:\/\//i.test(url)) throw new Error('Ungültiger Link');
    const isSocial = /(^|\.)(instagram\.com|tiktok\.com)$/i.test(new URL(url).hostname);
    const social = await socialText(url).catch((e) => {
      if (isSocial) throw new Error('Der Beitrag ließ sich nicht laden (privat oder Instagram blockiert gerade). Mach am besten einen Screenshot vom Rezept und nutze „Foto“.');
      return null;
    });
    if (social) {
      if (!social.text || social.text.length < 20) throw new Error('Die Beschreibung des Beitrags ist leer oder nicht öffentlich. Mach am besten einen Screenshot vom Rezept.');
      const r = await claudeRecipe(env, [{ type: 'text', text: `Quelle: ${url}\nBeschreibung des Beitrags:\n\n${social.text.slice(0, 20000)}` }]);
      return { ...r, source: url, image: r.image || '' };
    }
    const html = await fetchPage(url);
    const ld = extractJsonLd(html);
    if (ld) return fromJsonLd(ld, url);
    const text = pageText(html).slice(0, 60000);
    const r = await claudeRecipe(env, [{ type: 'text', text: `Quelle: ${url}\nTitel: ${meta(html, 'og:title')}\n\nSeiteninhalt:\n${text}` }]);
    return { ...r, source: url, image: meta(html, 'og:image') };
  }
  if (body.images?.length) {
    const content = body.images.slice(0, 6).map(i => ({ type: 'image', source: { type: 'base64', media_type: i.mediaType || 'image/jpeg', data: i.data } }));
    content.push({ type: 'text', text: body.text ? `Zusätzlicher Hinweis: ${body.text}` : 'Lies das Rezept aus diesen Bildern (mehrere Bilder gehören zu einem Rezept).' });
    return claudeRecipe(env, content);
  }
  if (body.adapt === 'cookingchef' && body.text) {
    const r = await claudeRecipe(env, [{ type: 'text', text: `Schreibe dieses Rezept für die Kenwood Cooking Chef XL um. Gleiche Zutaten und Mengen, Schritte mit Maschineneinstellungen, device = "cookingchef". Titel unverändert lassen.\n\n${String(body.text).slice(0, 60000)}` }], { device: true });
    return { ...r, device: 'cookingchef', source: body.source || '' };
  }
  if (body.text) return { ...(await claudeRecipe(env, [{ type: 'text', text: String(body.text).slice(0, 60000) }], { device: !!body.device })), source: body.source || '' };
  throw new Error('Nichts zum Importieren');
}

const PLAN_SYSTEM = `Du bist die Essensplanerin einer Familie (zwei Erwachsene, ein Kind). Du erstellst Wochenpläne auf Deutsch.
Leitlinien:
- Halte dich an die Vorlieben der Familie. Sie stehen unten und haben Vorrang.
- Mische Lieblingsgerichte aus der Sammlung (kind "existing", nutze exakt deren id) mit neuen Ideen (kind "new"), die zum Geschmack der Sammlung passen.
- Plane Meal Prep: ein Gericht wird einmal in größerer Menge gekocht und an Folgetagen als kind "leftover" gegessen (leftoverFrom = Kochtag). Rechne die Portionen beim Kochtag mit ein. Achte auf Haltbarkeit (höchstens 3 bis 4 Tage im Kühlschrank).
- Verbinde Zutaten über die Woche: Was angebrochen wird (halber Becher Sahne, Bund Petersilie, Rest Hähnchen, Paprika), soll in einem anderen Gericht der Woche aufgebraucht werden. Nenne das in "why" und "reuse".
- Neue Rezepte vollständig mit Mengen, kurzen Schritten und timerMinutes. Familienalltag: schnell und einfach.
- Plane nur die angefragten Tage und Mahlzeiten. Ein Tag kann frei bleiben, wenn es so gewünscht ist.`;

async function handlePlan(env, body) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
  const recipes = (body.recipes || []).slice(0, 200);
  const prompt = [
    `Vorlieben der Familie:\n${body.prefs || 'keine Angaben'}`,
    `Rezeptsammlung (id | Titel | Schlagwörter | Eiweiß/Portion | Minuten | Meal Prep | Hauptzutaten | wie oft gekocht):\n` +
      (recipes.map(r => [r.id, r.title, (r.tags || []).join(', '), r.protein ? r.protein + ' g' : '?', r.minutes || '?', r.mealPrep ? 'ja' : 'nein', (r.ingredients || []).slice(0, 12).join(', '), r.cooked || 0].join(' | ')).join('\n') || '(noch leer)'),
    body.ideas
      ? `Aufgabe: Schlage ${body.ideas} neue Rezepte vor, die gut zu dieser Familie passen (meals bleibt leer). ${body.wish ? 'Wunsch: ' + body.wish : ''}`
      : `Aufgabe: Plane diese Mahlzeiten:\n${(body.days || []).map(d => `${d.date} (${d.label}): ${d.slots.join(', ')}`).join('\n')}\n` +
        `Schon fest eingeplant (nicht ändern, aber bei Resten und Zutaten berücksichtigen):\n${(body.fixed || []).map(m => `${m.date} ${m.slot}: ${m.title}`).join('\n') || '-'}\n` +
        `Zu Hause vorrätig: ${(body.pantry || []).join(', ') || '-'}\n` +
        `Anteil neuer Rezepte: etwa ${body.newShare ?? 40} %. Meal Prep: ${body.mealPrep === false ? 'nicht gewünscht' : 'gerne, besonders für Mittagessen'}.` +
        (body.wish ? `\nZusätzlicher Wunsch: ${body.wish}` : ''),
  ].join('\n\n');
  const stream = client.beta.messages.stream({
    model: MODEL, max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(Plan) },
    system: PLAN_SYSTEM + (body.device === 'cookingchef' ? '\n\n' + COOKING_CHEF + '\nPlane einige neue Rezepte bewusst für die Cooking Chef, besonders Meal-Prep-Gerichte.' : ''),
    messages: [{ role: 'user', content: prompt }],
  });
  const res = await stream.finalMessage();
  if (res.stop_reason === 'refusal') throw new Error('Die KI hat die Anfrage abgelehnt.');
  if (res.stop_reason === 'max_tokens' || !res.parsed_output) throw new Error('Der Plan wurde zu lang. Bitte weniger Tage auf einmal planen.');
  const p = res.parsed_output;
  return { ...p, newRecipes: p.newRecipes.map(r => normalizeRecipe(r)) };
}

export default {
  async fetch(req, env) {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const path = new URL(req.url).pathname;
    if (req.method === 'GET' && path === '/') return json({ ok: true, ai: !!env.ANTHROPIC_API_KEY }, 200, h);
    if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405, h);
    if (!env.APP_KEY || req.headers.get('X-App-Key') !== env.APP_KEY) return json({ error: 'Falscher App-Schlüssel' }, 401, h);
    try {
      const body = await req.json();
      if (path === '/import') return json({ recipe: await handleImport(env, body) }, 200, h);
      if (path === '/plan') return json({ plan: await handlePlan(env, body) }, 200, h);
      return json({ error: 'Unbekannter Pfad' }, 404, h);
    } catch (e) {
      console.error(e);
      const msg = e instanceof Anthropic.APIError ? `KI-Fehler (${e.status ?? 'Netz'}): ${e.message}` : e.message;
      return json({ error: msg || 'Unbekannter Fehler' }, 400, h);
    }
  },
};
