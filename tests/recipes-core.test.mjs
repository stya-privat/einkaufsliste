import assert from 'node:assert/strict';
import * as C from '../recipes-core.js';
const t = (l) => C.parseIngredient(l);
assert.deepEqual(t('200 g Mehl'), { qty: 200, unit: 'g', name: 'Mehl', note: '' });
assert.deepEqual(t('1/2 TL Salz'), { qty: 0.5, unit: 'TL', name: 'Salz', note: '' });
assert.deepEqual(t('2 m.-große Zwiebel(n), gewürfelt'), { qty: 2, unit: '', name: 'Zwiebel', note: 'm.-große, gewürfelt' });
assert.deepEqual(t('1 Pck. Vanillezucker'), { qty: 1, unit: 'Pck.', name: 'Vanillezucker', note: '' });
assert.deepEqual(t('Salz und Pfeffer'), { qty: null, unit: '', name: 'Salz und Pfeffer', note: '' });
assert.deepEqual(t('1-2 Knoblauchzehen'), { qty: 1, unit: '', name: 'Knoblauchzehen', note: '', qtyMax: 2 });
assert.deepEqual(t('- 1 ½ EL Olivenöl'), { qty: 1.5, unit: 'EL', name: 'Olivenöl', note: '' });
assert.deepEqual(t('Hähnchenbrust 500g'), { qty: 500, unit: 'g', name: 'Hähnchenbrust', note: '' });
assert.deepEqual(t('3 Eier (Größe M)'), { qty: 3, unit: '', name: 'Eier', note: 'Größe M' });
assert.deepEqual(t('400 ml Kokosmilch'), { qty: 400, unit: 'ml', name: 'Kokosmilch', note: '' });
assert.equal(t('1 Glas Gurken').unit, 'Glas');
assert.equal(t('1 Gurke').unit, '');
assert.equal(t('2 Stangen Lauch').name, 'Lauch');
assert.equal(t('1 Liter Milch').unit, 'l');
assert.equal(t('2 Zehen Knoblauch').unit, 'Zehe');
assert.equal(t('2 Zehe Knoblauch').name, 'Knoblauch');
// Skalieren
assert.equal(C.fmtIng(C.scaleIng(t('250 g Quark'), 2)), '500 g');
assert.equal(C.fmtIng(C.scaleIng(t('600 g Hack'), 2)), '1,2 kg');
assert.equal(C.fmtIng(C.scaleIng(t('1 EL Öl'), 0.5)), '½ EL');
assert.equal(C.fmtIng(C.scaleIng(t('3 Eier'), 1.5)), '4 ½');
// Timer
let tm = C.findTimers('Im Ofen 20-25 Minuten backen, dann 5 Min. ruhen lassen.');
assert.equal(tm.length, 2); assert.equal(tm[0].seconds, 1200); assert.equal(tm[0].secondsMax, 1500); assert.equal(tm[1].seconds, 300);
assert.equal(C.findTimers('eine halbe Stunde quellen lassen')[0].seconds, 1800);
assert.equal(C.findTimers('1 Std. schmoren')[0].seconds, 3600);
assert.equal(C.findTimers('zwei Minuten anbraten')[0].seconds, 120);
assert.equal(C.findTimers('180 Grad Ober-/Unterhitze').length, 0);
assert.equal(C.findTimers('ca. 1,5 Stunden garen')[0].seconds, 5400);
// Text
const r = C.parseRecipeText(`Chili con Carne
4 Portionen

Zutaten:
- 500 g Rinderhack
- 2 Zwiebeln
- 1 Dose Tomaten
- Salz, Pfeffer

Zubereitung:
1. Zwiebeln schneiden und mit dem Hack 8 Minuten anbraten.
2. Tomaten dazu und 20 Minuten köcheln lassen.

Tipp: schmeckt am nächsten Tag noch besser`);
assert.equal(r.title, 'Chili con Carne'); assert.equal(r.servings, 4);
assert.equal(r.ingredients.length, 4); assert.equal(r.steps.length, 2);
assert.equal(r.ingredients[3].name, 'Salz'); 
// Instagram-Stil ohne Überschriften
const ig = C.parseRecipeText(`High Protein Hähnchen Bowl 💪
200g Hähnchenbrust
100g Reis
1 Paprika
Hähnchen würzen und 6 Minuten pro Seite braten. Reis kochen. Alles in eine Schüssel.
#mealprep #highprotein`);
assert.equal(ig.ingredients.length, 3); assert.equal(ig.steps.length, 1); assert.ok(ig.mealPrep); assert.ok(ig.tags.includes('highprotein'));
// JSON-LD (Chefkoch-Stil)
const html = `<script type="application/ld+json">{"@context":"http://schema.org","@type":"Recipe","name":"Gulasch","recipeYield":"4 Portion(en)","prepTime":"P0DT0H20M","totalTime":"P0DT2H20M","recipeIngredient":["1 kg Rindergulasch","3 Zwiebel(n)","2 EL Paprikapulver, edelsüß"],"recipeInstructions":"Fleisch anbraten.\\n\\nZwiebeln dazu und 2 Stunden schmoren.","image":["https://img/x.jpg"],"keywords":["Fleisch","Hauptspeise"]}</script>`;
const g = C.fromJsonLd(C.extractJsonLd(html), 'https://chefkoch.de/x');
assert.equal(g.title, 'Gulasch'); assert.equal(g.servings, 4); assert.equal(g.totalMinutes, 140); assert.equal(g.steps.length, 2);
assert.equal(g.ingredients[2].note, 'edelsüß'); assert.equal(g.image, 'https://img/x.jpg');
// Einkauf
const recipes = { a: { title: 'A', servings: 2, ingredients: [t('300 g Hack'), t('1 Zwiebel')] }, b: { title: 'B', servings: 4, ingredients: [t('400 g Hack'), t('2 EL Öl')] } };
const agg = C.aggregateIngredients([{ recipeId: 'a', servings: 4 }, { recipeId: 'b', servings: 4 }, { recipeId: 'a', leftoverOf: 'x' }], recipes);
const hack = agg.find(x => x.key === 'hack'); assert.equal(hack.qty, 1); assert.equal(hack.unit, 'kg');
assert.deepEqual(C.toListItem({ name: 'Öl', qty: 2, unit: 'EL' }), { name: 'Öl', qty: 1, unit: '', note: '2 EL fürs Rezept' });
assert.deepEqual(C.toListItem({ name: 'Hack', qty: 1, unit: 'kg' }), { name: 'Hack', qty: 1, unit: 'kg', note: '' });
assert.equal(C.weekStart('2026-12-19'), '2026-12-14'); assert.equal(C.isoWeek('2026-12-19'), 51);
assert.equal(C.ingredientsInStep('Die Zwiebeln würfeln', [t('2 Zwiebeln'), t('200 g Mehl')]).length, 1);
assert.equal(C.ingredientsInStep('Hähnchen scharf anbraten', [C.parseIngredient('800 g Hähnchenbrust'), C.parseIngredient('1 Gurke')]).length, 1);
assert.deepEqual(C.textToStep('⚙️ Koch-Rührelement · Stufe 2 · 100 °C · 10 Min.\nZwiebeln andünsten.'), { text: 'Zwiebeln andünsten.', machine: 'Koch-Rührelement · Stufe 2 · 100 °C · 10 Min.' });
assert.equal(C.stepToText({ text: 'X', machine: 'K-Haken' }), '⚙️ K-Haken\nX');
assert.equal(C.normalizeRecipe({ steps: [{ text: 'a', machine: ' Stufe 1 ' }], device: 'cookingchef' }).steps[0].machine, 'Stufe 1');

console.log('recipes-core: alle Tests ok');
