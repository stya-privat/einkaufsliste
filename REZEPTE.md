# Rezepte, Meal Prep & Wochenplan

Neuer Bereich **🍳 Rezepte** (oben im Umschalter) mit drei Reitern:

- **📖 Rezepte:** Sammlung mit Suche und Filtern (Favoriten, Meal Prep, 30 g+ Eiweiß, bis 30 Min., KI-Vorschläge, eure Schlagwörter). Detailansicht mit Portionen-Rechner, Eiweiß pro Portion, Meal-Prep-Infos (Haltbarkeit, einfrierbar).
- **👩‍🍳 Kochmodus:** zuerst Zutaten bereitlegen (abhaken), dann ein Schritt pro Bildschirm in großer Schrift, wischen oder tippen. Zeitangaben im Text („20–25 Minuten backen“) werden zu Timer-Knöpfen; mehrere Timer laufen gleichzeitig, klingeln und vibrieren und bleiben auch nach dem Schließen sichtbar. Der Bildschirm bleibt an.
- **🥡 Meal Prep:** Vorrat an vorgekochten Portionen (Kühlschrank/Tiefkühler) mit „noch X Tage“-Anzeige. Nach dem Kochen eines Meal-Prep-Rezepts trägt man die übrigen Portionen mit einem Tipp ein.
- **🗓️ Wochenplan:** Mittag/Abend pro Tag. Meal-Prep-Rezepte lassen sich „einmal kochen, mehrmals essen“ einplanen (Reste-Tage werden nicht doppelt eingekauft).
- **🛒 Einkaufen:** Alle Zutaten der Woche zusammengerechnet und auf die gewählte Liste. Was schon auf der Liste steht oder zum Vorrat gehört (Salz, Öl, Gewürze …), ist nicht vorausgewählt. Lange drücken = „haben wir immer da“.
- **✨ KI-Wochenplan:** plant die gewählten Tage nach euren Vorlieben (viel tierisches Eiweiß, wenig Hülsenfrüchte, schnell & einfach), mischt Lieblingsrezepte mit neuen Ideen, plant Meal Prep und verbraucht angebrochene Zutaten in anderen Gerichten. Neue Rezepte landen als „✨ Vorschlag“ in der Sammlung. Die Vorlieben sind unter ⚙️ KI & Vorlieben änderbar.

## 🍲 Kenwood Cooking Chef XL (Sally's Edition)

- Rezepte können als „mit Cooking Chef“ markiert sein. Jeder Schritt zeigt dann die Maschinen-Einstellung (z. B. „Koch-Rührelement · Rührstufe 1 · 120 °C · 5 Min.“), im Kochmodus groß als schwarze Karte mit passendem Timer.
- **Startsammlung:** 8 eiweißreiche, Meal-Prep-taugliche Rezepte (Chili, Boeuf Stroganoff, Szegediner Gulasch, Hähnchen-Kokos-Curry, Bolognese, Ragù, Stifado, Thai-Curry), nach Rezepten aus der Kenwood-Rezeptwelt mit Quellenlink. Laden über den Knopf in der leeren Rezeptliste oder unter ⚙️ KI & Vorlieben.
- **Umschreiben:** In jedem normalen Rezept „🍲 Für die Cooking Chef umschreiben“ erzeugt eine Variante mit Maschinen-Schritten (KI).
- KI-Wochenplan und neue Ideen planen Gerichte für die Maschine mit ein (abschaltbar unter ⚙️ KI & Vorlieben).
- Im Editor steht die Einstellung als eigene Zeile mit ⚙️ vor dem Schritttext.

## Import

| Quelle | Wie | Braucht den Rezept-Dienst |
|---|---|---|
| chefkoch.de & die meisten Rezeptseiten | Link einfügen | ja (wegen Browser-Sperre), aber ohne KI-Kosten |
| Instagram-Reels, TikTok | Teilen → Link kopieren → einfügen. Die KI liest die Beschreibung. Steht das Rezept nur im Video: Screenshot nehmen | ja |
| Foto / Screenshot | Kamera oder Fotos, bis 6 Bilder pro Rezept | ja |
| Text | einfügen, „Übernehmen“ geht offline, „Mit KI ordnen“ macht kurze Schritte, Timer und Eiweiß | nur für KI |
| Notion | ··· → Exportieren → „Markdown & CSV“ (Unterseiten an), ZIP auswählen | nein (optional KI-Nachbearbeitung) |

## Rezept-Dienst einrichten (einmalig, ca. 10 Minuten)

Die App selbst ist eine reine Webseite. Für Links, Fotos und KI braucht es einen kleinen Dienst (Cloudflare Worker, kostenlos) mit Claude.

1. **Anthropic API-Schlüssel:** console.anthropic.com → API Keys → Schlüssel erstellen, etwas Guthaben aufladen. Ein Import kostet grob 1 Cent, ein Wochenplan wenige Cent.
2. **Cloudflare:** Konto auf dash.cloudflare.com anlegen. *Account ID* (rechts auf der Übersicht) notieren. *My Profile → API Tokens → Create Token → Vorlage „Edit Cloudflare Workers“* erstellen.
3. **GitHub-Secrets** im Repo unter *Settings → Secrets and variables → Actions*:
   - `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
   - `ANTHROPIC_API_KEY`
   - `RECIPE_APP_KEY` = ein frei gewähltes langes Passwort
4. Unter *Actions → „Rezept-Dienst veröffentlichen“ → Run workflow* starten. Am Ende steht die Adresse, z. B. `https://familie-rezepte.<name>.workers.dev`.
5. In der App: **🍳 Rezepte → ⚙️ KI & Vorlieben** Adresse und App-Schlüssel eintragen, „Testen“, „Speichern“. Gilt automatisch für alle Handys im Haushalt.

Außerdem in Firebase die Regeln aus `firestore.rules` neu veröffentlichen (neu: `recipes`, `meals`).

## Technik

| Datei | Zweck |
|---|---|
| `recipes.js` | Oberfläche: Liste, Detail, Editor, Import, Kochmodus mit Timern, Meal Prep, Wochenplan, KI |
| `recipes-core.js` | Logik ohne Oberfläche: Zutaten zerlegen/skalieren, Timer erkennen, Text- und schema.org-Import, Einkauf zusammenrechnen (Tests: `node tests/recipes-core.test.mjs`) |
| `cookingchef-start.js` | Startsammlung Cooking-Chef-Rezepte |
| `notion-import.js` | ZIP-/Markdown-/HTML-Export von Notion lesen |
| `worker/` | Cloudflare Worker: `/import` (Link, Text, Bilder) und `/plan` (Wochenplan, Ideen) mit Claude (`claude-opus-5-5`, strukturierte Ausgabe) |
| `.github/workflows/recipe-worker.yml` | testet und veröffentlicht den Worker |

Firestore: `households/{hid}/recipes/{id}` und `households/{hid}/meals/{id}` (Mahlzeiten im Plan und `kind: "stock"` für vorgekochte Portionen). Vorlieben, Vorrat-Zutaten und Dienst-Adresse liegen im Haushalts-Dokument (`foodPrefs`, `pantry`, `recipeService`).
